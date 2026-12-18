import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { istanbulDay } from "@/lib/istanbul-day";
import { decideNext } from "@/lib/learning/decide-next";
import { loadDecisionFacts } from "@/lib/learning/decide-next-store";
import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import { examPrepNodeHref } from "@/lib/learning/exam-prep-hrefs";
import { planActivityInsert } from "@/lib/learning/study-tools";
import { revalidatePrepProgress } from "@/lib/learning/progress-revalidate";
import { isPassedStatus } from "@/lib/learning/path-step-access";
import { expressInsertPlace } from "@/lib/learning/express-path";
import {
  EXPRESS_COPY,
  EXPRESS_LESSON_MINUTES,
  EXPRESS_MODE_FLAG,
  expressCoveredUnits,
  expressNextStep,
  expressNodeTitle,
  expressWindow,
  parseExpressPreference,
  readExpressMeta,
  type ExpressNodeRef,
} from "@/lib/learning/express-mode";

/**
 * K5 Ekspres mod (18 Aralık 2026, bayrak `express_mode`): "Ekspres modu aç" ve "Sıradaki adıma geç". Oturum, sahiplik,
 * bayrak (öğrencinin hesabında) ve pencere (sınava en çok 2 gün) denetlenir. Sıradaki ünite A7 `decideNext`'ten (yalnız
 * çağrılır; karar kaydedilmez): ünitenin ekspres dersi geçilmediyse yaklaşık 5 dakikalık kısa ders, geçildiyse soru seti
 * (konu testi; planın kendi testi etkin adımsa o kullanılır); hazır olmayan ünite kalmadıysa Sınav Sabahı Kağıdı. Yeni
 * düğüm etkin adımın bölümünün başına eklenir (sıralı yolda etkin adım, açık; konu bölümü bölünmez). Tercih göçsüz
 * (`learning_preferences.expressMode`) ve yalnız adım hazır olunca yazılır. Uç kredi kesmez: kredi düğüm açılınca normal
 * tarifeyle düşer (ders, test, kâğıdın ilk açılışı).
 */
const bodySchema = z.object({ prepId: z.string().uuid() });

type Meta = Record<string, unknown>;

function metaOf(raw: unknown): Meta | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Meta) : null;
}

/**
 * Aynı anda gelen iki istek (iki sekme, yavaş ağda yeniden basma) aynı ünite ve tür için iki düğüm ekleyebilir: ekleme
 * kararı ekleme öncesi okunan yoldan veriliyor. Eklemeden sonra açık ikizler yeniden okunur; en önce yazılan kalır
 * (`created_at`, eşitse kimlik), bu isteğin eklediği düğüm kazanan değilse silinir ve kazanan döner. İki istek de aynı
 * kazananı seçer. (Yolda gizli düğüm durumu yok: kısıt yalnız locked/ready/done/skipped; kaybeden silinir.)
 */
async function settleTwin(
  service: SupabaseClient,
  input: { prepId: string; nodeId: string; kind: string; unitId: string },
): Promise<string> {
  const { data, error } = await service
    .from("exam_prep_nodes")
    .select("id, status, created_at, session_meta")
    .eq("exam_prep_id", input.prepId)
    .eq("kind", input.kind);
  if (error || !data) return input.nodeId;
  const twins = (data as Record<string, unknown>[])
    .map((row) => ({
      id: String(row.id ?? ""),
      status: String(row.status ?? ""),
      createdAt: typeof row.created_at === "string" ? row.created_at : "",
      ...readExpressMeta(row.session_meta),
    }))
    .filter((row) => row.express && row.unitId === input.unitId && !isPassedStatus(row.status));
  if (twins.length < 2) return input.nodeId;
  const winner = [...twins].sort((a, b) =>
    a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )[0]!;
  if (winner.id === input.nodeId) return input.nodeId;
  await service
    .from("exam_prep_nodes")
    .delete()
    .eq("id", input.nodeId)
    .eq("exam_prep_id", input.prepId)
    .neq("status", "done");
  console.info("express_twin_removed", { kind: input.kind });
  return winner.id;
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-express", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { prepId } = parsed.data;

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, exam_date, learning_preferences")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");
  // Bayrak öğrencinin hesabında kapalıysa özellik yok: kart çizilmez, uç da bulunmaz.
  if (!(await isFeatureEnabled(service, EXPRESS_MODE_FLAG, userId).catch(() => false))) return errorResponse(404, "not_found");

  const now = new Date();
  const window = expressWindow((prep.exam_date as string | null) ?? null, istanbulDay(now));
  if (!window) return NextResponse.json({ error: EXPRESS_COPY.closed, code: "express_window_closed" }, { status: 409 });

  // Tercih (göçsüz): yalnız adım hazır olunca, bir kez yazılır; tercihlerin geri kalanı olduğu gibi kalır. Yazılamazsa
  // adım yine döner (kart bir sonraki açılışta "Ekspres modu aç" der; basınca aynı açık adım yeniden kullanılır).
  const raw = metaOf(prep.learning_preferences) ?? {};
  const remember = async () => {
    if (parseExpressPreference(raw.expressMode)) return;
    const { error } = await service
      .from("exam_preps")
      .update({ learning_preferences: { ...raw, expressMode: { on: true, at: now.toISOString() } } })
      .eq("id", prepId)
      .eq("user_id", userId);
    if (error) console.warn("express_preference_save_failed", { code: error.code ?? null });
  };

  const [facts, nodesRead, topicsRead] = await Promise.all([
    loadDecisionFacts(service, { userId, prepId, now }),
    service
      .from("exam_prep_nodes")
      .select("id, kind, status, sort_order, day_index, session_meta")
      .eq("exam_prep_id", prepId)
      .order("sort_order"),
    service.from("exam_prep_topics").select("id, label, document_topic_node_id").eq("exam_prep_id", prepId),
  ]);
  if (!facts || nodesRead.error || topicsRead.error) return errorResponse(503, "express_unavailable");

  const nodes = ((nodesRead.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id ?? ""),
    kind: String(row.kind ?? ""),
    status: String(row.status ?? ""),
    sortOrder: Number(row.sort_order ?? 0),
    dayIndex: Number(row.day_index ?? 1),
    sessionMeta: metaOf(row.session_meta),
  }));
  const refs: ExpressNodeRef[] = nodes.map((node) => ({ ...node, ...readExpressMeta(node.sessionMeta) }));

  // Ekspres turu biten üniteler karara verilmez; kural (a) kalan hazır olmayan en düşük puanlı üniteyi seçer.
  const covered = expressCoveredUnits(refs);
  const decision = decideNext({
    ...facts,
    units: facts.units.filter((unit) => !covered.has(unit.id)),
    paidPlan: false,
    lastTestUnitId: null,
  });
  const step = expressNextStep({ decision, nodes: refs });

  if (step.kind === "cram") {
    await remember();
    return NextResponse.json({ ok: true, step: "cram", href: examPrepCramSheetHref(prepId), created: false });
  }

  if (step.reuseNodeId) {
    const reused = nodes.find((node) => node.id === step.reuseNodeId);
    if (step.adopt) {
      // Planın kendi konu testi etkin adım: yeni test eklenmez. Ekspres tura alınır (`expressUnitId`); adı, yeri ve
      // konusu değişmez (yolda "Konu testi" olarak kalır).
      const { error } = await service
        .from("exam_prep_nodes")
        .update({ session_meta: { ...(reused?.sessionMeta ?? {}), expressUnitId: step.unitId } })
        .eq("id", step.reuseNodeId)
        .eq("exam_prep_id", prepId);
      if (error) return errorResponse(503, "express_unavailable");
    }
    // Açık düğüm: yenisi eklenmez. Kilitli kaldıysa (eski kayıt) açılır.
    await service
      .from("exam_prep_nodes")
      .update({ status: "ready" })
      .eq("id", step.reuseNodeId)
      .eq("exam_prep_id", prepId)
      .eq("status", "locked");
    await remember();
    if (step.adopt) revalidatePrepProgress(prepId);
    return NextResponse.json({
      ok: true,
      step: step.kind,
      nodeId: step.reuseNodeId,
      href: examPrepNodeHref(prepId, step.reuseNodeId),
      created: false,
    });
  }

  const unit = ((topicsRead.data ?? []) as Record<string, unknown>[])
    .map((row) => ({
      id: String(row.id ?? ""),
      label: String(row.label ?? "").trim(),
      documentTopicNodeId: typeof row.document_topic_node_id === "string" ? row.document_topic_node_id : null,
    }))
    .find((row) => row.id === step.unitId);
  if (!unit?.label) return errorResponse(503, "express_unavailable");

  const plan = planActivityInsert(nodes, unit, step.kind);
  const place = expressInsertPlace(nodes);
  const topicTitle = typeof plan.sessionMeta.topicTitle === "string" ? plan.sessionMeta.topicTitle : unit.label;
  const sessionMeta: Record<string, unknown> = {
    ...plan.sessionMeta,
    express: true,
    expressUnitId: step.unitId,
    ...(step.kind === "lesson" ? { activityMinutes: EXPRESS_LESSON_MINUTES } : {}),
  };
  const { data: insertedId, error: insertError } = await service.rpc("exam_path_insert_after", {
    p_prep_id: prepId,
    p_after_sort: place.afterSort,
    p_kind: step.kind,
    p_title: expressNodeTitle(step.kind, topicTitle),
    p_day_index: place.dayIndex ?? plan.dayIndex,
    p_session_meta: sessionMeta,
  });
  if (insertError || typeof insertedId !== "string") return errorResponse(503, "node_create_failed");
  const nodeId = await settleTwin(service, { prepId, nodeId: insertedId, kind: step.kind, unitId: step.unitId });
  // Etkin adımın bölümünün başına eklendi: sıralı yolun etkin adımı, açık (activity ucuyla aynı kural).
  await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId).eq("status", "locked");
  await remember();
  revalidatePrepProgress(prepId);
  return NextResponse.json({
    ok: true,
    step: step.kind,
    nodeId,
    href: examPrepNodeHref(prepId, nodeId),
    created: nodeId === insertedId,
  });
}
