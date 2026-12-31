import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled, SPACED_REVIEW_FLAG } from "@/lib/admin/feature-flags";
import { MASTERY_STREAK } from "./mistake-notebook-rule";
import { prepareRepairRound, type RepairRound } from "./targeted-repair";
import { repeatedMissReviews } from "./repeated-miss";
import { istanbulDay } from "@/lib/istanbul-day";
import type { OralExamReport } from "@/lib/learning/oral-exam";
import {
  REVIEW_SESSION_SIZE,
  gradeReviewAnswer,
  interleaveDue,
  nextReviewStep,
  readStoredReviewItem,
  reviewAfterLine,
  reviewDraftsFromAttempt,
  qualityFromCorrect,
  readQuality,
  readSm2State,
  reviewDueOn,
  reviewReveal,
  sealReviewItem,
  servedForm,
  sm2FromStep,
  withSm2,
  type ReviewAnswer,
  type ReviewAnswerOutcome,
  type ReviewDraft,
  type ReviewItemRow,
  type ReviewStatus,
  type ServedReviewItem,
  type StoredReviewItem,
} from "@/lib/learning/review-items";

/**
 * Günü gelen tekrar (20 Ekim 2026) — kayıt katmanı. Tablo `exam_prep_review_items`: doğru cevabı
 * tuttuğu için yalnız sunucu istemcisiyle (satır güvenliği açık, politika yok). Tablo yoksa ya da
 * sorgu düşerse her okuyucu sessizce boş döner: kart görünmez, tamamlama etkilenmez.
 */

const TABLE = "exam_prep_review_items";

function examDay(value: string | null | undefined): string | null {
  const day = typeof value === "string" ? value.slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

type ExistingRow = {
  id: string;
  prompt_key: string;
  source_ref: string;
  lapse_count: number | null;
  first_missed_on: string | null;
};

/**
 * Tamamlamadan sonra: yeni yanlış yarına, yeni sınav noktası 3 gün sonraya (ürün sahibinin kararı:
 * doğru cevaplanan sınav noktası 2. basamaktan başlar). Kayıtlı soru yeni bir etkinlikte yeniden
 * yanlışsa 1. güne döner. Aynı tamamlama iki kez gelirse (`source_ref` aynı) hiçbir şey yazılmaz.
 *
 * Sıra: oku → ekle → güncelle; RPC yok (tamamlama işleminin kendi RPC'si değişmez).
 */
export async function recordReviewItems(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string;
    nodeId: string | null;
    attemptId: string | null;
    topicId: string | null;
    examDate: string | null;
    drafts: ReviewDraft[];
    now?: Date;
  },
): Promise<{ scheduled: number }> {
  if (!input.drafts.length) return { scheduled: 0 };
  const today = istanbulDay(input.now);
  const examDate = examDay(input.examDate);
  const { data, error } = await service
    .from(TABLE)
    .select("id, prompt_key, source_ref, lapse_count, first_missed_on")
    .eq("exam_prep_id", input.prepId)
    .in(
      "prompt_key",
      input.drafts.map((draft) => draft.promptKey),
    );
  if (error) return { scheduled: 0 };
  const existing = new Map(((data ?? []) as ExistingRow[]).map((row) => [row.prompt_key, row]));
  const stamp = (input.now ?? new Date()).toISOString();

  const fresh: Record<string, unknown>[] = [];
  const lapses: { row: ExistingRow; draft: ReviewDraft; dueOn: string }[] = [];
  for (const draft of input.drafts) {
    const row = existing.get(draft.promptKey);
    if (!row) {
      const step = draft.reason === "miss" ? 0 : 1;
      const dueOn = reviewDueOn({ today, step, examDate });
      if (!dueOn) continue;
      fresh.push({
        user_id: input.userId,
        exam_prep_id: input.prepId,
        topic_id: input.topicId,
        topic_label: draft.topicLabel,
        node_id: input.nodeId,
        attempt_id: input.attemptId,
        source_kind: draft.sourceKind,
        reason: draft.reason,
        source_ref: draft.sourceRef,
        prompt_key: draft.promptKey,
        item: withSm2(draft.item, sm2FromStep(step)),
        interval_step: step,
        due_on: dueOn,
        first_missed_on: draft.reason === "miss" ? today : null,
      });
      continue;
    }
    // Sınav noktası zaten kayıtlıysa dokunulmaz; yalnız yeni bir yanlış satırı sıfırlar.
    if (draft.reason !== "miss" || row.source_ref === draft.sourceRef) continue;
    const dueOn = reviewDueOn({ today, step: 0, examDate });
    if (dueOn) lapses.push({ row, draft, dueOn });
  }

  let scheduled = 0;
  if (fresh.length) {
    const { error: insertError } = await service
      .from(TABLE)
      .upsert(fresh, { onConflict: "exam_prep_id,prompt_key", ignoreDuplicates: true });
    if (!insertError) scheduled += fresh.filter((row) => row.reason === "miss").length;
  }
  for (const { row, draft, dueOn } of lapses) {
    const { error: updateError } = await service
      .from(TABLE)
      .update({
        status: "active",
        interval_step: 0,
        due_on: dueOn,
        item: withSm2(draft.item, sm2FromStep(0)),
        reason: "miss",
        lapse_count: (row.lapse_count ?? 0) + 1,
        source_ref: draft.sourceRef,
        node_id: input.nodeId,
        attempt_id: input.attemptId,
        first_missed_on: row.first_missed_on ?? today,
        ...(row.first_missed_on ? {} : { first_reasked_on: null, first_reask_correct: null }),
        updated_at: stamp,
      })
      .eq("id", row.id)
      .eq("user_id", input.userId)
      .eq("source_ref", row.source_ref);
    if (!updateError) scheduled += 1;
  }
  return { scheduled };
}

/**
 * Düğüm tamamlandıktan sonra tek çağrı (node rotası): özellik anahtarı, taslaklar, sınav günü, kayıt.
 * Hiçbir zaman fırlatmaz; döndürdüğü sayı sonuç ekranındaki "yarın yeniden sorulacak" satırı.
 * Önceden yazım buraya gelmez: yalnız öğrencinin bitirdiği etkinlik.
 */
export async function scheduleReviewsAfterComplete(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string;
    nodeId: string;
    attemptId: string;
    kind: string;
    payload: unknown;
    answers: Record<string, unknown>;
    topicLabel: string | null;
    topicId: string | null;
    oralReport: OralExamReport | null;
    now?: Date;
  },
): Promise<number> {
  try {
    if (!(await isFeatureEnabled(service, SPACED_REVIEW_FLAG))) return 0;
    const drafts = reviewDraftsFromAttempt({
      attemptId: input.attemptId,
      kind: input.kind,
      payload: input.payload,
      answers: input.answers,
      topicLabel: input.topicLabel,
      oralReport: input.oralReport,
    });
    const retry = input.kind === "lesson" && !!input.answers.retryAnswers;
    if (!drafts.length && !retry) return 0;
    const preps = service.from("exam_preps");
    const query = retry ? preps.select("exam_date, learning_preferences") : preps.select("exam_date");
    const { data: prep, error } = await query
      .eq("id", input.prepId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (error || !prep) return 0;
    const scheduledDrafts = retry && "learning_preferences" in prep
      ? await repeatedMissReviews(service, input, prep.learning_preferences, drafts).catch(() => drafts)
      : drafts;
    const { scheduled } = await recordReviewItems(service, {
      userId: input.userId,
      prepId: input.prepId,
      nodeId: input.nodeId,
      attemptId: input.attemptId,
      topicId: input.topicId,
      examDate: ((prep as { exam_date?: string | null }).exam_date as string | null) ?? null,
      drafts: scheduledDrafts,
      now: input.now,
    });
    return scheduled;
  } catch {
    // Tekrar kaydı tamamlamayı geri almaz.
    return 0;
  }
}

/** Bu hazırlıkta bugün sorulacak tekrar. Sınav geçtiyse ya da okuma düşerse 0 (kart görünmez). */
export async function countDueReviewItems(
  service: SupabaseClient,
  input: { userId: string; prepId: string; examDate: string | null; now?: Date },
): Promise<number> {
  const today = istanbulDay(input.now);
  const exam = examDay(input.examDate);
  if (exam && exam < today) return 0;
  try {
    const { count, error } = await service
      .from(TABLE)
      .select("id", { count: "exact", head: true })
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("status", "active")
      .lte("due_on", today);
    if (error) return 0;
    return Math.max(0, Number(count) || 0);
  } catch {
    return 0;
  }
}

/** Hazırlık sayfası: anahtar kapalıysa 0. */
export async function dueReviewCountForPrep(
  service: SupabaseClient,
  input: { userId: string; prepId: string; examDate: string | null },
): Promise<number> {
  try {
    if (!(await isFeatureEnabled(service, SPACED_REVIEW_FLAG))) return 0;
  } catch {
    return 0;
  }
  return countDueReviewItems(service, input);
}

const ROW_COLUMNS = "id, topic_label, source_kind, source_ref, reason, item, interval_step, due_on, status, ask_count, lapse_count";
const REPAIR_COLUMNS = `${ROW_COLUMNS}, node_id, attempt_id`;

/** Bugünün oturumu: önce yanlışlar, konular arasında sırayla; bozuk satır sessizce atlanır. */
export async function loadDueReviewItems(
  service: SupabaseClient,
  input: { userId: string; prepId: string; examDate: string | null; limit?: number; now?: Date },
): Promise<{ items: ServedReviewItem[]; total: number }> {
  const today = istanbulDay(input.now);
  const exam = examDay(input.examDate);
  if (exam && exam < today) return { items: [], total: 0 };
  try {
    const { data, error } = await service
      .from(TABLE)
      .select(ROW_COLUMNS)
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("status", "active")
      .lte("due_on", today)
      .order("due_on", { ascending: true })
      .limit(200);
    if (error || !data) return { items: [], total: 0 };
    const sealed = interleaveDue(data as ReviewItemRow[]).flatMap((row) => {
      const item = sealReviewItem(row);
      return item ? [item] : [];
    });
    return { items: sealed.slice(0, input.limit ?? REVIEW_SESSION_SIZE), total: sealed.length };
  } catch {
    return { items: [], total: 0 };
  }
}

/**
 * Faz 4 — uyarlamalı hedefli tekrar (ücretsiz): Zayıf / Gelişiyor / tuzak konuların kayıtlı soruları, günü gelmemiş
 * olsalar da. Konu listesi boşsa hazırlığın bütün etkin kayıtlı soruları. Model yok, kredi yok.
 */
export async function loadTargetedReviewItems(
  service: SupabaseClient,
  input: { userId: string; prepId: string; topicLabels: string[]; limit?: number; now?: Date; repair?: { examDate: string | null } },
): Promise<{ items: ServedReviewItem[]; total: number; repair?: RepairRound }> {
  const wanted = new Set(input.topicLabels.map((label) => label.trim().toLocaleLowerCase("tr-TR")).filter(Boolean));
  const reviews = service.from(TABLE);
  const query = input.repair ? reviews.select(REPAIR_COLUMNS) : reviews.select(ROW_COLUMNS);
  const { data, error } = await query
    .eq("user_id", input.userId)
    .eq("exam_prep_id", input.prepId)
    .eq("status", "active")
    .order("due_on", { ascending: true })
    .limit(300);
  if (error) {
    console.error("targeted_review_read_failed", { prepId: input.prepId, message: error.message });
    return { items: [], total: 0 };
  }
  const rows = (data ?? []) as ReviewItemRow[];
  // Ertesi güne ayrılan yeni örnek bugün bekleme oyununda veya hedefli tekrarda açılmamalı.
  const today = istanbulDay(input.now);
  const available = rows.filter(row => !row.source_ref?.startsWith("uncertain:") || row.due_on <= today);
  const matching = wanted.size
    ? available.filter((row) => wanted.has(String(row.topic_label ?? "").trim().toLocaleLowerCase("tr-TR")))
    : available;
  const sealed = interleaveDue(matching).flatMap((row) => {
    const item = sealReviewItem(row);
    return item ? [item] : [];
  });
  const items = sealed.slice(0, input.limit ?? REVIEW_SESSION_SIZE);
  if (input.repair) {
    const round = await prepareRepairRound(service, {
      userId: input.userId, prepId: input.prepId, examDate: input.repair.examDate, today, rows: matching, items,
    }).catch(() => null);
    if (round) return { ...round, total: sealed.length };
  }
  return { items, total: sealed.length };
}

/** Bekleme oyunundaki soru sayısı üst sınırı (içerik üretilirken beklenen süre ~10-90 sn). */
export const WAIT_REVIEW_MAX = 5;

/**
 * Bekleme oyunu (5 Aralık 2026, ürün sahibinin kararı: "bekleme oyuna dönsün"): öğrenci bir içeriğin yazılmasını
 * beklerken bu hazırlığın kayıtlı tekrar sorularından birkaçı. Önce günü gelenler (cevap tekrar takvimini
 * ilerletir), eksik kalırsa günü gelmemiş kayıtlı sorular (cevap yalnız notlanır, takvim değişmez: istemci hepsini
 * `practice` ile gönderir, sunucu günü gelmiş olanı yine gerçek cevap sayar). Model yok, kredi yok. Sınav geçtiyse
 * ya da okuma düşerse boş döner: bekleme kartı ısıtma kartlarıyla kalır.
 */
export async function loadWaitReviewItems(
  service: SupabaseClient,
  input: { userId: string; prepId: string; examDate: string | null; limit?: number; now?: Date },
): Promise<ServedReviewItem[]> {
  const limit = Math.max(1, Math.min(WAIT_REVIEW_MAX, Math.floor(input.limit ?? 3)));
  const today = istanbulDay(input.now);
  const exam = examDay(input.examDate);
  if (exam && exam < today) return [];
  try {
    const due = await loadDueReviewItems(service, { ...input, limit });
    const picked = [...due.items];
    if (picked.length < limit) {
      const fill = await loadTargetedReviewItems(service, {
        userId: input.userId,
        prepId: input.prepId,
        topicLabels: [],
        now: input.now,
        limit: limit * 2,
      });
      const taken = new Set(picked.map((item) => item.id));
      for (const item of fill.items) {
        if (picked.length >= limit) break;
        if (!taken.has(item.id)) picked.push(item);
      }
    }
    return picked.slice(0, limit);
  } catch {
    return [];
  }
}

type AnswerRow = ReviewItemRow & {
  correct_count: number;
  last_answered_on: string | null;
  last_result: boolean | null;
  first_missed_on: string | null;
  first_reasked_on: string | null;
};

export type { ReviewAnswerOutcome };

export type ReviewAnswerError = { error: "not_found" | "not_due" | "invalid_answer" | "save_failed" };

function outcomeFor(
  item: StoredReviewItem,
  askedAt: number,
  result: { correct: boolean; step: number; dueOn: string | null; status: ReviewStatus },
  today: string,
  remaining: number,
): ReviewAnswerOutcome {
  return {
    correct: result.correct,
    mode: item.mode,
    ...reviewReveal(item, askedAt),
    step: result.step,
    dueOn: result.dueOn,
    status: result.status,
    line: reviewAfterLine({ mode: item.mode, correct: result.correct, status: result.status, dueOn: result.dueOn, today }),
    remaining,
  };
}

/**
 * Yeni örnekteki hata tekrar kaydına aittir. Defterde öğrenilen asıl soruyu
 * yeniden açarız. İlk yanlış, asıl soru ve doğru anahtarı değişmez.
 * Konu adıyla eşlemek, farklı hazırlıklardaki adaş konuları karıştırır.
 */
async function reopenForgottenQuestion(service: SupabaseClient, userId: string, row: ReviewItemRow, today: string) {
  const ref = /^([^:]+):(quiz|lesson_check|true_false):(\d+)$/.exec(row.source_ref ?? "");
  if (!ref || row.source_kind !== ref[2]) return;
  const suffix = ref[2] === "quiz" ? "q" : ref[2] === "lesson_check" ? "lc" : "tf";
  const { error } = await service.from("mistake_entries")
    .update({ mastered_at: null, correct_streak: 0 })
    .eq("user_id", userId)
    .eq("source", row.source_kind)
    .eq("source_ref", `${ref[1]}:${suffix}:${ref[3]}`)
    .gte("correct_streak", MASTERY_STREAK)
    .lt("mastered_at", today + "T00:00:00+03:00");
  if (error) throw error;
}

const ANSWER_COLUMNS = `${ROW_COLUMNS}, correct_count, last_answered_on, last_result, first_missed_on, first_reasked_on`;

/** Kayıtlı cevap: aynı gün ikinci tıklama ya da ikinci sekme yeniden yazmaz. */
function storedOutcome(row: AnswerRow, item: StoredReviewItem, today: string, remaining: number): ReviewAnswerOutcome {
  const status = (row.status as ReviewStatus) ?? "active";
  return outcomeFor(
    item,
    Math.max(0, row.ask_count - 1),
    {
      correct: row.last_result === true,
      step: row.interval_step,
      dueOn: status === "active" ? row.due_on : null,
      status,
    },
    today,
    remaining,
  );
}

/**
 * Cevap sunucuda notlanır; anahtar istemciye cevaptan önce gitmez. İyimser eşzamanlılık:
 * güncelleme `ask_count` eşitse yazar; başka sekme önce yazdıysa kayıtlı sonuç döner.
 */
export async function answerReviewItem(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string;
    itemId: string;
    answer: ReviewAnswer;
    examDate: string | null;
    now?: Date;
    /**
     * Faz 4 hedefli tekrar: günü gelmemiş kayıtlı soru da sorulur; cevap notlanır ve gösterilir, tekrar takvimi
     * değişmez (günü gelince yine sorulur). Günü gelmiş soru her zamanki gibi takvimi ilerletir.
     */
    practice?: boolean;
  },
): Promise<(ReviewAnswerOutcome & { topicLabel: string | null; practiced: boolean }) | ReviewAnswerError> {
  const today = istanbulDay(input.now);
  const examDate = examDay(input.examDate);
  const remaining = () => countDueReviewItems(service, { userId: input.userId, prepId: input.prepId, examDate, now: input.now });
  const read = async () => {
    const { data, error } = await service
      .from(TABLE)
      .select(ANSWER_COLUMNS)
      .eq("id", input.itemId)
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .maybeSingle();
    return error ? null : ((data as AnswerRow | null) ?? null);
  };

  const row = await read();
  if (!row) return { error: "not_found" };
  const item = readStoredReviewItem(row.item);
  if (!item) return { error: "not_found" };
  const topicLabel = (row.topic_label as string | null) ?? null;
  const due = row.status === "active" && row.due_on <= today && !(row.last_answered_on === today && row.ask_count > 0);
  // Kimliği daha önce görülmüş olsa bile tereddüt sorusu günü gelmeden açılamaz.
  if (row.source_ref?.startsWith("uncertain:") && row.due_on > today) {
    if (row.last_answered_on === today && row.ask_count > 0) {
      return { ...storedOutcome(row, item, today, await remaining()), topicLabel, practiced: false };
    }
    return { error: "not_due" };
  }
  if (input.practice && !due) {
    if (row.status !== "active" && row.status !== "learned") return { error: "not_found" };
    const practiced = gradeReviewAnswer(item, row.ask_count, input.answer);
    if (practiced === null) return { error: "invalid_answer" };
    return {
      ...outcomeFor(
        item,
        row.ask_count,
        { correct: practiced, step: row.interval_step, dueOn: row.status === "active" ? row.due_on : null, status: (row.status as ReviewStatus) ?? "active" },
        today,
        await remaining(),
      ),
      topicLabel,
      practiced: true,
    };
  }
  if (row.last_answered_on === today && row.ask_count > 0) {
    return { ...storedOutcome(row, item, today, await remaining()), topicLabel, practiced: false };
  }
  if (row.status !== "active" || row.due_on > today) return { error: "not_due" };

  const correct = gradeReviewAnswer(item, row.ask_count, input.answer);
  if (correct === null) return { error: "invalid_answer" };
  const quality = readQuality(input.answer.quality) ?? qualityFromCorrect(correct);
  const next = nextReviewStep({
    step: row.interval_step,
    correct,
    quality,
    today,
    examDate,
    sm2: readSm2State(item, row.interval_step),
  });
  const firstReask = Boolean(row.first_missed_on && !row.first_reasked_on);
  const { data: updated, error } = await service
    .from(TABLE)
    .update({
      interval_step: next.step,
      due_on: next.dueOn ?? row.due_on,
      status: next.status,
      item: withSm2(item, next.sm2),
      ask_count: row.ask_count + 1,
      correct_count: (row.correct_count ?? 0) + (correct ? 1 : 0),
      lapse_count: (row.lapse_count ?? 0) + (correct ? 0 : 1),
      last_answered_on: today,
      last_result: correct,
      ...(firstReask ? { first_reasked_on: today, first_reask_correct: correct } : {}),
      updated_at: (input.now ?? new Date()).toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", input.userId)
    .eq("ask_count", row.ask_count)
    .eq("status", "active")
    .eq("source_ref", row.source_ref)
    .select("id");
  if (error) return { error: "save_failed" };
  if (Array.isArray(updated) && updated.length) {
    // Yalnız gününde notlanmış ilk yanıt. Serbest tekrar ve ikinci cihaz buraya giremez.
    if (!correct && row.reason === "miss" && item.mode === "choice") {
      const form = servedForm(item, row.ask_count);
      const picked = Array.isArray(input.answer.pick) ? input.answer.pick : [input.answer.pick];
      if (form && picked.length === 1 && picked[0] && form.options.includes(picked[0])) {
        await reopenForgottenQuestion(service, input.userId, row, today).catch(() => {
          console.error("notebook_lapse_failed", { itemId: row.id });
        });
      }
    }
    // Tekrar doğruluğu basamak basamak (23 Ekim 2026): cevap anındaki basamak (0 = 1. gün … 3 = 14. gün).
    // Faz 4: yazım hatası yutulmaz — günlüğe iner; öğrencinin cevabı (kart ilerlemesi) yine geçerli kalır.
    const { error: answerLogError } = await service.from("exam_prep_review_answers").insert({
      user_id: input.userId,
      exam_prep_id: input.prepId,
      item_id: row.id,
      topic_label: row.topic_label ?? null,
      step: Math.max(0, Math.min(3, row.interval_step ?? 0)),
      correct,
      answered_on: today,
    });
    if (answerLogError) {
      console.error("review_answer_insert_failed", { prepId: input.prepId, itemId: row.id, message: answerLogError.message });
    }
  }
  if (!Array.isArray(updated) || !updated.length) {
    const again = await read();
    if (again && again.last_answered_on === today && again.ask_count > row.ask_count) {
      return { ...storedOutcome(again, item, today, await remaining()), topicLabel, practiced: false };
    }
    return { error: "save_failed" };
  }
  return { ...outcomeFor(item, row.ask_count, { correct, ...next }, today, await remaining()), topicLabel, practiced: false };
}
