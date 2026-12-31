/**
 * Yol etkinliği ucunun ortak kabuğu: gövde ayrıştırma, hazırlık ve düğüm okuma, kilit, konu ve kayıtlı seçimler.
 * Her eylem buradan geçer; dönen bağlam eylem modüllerine aynen verilir. Sıra sözleşmedir (sözleşme testi).
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorResponse } from "@/lib/api/guards";
import { PDF_LEARNING_V2_FLAG, isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PLAN_NODE_META, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { topicLabelsMatch } from "@/lib/learning/study-tools";
import { mayOpenPathStep } from "@/lib/learning/path-step-access";
import { activePathNodeId } from "@/lib/learning/path-active-server";
import { prepTopicMatch, topicRowForLabel } from "@/lib/learning/prep-topic-lookup";
import { safeTopicIds, topicIdsOf } from "@/lib/learning/topic-identity";
import { isOralLength } from "@/lib/learning/oral-exam";
import { parseFamiliarity, parseMood } from "@/lib/learning/session-signals";
import { parseSessionMeta } from "@/lib/learning/teaching-standards";
import { bodySchema } from "@/lib/learning/node/schema";
import { loadLessonReviewCards } from "@/lib/learning/node/misconceptions";

export type NodeCaller = { userId: string; service: SupabaseClient };
/**
 * `prefetch` (10 Aralık 2026, T-2): imzalı iç istek, ilk dersin önden yazımı. Öğrenci açmıyor: kilitli düğüm açılmaz
 * (durum değişmez, 403 de yok); yazım yalnız işaretli ilk ders düğümünde (`runFirstLessonPrefetch`).
 */
export type NodeRequestOptions = { origin: string; prefetch?: boolean };

/**
 * Açılış dışındaki eylemler (yönlendiricideki `case`ler). Bunlar içerik üretmez, konunun belgesine bakmaz: konu
 * düğümünün belge kimliği yalnız açılışta (kaynak seçimi) okunur. 4 Aralık 2026 yük testi: ders yazılırken 4 sn'de bir
 * gelen ilerleme yoklaması her seferinde bu sorguyu da yapıyordu.
 */
export const NODE_NON_START_ACTIONS: ReadonlySet<string> = new Set([
  "review",
  "grade-check",
  "answer-check",
  "progress",
  "resume",
  "save",
  "complete",
  "skip",
  "skip-learned",
]);

/** Kimlik doğrulanmış istek → bağlam. Erken yanıt (geçersiz gövde, bulunamadı, kilitli, choose) `Response` döner. */
export async function loadNodeContext(ctx: NodeCaller, rawBody: unknown, options: NodeRequestOptions) {
  const { userId, service } = ctx;
  // Soğuk dersin rota zaman çizgisi (19 Ekim 2026): motor ilk kavramı 9,8 sn'de yayımlarken
  // öğrenci ilk ekranı 15 sn'de gördü — aradaki ~5 sn rotada. Nerede olduğu kayda yazılır.
  const requestStarted = Date.now();

  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { prepId, nodeId, action } = parsed.data;
  const lessonFormat: 2 | 3 = parsed.data.lessonFormat === 3 ? 3 : 2;
  const teachingV2 = await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG);

  const { data: prep } = await service
    .from("exam_preps")
    .select(
      "id, title, exam_type, active_topic_id, target_score, learning_preferences, hard_topics_self, exam_date",
    )
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  const { data: node } = await service
    .from("exam_prep_nodes")
    .select("id, kind, title, status, sort_order, day_index, session_meta")
    .eq("id", nodeId)
    .eq("exam_prep_id", prepId)
    .maybeSingle();
  if (!node) return errorResponse(404, "not_found");
  // Sıralı yol (3 Aralık 2026, Merkezi Kredi): yalnız etkin adım (sırayla ilk geçilmemiş adım), açılmış/atlanmış adım ve
  // eski "kendi düğümünü aç" kaydıyla açılmış adım açılır. İleri atlama yok: sırası gelmemiş kilitli adım 403. Kilitli
  // etkin adım (eski kayıt) açılırken ready olur; bitirme kilitli satırı reddeder. Etkin adım yalnız kilitli satırda
  // sorulur (normal açılışta ek sorgu yok). Atla (`skip`) kararını SQL verir (`skip_exam_prep_node`).
  const prefetch = options.prefetch === true;
  if (node.status === "locked" && action !== "skip" && !prefetch) {
    const activeId = await activePathNodeId(service, prepId);
    if (!mayOpenPathStep({ id: node.id as string, status: node.status as string }, activeId)) {
      return errorResponse(403, "node_locked");
    }
    await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId).eq("status", "locked");
  }
  if (node.status === "hidden") return errorResponse(403, "node_locked");

  // `let`: hazırlık geneli düğüm zayıf konuya yönelebilir (aşağıda `retargetNodeTopic`).
  const sessionMeta = teachingV2 ? parseSessionMeta(node.session_meta) : null;
  const topicLookupId = sessionMeta?.topicId ?? prep.active_topic_id;
  // Belgeli hazırlıkta düğüm belgedeki konu düğümünü tutar; yalnız `id` ile arama konuyu bulmaz
  // (18 Ekim 2026: aşinalık kaydedilmiyor, konunun sayfa eşlemesi atlanıyordu).
  const topicMatch = topicLookupId ? prepTopicMatch(topicLookupId) : null;

  const { data: matchedTopic } = topicMatch
    ? await service
        .from("exam_prep_topics")
        .select("id, label, measured_level, document_topic_node_id, source_refs")
        .eq("exam_prep_id", prepId)
        .or(topicMatch)
        .limit(1)
        .maybeSingle()
    : !topicLookupId
      ? await service
          .from("exam_prep_topics")
          .select("id, label, measured_level, document_topic_node_id, source_refs")
          .eq("exam_prep_id", prepId)
          .order("sort_order")
          .limit(1)
          .maybeSingle()
      : { data: null };
  // Kimlik konu bulmazsa (kurulumda öğrencinin elle eklediği konunun geçici kimliği "added:…" kayda geçmişti) düğümün
  // konu adı aranır; ilk konuya düşülmez (6 Kasım 2026, canlı: eklenen konunun dersi 1. konunun sayfalarından yazıldı).
  const { data: topic } =
    matchedTopic || !topicLookupId || !sessionMeta?.topicTitle?.trim()
      ? { data: matchedTopic }
      : await service
          .from("exam_prep_topics")
          .select("id, label, measured_level, document_topic_node_id, source_refs")
          .eq("exam_prep_id", prepId)
          .order("sort_order")
          .limit(200)
          .then(({ data }) => ({ data: topicRowForLabel(data ?? [], sessionMeta.topicTitle) }));

  let topicDocumentId: string | null = null;
  let topicNodeId: string | null = null;
  const topicSourceRefs = topic?.source_refs ?? null;
  if (topic?.id) {
    const nodeIdForTopic =
      typeof topic.document_topic_node_id === "string"
        ? topic.document_topic_node_id
        : null;
    topicNodeId = nodeIdForTopic;
    if (nodeIdForTopic && !NODE_NON_START_ACTIONS.has(action ?? "")) {
      const { data: topicNode } = await service
        .from("document_topic_nodes")
        .select("document_id")
        .eq("id", nodeIdForTopic)
        .maybeSingle();
      if (topicNode?.document_id) topicDocumentId = topicNode.document_id as string;
    }
  }

  const kind = node.kind as PlanNodeKind;
  let topicLabel =
    sessionMeta?.topicTitle?.trim() || topic?.label || prep.title || "Konu";
  const oralCount = isOralLength(parsed.data.oralQuestionCount ?? 0)
    ? parsed.data.oralQuestionCount
    : undefined;
  const requestedTopic = (
    (kind === "oral" ? parsed.data.oralTopicLabel?.trim() : "") ||
    parsed.data.activityTopicLabel?.trim() ||
    ""
  ).slice(0, 400);
  if (requestedTopic) topicLabel = requestedTopic;
  // Sözlüde seçilen konular kimlikle (30 Ekim 2026, `topic-identity.ts`). Canlı tur: "Konu X" seçilen sözlü
  // başka konunun düğümünde açıldı; ad düğümün konusuyla tutmayınca kaynak "konuyu genişlet" diye hazırlık adıyla
  // aranıyor, sorular üç konudan geliyordu. Tek konu → o konunun kaydı ve sayfaları (`retargetNodeTopic`); birden çok
  // konu → her konunun kendi sayfaları ve tek konuya kanıt yok (`scope: "topics"`); düğümün kendi konusu → genişletme yok.
  const oralTopicIds =
    kind === "oral" && parsed.data.oralScope !== "all" ? safeTopicIds(parsed.data.oralTopicIds) : [];
  const oralMultiTopic = oralTopicIds.length > 1;
  const oralSameTopic =
    oralTopicIds.length === 1 &&
    topicIdsOf({ id: topic?.id ?? null, documentTopicNodeId: topic?.document_topic_node_id ?? null }).includes(oralTopicIds[0]!);
  if (oralSameTopic && topic?.label) topicLabel = topic.label;
  const topicWiden =
    (kind === "oral" && parsed.data.oralScope === "all") ||
    oralMultiTopic ||
    (!oralSameTopic && Boolean(requestedTopic && !topicLabelsMatch(requestedTopic, sessionMeta?.topicTitle)));
  const difficulty = parsed.data.difficulty ?? "orta";
  const voiceMode = parsed.data.voiceMode ?? false;
  const familiarity = parseFamiliarity(parsed.data.familiarity);
  const mood = parseMood(parsed.data.mood);
  const title = PLAN_NODE_META[kind]?.setupLabel ?? node.title;
  const lessonReviewCards =
    kind === "spaced"
      ? await loadLessonReviewCards(service, userId, prepId, requestedTopic || sessionMeta?.topicTitle?.trim() || topic?.label || null)
      : [];

  return {
    userId,
    service,
    options,
    requestStarted,
    parsed,
    prepId,
    nodeId,
    action,
    lessonFormat,
    teachingV2,
    prefetch,
    prep,
    node,
    sessionMeta,
    topic,
    topicDocumentId,
    topicNodeId,
    topicSourceRefs,
    kind,
    topicLabel,
    oralCount,
    requestedTopic,
    oralTopicIds,
    oralMultiTopic,
    oralSameTopic,
    topicWiden,
    difficulty,
    voiceMode,
    familiarity,
    mood,
    title,
    lessonReviewCards,
  };
}

/** Eylem modüllerinin okuduğu bağlam (`loadNodeContext`'in erken yanıt dışındaki dönüşü). */
export type NodeContext = Exclude<Awaited<ReturnType<typeof loadNodeContext>>, Response>;
