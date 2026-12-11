import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isoWeekKey } from "@/lib/istanbul-day";
import { declaredAdult } from "@/lib/legal/age-status";
import { missingRelation, missingSchema } from "@/lib/learning/missing-column";
import {
  TESTIMONIAL_CONSENT_TEXT,
  TESTIMONIAL_CONSENT_VERSION,
  TESTIMONIAL_LIMITS,
  TESTIMONIAL_SHOWCASE_LIMIT,
  TESTIMONIAL_TABLE,
  cleanTestimonialText,
  examLabelFor,
  publicTestimonials,
  testimonialPromptDue,
  type PublicTestimonial,
  type PublicTestimonialRow,
} from "@/lib/feedback/testimonials";

/*
  Öğrenci yorumlarının sunucu işleri (11 Aralık 2026, L-4). Tablo yoksa (göç uygulanmadıysa) hiçbir şey düşmez: kart
  açılmaz, yazım atlanır, ana sayfada bölüm çizilmez. Her yazım sunucu anahtarıyla ve sahiplik süzgeciyle.
*/

const DAY_MS = 86_400_000;

export type PromptState = { show: boolean; claimsWeek: boolean; nameAllowed: boolean };

type StudentFacts = { minor: boolean; gradeLabel: string | null; examLabel: string | null; adult: boolean };

async function studentFacts(service: SupabaseClient, userId: string, examType?: string | null): Promise<StudentFacts> {
  const [adult, profile, prep] = await Promise.all([
    declaredAdult(service, userId),
    service.from("profiles").select("grade_level").eq("id", userId).maybeSingle(),
    examType === undefined
      ? service
          .from("exam_preps")
          .select("exam_type")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1)
      : Promise.resolve({ data: [{ exam_type: examType }] }),
  ]);
  const grade = (profile.data as { grade_level?: string | null } | null)?.grade_level ?? null;
  const type = (prep.data as { exam_type?: string | null }[] | null)?.[0]?.exam_type ?? null;
  return {
    adult,
    minor: !adult,
    gradeLabel: cleanTestimonialText(grade, 40) || null,
    examLabel: examLabelFor(type),
  };
}

/**
 * "Bir cümleyle anlat" kartı bu öğrenciye şimdi açılır mı. `claimsWeek`: kart bu hafta açılıyor ya da bu hafta
 * cevaplandı/kapatıldı; o hafta haftalık anket çıkmaz (iki soru aynı hafta sorulmaz). Okuma düşerse kart açılmaz.
 */
export async function testimonialPromptState(service: SupabaseClient, userId: string, now: Date = new Date()): Promise<PromptState> {
  const week = isoWeekKey(now);
  const none: PromptState = { show: false, claimsWeek: false, nameAllowed: false };
  try {
    const [row, profile, attempts, survey] = await Promise.all([
      service.from(TESTIMONIAL_TABLE).select("id, prompt_week").eq("user_id", userId).eq("source", "bir_cumle").maybeSingle(),
      service.from("profiles").select("created_at").eq("id", userId).maybeSingle(),
      service
        .from("exam_prep_node_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "completed"),
      service.from("weekly_surveys").select("id").eq("user_id", userId).eq("week_key", week).maybeSingle(),
    ]);
    if (row.error || attempts.error) return none;
    const existing = row.data as { prompt_week?: string | null } | null;
    if (existing) return { show: false, claimsWeek: existing.prompt_week === week, nameAllowed: false };
    const created = (profile.data as { created_at?: string | null } | null)?.created_at;
    const ageDays = created ? (now.getTime() - new Date(created).getTime()) / DAY_MS : null;
    const show = testimonialPromptDue({
      hasPromptRow: false,
      accountAgeDays: Number.isFinite(ageDays as number) ? ageDays : null,
      completedActivities: attempts.count ?? null,
      surveyRowThisWeek: Boolean(survey.data) && !survey.error,
    });
    if (!show) return none;
    return { show: true, claimsWeek: true, nameAllowed: await declaredAdult(service, userId) };
  } catch {
    return none;
  }
}

export type SaveOutcome = { ok: true } | { ok: false; status: number; code: string };

/** Kartın cevabı ya da "Şimdi değil". Kart öğrenci başına bir kez: ikinci gönderim 409. */
export async function savePromptAnswer(
  service: SupabaseClient,
  input: { userId: string; body?: string; displayName?: string | null; consent?: boolean; dismiss?: boolean },
  now: Date = new Date(),
): Promise<SaveOutcome> {
  const week = isoWeekKey(now);
  const base = { user_id: input.userId, source: "bir_cumle", prompt_week: week, updated_at: now.toISOString() };
  let row: Record<string, unknown>;
  if (input.dismiss) {
    row = { ...base, status: "dismissed", body: null, display_name: null, minor: true, consent_public: false };
  } else {
    const body = cleanTestimonialText(input.body, TESTIMONIAL_LIMITS.body);
    if (!body) return { ok: false, status: 400, code: "invalid_input" };
    const facts = await studentFacts(service, input.userId);
    const consent = input.consent === true;
    row = {
      ...base,
      status: "pending",
      body,
      display_name: facts.adult ? cleanTestimonialText(input.displayName, TESTIMONIAL_LIMITS.name) || null : null,
      minor: facts.minor,
      grade_label: facts.gradeLabel,
      exam_label: facts.examLabel,
      consent_public: consent,
      consent_text: consent ? TESTIMONIAL_CONSENT_TEXT : null,
      consent_version: consent ? TESTIMONIAL_CONSENT_VERSION : null,
      consent_at: consent ? now.toISOString() : null,
    };
  }
  const { error } = await service.from(TESTIMONIAL_TABLE).insert(row);
  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: false, status: 409, code: "already_answered" };
  if (missingSchema(error)) return { ok: false, status: 503, code: "testimonials_unavailable" };
  return { ok: false, status: 500, code: "save_failed" };
}

/**
 * Başarı Karnesi'nin yorumu (Faz 7 kartı): izin verildiyse onay kuyruğuna girer (yeniden gönderim günceller ve yeniden
 * onay bekler); izin kaldırıldıysa var olan satırın izni kapanır. Asla atmaz: karne kaydı bundan bağımsız.
 */
export async function syncKarneTestimonial(
  service: SupabaseClient,
  input: {
    userId: string;
    examFeedbackId: string | null;
    examType: string | null;
    body: string;
    displayName: string | null;
    consent: boolean;
  },
  now: Date = new Date(),
): Promise<void> {
  if (!input.examFeedbackId) return;
  try {
    if (!input.consent) {
      const { error } = await service
        .from(TESTIMONIAL_TABLE)
        .update({ consent_public: false, updated_at: now.toISOString() })
        .eq("user_id", input.userId)
        .eq("exam_feedback_id", input.examFeedbackId);
      if (error && !missingRelation(error)) console.warn("testimonial_karne_sync_failed", { code: error.code ?? "unknown" });
      return;
    }
    const body = cleanTestimonialText(input.body, TESTIMONIAL_LIMITS.body);
    if (!body) return;
    const facts = await studentFacts(service, input.userId, input.examType);
    const { error } = await service.from(TESTIMONIAL_TABLE).upsert(
      {
        user_id: input.userId,
        source: "basari_karnesi",
        exam_feedback_id: input.examFeedbackId,
        status: "pending",
        body,
        display_name: facts.adult ? cleanTestimonialText(input.displayName, TESTIMONIAL_LIMITS.name) || null : null,
        minor: facts.minor,
        grade_label: facts.gradeLabel,
        exam_label: facts.examLabel,
        consent_public: true,
        consent_text: TESTIMONIAL_CONSENT_TEXT,
        consent_version: TESTIMONIAL_CONSENT_VERSION,
        consent_at: now.toISOString(),
        reviewed_at: null,
        reviewed_by: null,
        updated_at: now.toISOString(),
      },
      { onConflict: "exam_feedback_id" },
    );
    if (error && !missingRelation(error)) console.warn("testimonial_karne_sync_failed", { code: error.code ?? "unknown" });
  } catch (caught) {
    console.warn("testimonial_karne_sync_failed", { code: caught instanceof Error ? caught.name : "throw" });
  }
}

export type ConsentState = { hasTestimonial: boolean; consent: boolean };

/** Ayarlar'daki "Yorum iznim" satırı: öğrencinin yorumu var mı, izni süren var mı. */
export async function testimonialConsentState(service: SupabaseClient, userId: string): Promise<ConsentState> {
  try {
    const { data, error } = await service
      .from(TESTIMONIAL_TABLE)
      .select("consent_public, body")
      .eq("user_id", userId)
      .not("body", "is", null);
    if (error) return { hasTestimonial: false, consent: false };
    const rows = (data ?? []) as { consent_public: boolean | null }[];
    return { hasTestimonial: rows.length > 0, consent: rows.some((row) => row.consent_public === true) };
  } catch {
    return { hasTestimonial: false, consent: false };
  }
}

/**
 * İzni aç ya da kapat (bütün yorumlarında). Kapatınca yorum hemen gösterimden kalkar (çağıran ana sayfayı tazeler);
 * Başarı Karnesi'nin kendi izni de kapanır. Açarken metin ve sürüm yeniden yazılır.
 */
export async function setTestimonialConsent(
  service: SupabaseClient,
  userId: string,
  consent: boolean,
  now: Date = new Date(),
): Promise<SaveOutcome> {
  const patch = consent
    ? {
        consent_public: true,
        consent_text: TESTIMONIAL_CONSENT_TEXT,
        consent_version: TESTIMONIAL_CONSENT_VERSION,
        consent_at: now.toISOString(),
        updated_at: now.toISOString(),
      }
    : { consent_public: false, updated_at: now.toISOString() };
  const { error } = await service.from(TESTIMONIAL_TABLE).update(patch).eq("user_id", userId).not("body", "is", null);
  if (error) {
    return missingSchema(error) ? { ok: false, status: 503, code: "testimonials_unavailable" } : { ok: false, status: 500, code: "save_failed" };
  }
  if (!consent) {
    const karne = await service.from("exam_feedback_testimonials").update({ allow_public_showcase: false }).eq("user_id", userId);
    if (karne.error && !missingRelation(karne.error)) console.warn("exam_feedback_consent_withdraw_failed", { code: karne.error.code ?? "unknown" });
  }
  return { ok: true };
}

/** Ana sayfa: herkese açık işlevden (yalnız onaylı + izinli, en az 3). Okunamazsa boş: bölüm çizilmez. */
export async function loadPublicTestimonials(client: SupabaseClient): Promise<PublicTestimonial[]> {
  try {
    const { data, error } = await client.rpc("public_testimonials", { p_limit: TESTIMONIAL_SHOWCASE_LIMIT });
    if (error) return [];
    return publicTestimonials((data ?? []) as PublicTestimonialRow[]);
  } catch {
    return [];
  }
}
