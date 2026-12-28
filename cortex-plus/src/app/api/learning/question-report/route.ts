import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/api/guards";
import { istanbulDay } from "@/lib/istanbul-day";
import { checkReportedQuestion } from "@/lib/learning/question-report/check";
import { loadReportTarget, ReportTargetChanged } from "@/lib/learning/question-report/apply";
import { stripAnswerKeyFromQuestion } from "@/lib/learning/active-exam-seal";
import {
  REPORT_ALREADY,
  REPORT_BEFORE_ANSWER,
  REPORT_CHECKING,
  REPORT_DAILY_REWARD_CAP,
  REPORT_GIFT_CREDITS,
  REPORT_REASON_IDS,
  REPORT_REJECTED,
  REPORT_REWARD_UNCONFIRMED,
  REPORT_STARS,
  REPORT_THANKS,
  REPORT_THANKS_CAPPED,
  REPORT_UNAVAILABLE,
} from "@/lib/learning/question-report/copy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  source: z.enum(["node", "mock"]),
  targetId: z.string().uuid(),
  questionRef: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASON_IDS),
  note: z.string().max(400).optional().nullable(),
});

/** Karar ve düzeltme korunur. Kredi ile yıldız ancak aynı işlemde yazıldıysa ödül sözü verilir. */
async function settleReward(service: SupabaseClient, userId: string, reportId: string) {
  try {
    const { data, error } = await service.rpc("settle_question_report_reward", {
      p_user_id: userId,
      p_report: reportId,
      p_credits: REPORT_GIFT_CREDITS,
      p_stars: REPORT_STARS,
      p_cap: REPORT_DAILY_REWARD_CAP,
    });
    if (!error && data === "awarded") {
      await invalidateSessionUserContext(userId);
      return "awarded";
    }
    if (!error && (data === "capped" || data === "already")) return data;
    console.warn("question_report_reward_unconfirmed", error?.code);
  } catch {
    console.warn("question_report_reward_unconfirmed");
  }
  return "unconfirmed";
}

/**
 * "🚩 Soruda hata bildir" (31 Ekim 2026, Paket J2 #10). Soru sunucudaki kayıttan okunur, tek model çağrısıyla
 * denetlenir; hatalıysa düzeltilir ya da geçersiz sayılıp tam puan verilir ve öğrenci hediye kredi + yıldız alır.
 * Ödül günde en çok 3 bildirim için (SQL'de yarışsız tavan), aynı soru aynı öğrenciden bir kez. Saatte 10, günde 30
 * bildirim: her bildirim bir model çağrısı.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "question-report", limit: 10, windowSeconds: 3_600, dailyLimit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bildirim okunamadı." }, { status: 400 });
  const { source, targetId, reason } = parsed.data;
  // Sıra numarasının / UUID'nin farklı yazımları benzersiz bildirim anahtarını değiştirmesin.
  if (source === "node" ? !/^\d+$/.test(parsed.data.questionRef) : !z.string().uuid().safeParse(parsed.data.questionRef).success) {
    return NextResponse.json({ error: "Bildirim okunamadı." }, { status: 400 });
  }
  const questionRef = source === "node" ? String(Number(parsed.data.questionRef)) : parsed.data.questionRef.toLowerCase();
  const note = parsed.data.note?.replace(/\s+/g, " ").trim() || null;

  const target = await loadReportTarget(service, { userId, source, targetId, questionRef });
  // İptal edilen yazılı sorunun anahtarı artık yoktur (unsupported). Yalnız giriş yapan
  // öğrencinin aynı soru için önceden doğrulanmış ödülü tekrar denenebilir.
  async function existingReport() {
    const { data, error } = await service.from("question_reports")
      .select("id, verdict, rewarded, reward_day")
      .eq("user_id", userId).eq("source", source).eq("target_id", targetId).eq("question_ref", questionRef)
      .maybeSingle();
    if (error || data?.verdict === "error") return NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
    if (!data) return null;
    if (data.verdict === "pending") {
      return NextResponse.json({ ok: true, verdict: "pending", message: REPORT_CHECKING, rewarded: false });
    }
    const award = data.verdict === "valid" && !data.rewarded && data.reward_day
      ? await settleReward(service, userId, data.id) : "already";
    const message = award === "awarded" ? REPORT_THANKS : award === "unconfirmed" ? REPORT_REWARD_UNCONFIRMED : REPORT_ALREADY;
    return NextResponse.json({ ok: true, verdict: "duplicate", message, rewarded: award === "awarded" });
  }
  if ("error" in target) {
    if (target.error === "unsupported" && source === "mock") {
      const previous = await existingReport();
      if (previous) return previous;
    }
    const message =
      target.error === "building"
        ? "Test hâlâ hazırlanıyor; son soru gelince bildirebilirsin."
        : target.error === "not_graded"
          ? "Denemeyi bitirince sonuç ekranından bildirebilirsin."
          : "Bu soru bulunamadı.";
    return NextResponse.json({ error: message, code: target.error }, { status: target.error === "not_found" ? 404 : 409 });
  }
  if (target.alreadyVoided) {
    return (await existingReport()) ?? NextResponse.json({ ok: true, verdict: "valid", message: REPORT_ALREADY, rewarded: false });
  }

  const poolId = z.string().uuid().safeParse(target.poolItemId);
  const { data: report, error: insertError } = await service
    .from("question_reports")
    .insert({
      user_id: userId,
      source,
      target_id: targetId,
      question_ref: questionRef,
      prep_id: target.prepId,
      reason,
      note,
      question_snapshot: poolId.success ? { ...target.question, poolItemId: poolId.data } : target.question,
    })
    .select("id")
    .single();
  if (insertError?.code === "23505") {
    return (await existingReport()) ?? NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
  }
  if (insertError || !report) {
    console.warn("question_report_insert_failed", insertError?.message);
    return NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
  }

  const decision = await checkReportedQuestion(service, { userId, question: target.question, reason, note });
  if (!decision) {
    // Denetim yapılamadı: bildirim yeniden gönderilebilsin diye satır kalmaz (aynı soru bir kez kuralı yanılmasın).
    await service.from("question_reports").delete().eq("id", report.id);
    return NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
  }

  const pendingReview = async () => {
    // Kayıt ve soru görüntüsü zaten mevcut. İkinci başvuru aynı bekleyen kayda döner.
    const { data, error } = await service.from("question_reports")
      .update({ issue_kind: "uncertain" })
      .eq("id", report.id).eq("user_id", userId).eq("verdict", "pending")
      .select("id").maybeSingle();
    if (error || !data) return NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
    return NextResponse.json({ ok: true, verdict: "pending", message: REPORT_CHECKING, rewarded: false });
  };

  if (decision.needsReview) return pendingReview();

  if (!decision.valid) {
    await service
      .from("question_reports")
      .update({ verdict: "invalid", issue_kind: decision.kind, explanation: decision.explanation, resolved_at: new Date().toISOString() })
      .eq("id", report.id);
    console.info("question_report", JSON.stringify({ source, verdict: "invalid", reason }));
    return NextResponse.json({
      ok: true,
      verdict: "invalid",
      // Cevaptan önce gerekçe yazılmaz (Faz 5 §3.1): denetçinin cümlesi doğru cevabı söyleyebilir.
      message: decision.explanation && target.answerShown ? `${REPORT_REJECTED} ${decision.explanation}` : REPORT_REJECTED,
      rewarded: false,
    });
  }

  let fix;
  try {
    fix = await target.apply(decision);
  } catch (error) {
    if (error instanceof ReportTargetChanged) return pendingReview();
    console.warn("question_report_apply_failed", error instanceof Error ? error.message : String(error));
    await service.from("question_reports").update({ verdict: "error", issue_kind: decision.kind }).eq("id", report.id);
    return NextResponse.json({ error: REPORT_UNAVAILABLE }, { status: 503 });
  }
  const resolvedAt = new Date();
  const { error: resolutionError } = await service
    .from("question_reports")
    .update({
      verdict: "valid",
      issue_kind: decision.kind,
      explanation: decision.explanation,
      corrected: decision.correctedKey ? { key: decision.correctedKey, action: decision.action } : { action: decision.action },
      resolved_at: resolvedAt.toISOString(),
      reward_day: istanbulDay(resolvedAt),
    })
    .eq("id", report.id).eq("user_id", userId).eq("verdict", "pending");

  if (resolutionError) console.warn("question_report_resolution_failed", resolutionError.code);
  const award = resolutionError ? "unconfirmed" : await settleReward(service, userId, report.id);
  const rewarded = award === "awarded";
  console.info("question_report", JSON.stringify({ source, verdict: "valid", kind: decision.kind, action: decision.action, rewarded }));

  if (!target.answerShown) {
    // Cevaptan önce (Faz 5 §3.1): soru geçersiz/düzeltilmiş olarak işaretlenir ama anahtar ve açıklama ekrana gitmez;
    // öğrenci cevabını verince "Kontrol et" sunucudan düzeltilmiş anahtarı alır.
    return NextResponse.json({
      ok: true,
      verdict: "valid",
      action: decision.action,
      message: rewarded ? `${REPORT_THANKS}. ${REPORT_BEFORE_ANSWER}`
        : award === "unconfirmed" ? REPORT_REWARD_UNCONFIRMED : REPORT_BEFORE_ANSWER,
      rewarded,
      ...(fix.question ? { question: { ...stripAnswerKeyFromQuestion(fix.question), voidNote: undefined } } : {}),
    });
  }

  return NextResponse.json({
    ok: true,
    verdict: "valid",
    action: decision.action,
    message: rewarded ? REPORT_THANKS : award === "capped" ? REPORT_THANKS_CAPPED
      : award === "already" ? REPORT_ALREADY : REPORT_REWARD_UNCONFIRMED,
    explanation: decision.explanation,
    rewarded,
    ...fix,
  });
}
