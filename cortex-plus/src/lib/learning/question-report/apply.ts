import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeQuizQuestion,
  publicQuizQuestion,
  scoreQuizAnswers,
  type PublicQuizQuestion,
  type QuizQuestion,
} from "@/lib/learning/exam-quiz";
import { reviewPromptKey, type StoredReviewItem } from "@/lib/learning/review-items";
import type { ReportDecision, ReportedQuestion } from "@/lib/learning/question-report/decision";
import { lockedKeys } from "@/lib/learning/answer-lock";
import { isUsableExamQuestion, singleExamKey } from "@/lib/learning/mock-exam/single-key";

/**
 * Bildirilen sorunun kaynağı ve düzeltmesi (31 Ekim 2026, Paket J2 #10). Soru her zaman SUNUCUDAKİ kayıttan okunur;
 * öğrencinin gönderdiği soru metnine güvenilmez. Hatalı bulunan soru geçersiz sayılır ve tam puan alır; anahtar
 * kesinse ayrıca düzeltilir. Puan yeniden hesaplanır; tekrar listesi ve Yanlışlar Defteri bozuk soruyu bir daha sormaz
 * (satır silinmez: tekrar "expired", defter "mastered").
 */

export type ReportSource = "node" | "mock";

export type ReportTarget = {
  question: ReportedQuestion;
  /** Yalnız sunucudaki havuz bağlantısı. Denetçiye ve öğrenciye gönderilmez. */
  poolItemId?: string | null;
  prepId: string | null;
  alreadyVoided: boolean;
  /**
   * Öğrenci bu sorunun cevabını gördü mü (Faz 5 §3.1): bildirim düğmesi artık cevaptan önce de açık. Görmediyse sunucu
   * cevabında anahtar, açıklama ve denetçinin gerekçesi gönderilmez (cevabı ele vermesin).
   */
  answerShown: boolean;
  apply: (decision: ReportDecision) => Promise<AppliedFix>;
};

export type AppliedFix = {
  /** Yoldaki testte ekranın yerine koyacağı soru. */
  question?: PublicQuizQuestion;
  /** Yazılı denemede düzeltilen anahtar (inceleme ekranı yerinde günceller). */
  correctedKey?: string[];
  /** Bitmiş denemede ya da testte yeni puan. */
  score?: number;
  total?: number;
};

export type TargetError = "not_found" | "unsupported" | "building" | "not_graded";

export async function loadReportTarget(
  service: SupabaseClient,
  input: { userId: string; source: ReportSource; targetId: string; questionRef: string },
): Promise<ReportTarget | { error: TargetError }> {
  return input.source === "node" ? loadNodeTarget(service, input) : loadMockTarget(service, input);
}

/** Denetim sürerken soru değişti. Eski karar yeni soruya uygulanamaz. */
export class ReportTargetChanged extends Error {}

async function loadNodeTarget(
  service: SupabaseClient,
  input: { userId: string; targetId: string; questionRef: string },
  retry?: { original: string; remaining: number },
): Promise<ReportTarget | { error: TargetError }> {
  const { data: attempt } = await service
    .from("exam_prep_node_attempts")
    .select("id, user_id, exam_prep_id, status, payload, answers, score, total, updated_at")
    .eq("id", input.targetId)
    .maybeSingle();
  if (!attempt || attempt.user_id !== input.userId) return { error: "not_found" };
  const payload = (attempt.payload ?? {}) as { type?: string; building?: boolean; questions?: unknown[] };
  if (payload.type !== "quiz" || !Array.isArray(payload.questions)) return { error: "unsupported" };
  // Test hâlâ yazılıyorsa yazım kaydın üzerine yazar; düzeltme kaybolur.
  if (payload.building === true) return { error: "building" };
  const index = Number(input.questionRef);
  const raw = Number.isInteger(index) && index >= 0 ? payload.questions[index] : null;
  const question = raw ? normalizeQuizQuestion(raw as Parameters<typeof normalizeQuizQuestion>[0]) : null;
  if (!raw || !question) return { error: "not_found" };
  if (retry && JSON.stringify(raw) !== retry.original) throw new ReportTargetChanged();
  const prepId = (attempt.exam_prep_id as string | null) ?? null;

  return {
    prepId,
    poolItemId: (raw as { poolItemId?: string }).poolItemId,
    alreadyVoided: question.voided === true,
    answerShown:
      attempt.status === "completed" ||
      lockedKeys((attempt.answers ?? {}) as Record<string, unknown>).includes(String(index)),
    question: {
      type: "choice",
      text: question.text,
      options: question.options,
      correct: question.correct,
      multi: question.multi,
      explanation: question.explanation ?? null,
      steps: question.steps ?? null,
    },
    apply: async (decision) => {
      const fixed = voidedRow(raw as Record<string, unknown>, decision);
      const questions = [...(payload.questions as unknown[])];
      questions[index] = fixed;
      const nextPayload = { ...payload, questions };
      // Aynı anda iki farklı soru için iptal gelebilir. Önceki görüntüyle
      // diğer düzeltmeyi veya tamamlama sırasında oluşan puanı ezme.
      const nextTime = Math.max(Date.now(), Date.parse(attempt.updated_at) + 1);
      const update: Record<string, unknown> = { payload: nextPayload, updated_at: new Date(nextTime).toISOString() };
      let rescored: { score: number; total: number } | null = null;
      if (attempt.status === "completed") {
        const playable = questions
          .map((row) => normalizeQuizQuestion(row as Parameters<typeof normalizeQuizQuestion>[0]))
          .filter((row): row is QuizQuestion => row !== null);
        rescored = scoreQuizAnswers(playable, (attempt.answers ?? {}) as Record<string, unknown>);
        // Eski yanıtlarda eksik seçimler olabilir. Eski payda değiştiyse de
        // öğrencinin kayıtlı puanı ve başarı oranı birlikte korunur.
        if (typeof attempt.score === "number" && typeof attempt.total === "number" && attempt.total > 0 &&
            (attempt.score > rescored.score || attempt.score * rescored.total > rescored.score * attempt.total)) {
          rescored = { score: attempt.score, total: attempt.total };
        }
        update.score = rescored.score;
        update.total = rescored.total;
      }
      const { data: saved, error } = await service.from("exam_prep_node_attempts").update(update)
        .eq("id", attempt.id).eq("user_id", input.userId).eq("status", attempt.status)
        .eq("updated_at", attempt.updated_at).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!saved) {
        const remaining = retry?.remaining ?? 2;
        if (!remaining) throw new ReportTargetChanged();
        const current = await loadNodeTarget(service, input, { original: JSON.stringify(raw), remaining: remaining - 1 });
        if ("error" in current || current.alreadyVoided) throw new ReportTargetChanged();
        return current.apply(decision);
      }
      if (prepId) await retireReviewItem(service, input.userId, prepId, question);
      // 19 Kasım 2026 (Faz 2 denetimi): yol testinin yanlışı defterde `source_ref = "<deneme>:q:<sıra>"` ile durur;
      // bildirim onu güncellemiyordu, bozuk soru defterde eski anahtarla kalıyordu. Deneme sorusuyla aynı kural.
      const { error: notebookError } = await service
        .from("mistake_entries")
        .update(
          decision.action === "fix" && decision.correctedKey?.length
            ? {
                correct_answer: decision.correctedKey.join(" | "),
                ...(decision.explanation ? { explanation: decision.explanation } : {}),
              }
            : { mastered_at: new Date().toISOString() },
        )
        .eq("user_id", input.userId)
        .eq("source_ref", `${attempt.id}:q:${index}`);
      if (notebookError) {
        console.error("question_report_notebook_failed", { kind: "node", code: notebookError.code ?? null });
      }
      const shown = normalizeQuizQuestion(fixed as Parameters<typeof normalizeQuizQuestion>[0]);
      return {
        question: shown ? publicQuizQuestion(shown) : undefined,
        ...(rescored ? { score: rescored.score, total: rescored.total } : {}),
      };
    },
  };
}

/** Kayıtlı soru satırının geçersiz (ve gerekiyorsa anahtarı düzeltilmiş) hâli. Eski açıklama yanlış anahtarı anlatır. */
export function voidedRow(raw: Record<string, unknown>, decision: ReportDecision): Record<string, unknown> {
  const note = decision.explanation || undefined;
  if (decision.action === "fix" && decision.correctedKey?.length) {
    const { optionWhy: _why, optionReasons: _reasons, steps: _steps, ...rest } = raw;
    void _why;
    void _reasons;
    void _steps;
    return {
      ...rest,
      correct: decision.correctedKey,
      ...(note ? { explanation: note } : {}),
      voided: true,
      keyFixed: true,
      ...(note ? { voidNote: note } : {}),
    };
  }
  return { ...raw, voided: true, ...(note ? { voidNote: note } : {}) };
}

async function retireReviewItem(service: SupabaseClient, userId: string, prepId: string, question: QuizQuestion) {
  const key = reviewPromptKey({
    mode: "choice",
    prompt: question.text,
    options: question.options,
    correct: question.correct,
    multi: question.multi,
  } as StoredReviewItem);
  await service
    .from("exam_prep_review_items")
    .update({ status: "expired" })
    .eq("user_id", userId)
    .eq("exam_prep_id", prepId)
    .eq("prompt_key", key)
    .eq("status", "active")
    .then(
      () => undefined,
      () => undefined,
    );
}

async function loadMockTarget(
  service: SupabaseClient,
  input: { userId: string; targetId: string; questionRef: string },
): Promise<ReportTarget | { error: TargetError }> {
  const { data: exam } = await service
    .from("practice_exams")
    .select("id, user_id, exam_prep_id")
    .eq("id", input.targetId)
    .maybeSingle();
  if (!exam || exam.user_id !== input.userId) return { error: "not_found" };
  const { data: row } = await service
    .from("practice_exam_questions")
    .select("id, question_text, question_type, options, correct_answer, correct_answers, explanation, model_answer, rubric, pool_item_id")
    .eq("id", input.questionRef)
    .eq("exam_id", input.targetId)
    .maybeSingle();
  if (!row) return { error: "not_found" };
  // Geçersiz eski soruyu itiraz yolundan tek bir şık seçerek yeniden etkinleştirme.
  if (!isUsableExamQuestion(row)) return { error: "unsupported" };
  // Bildirim inceleme ekranında: notlanmış deneme şart (puan ona yazılır).
  const { data: attempt } = await service
    .from("practice_exam_attempts")
    .select("id, score")
    .eq("exam_id", input.targetId)
    .eq("user_id", input.userId)
    .not("completed_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!attempt) return { error: "not_graded" };
  const { data: review } = await service
    .from("practice_exam_item_reviews")
    .select("id, verdict, feedback, user_answer, points_max")
    .eq("attempt_id", attempt.id)
    .eq("question_id", row.id)
    .maybeSingle();

  const options = Array.isArray(row.options) && row.options.length
    ? (row.options as unknown[]).map(String)
    : row.question_type === "true_false" ? ["Doğru", "Yanlış"] : [];
  const key = singleExamKey(row);
  const choice = key !== null;
  const rubric = Array.isArray(row.rubric)
    ? (row.rubric as Array<{ text?: string; criterion?: string } | string>)
        .map((item) => (typeof item === "string" ? item : item.text ?? item.criterion ?? ""))
        .filter(Boolean)
    : [];
  const alreadyVoided = Boolean((review?.feedback as { voided?: boolean } | null)?.voided);

  return {
    prepId: (exam.exam_prep_id as string | null) ?? null,
    poolItemId: row.pool_item_id,
    alreadyVoided,
    // Yazılı deneme yalnız notlandıktan sonra bildirilir: cevaplar zaten açık.
    answerShown: true,
    question: {
      type: choice ? "choice" : "open",
      text: String(row.question_text ?? ""),
      options: choice ? options : [],
      correct: choice ? [key] : [],
      multi: false,
      explanation: (row.explanation as string | null) ?? null,
      modelAnswer: (row.model_answer as string | null) ?? null,
      rubric,
    },
    apply: async (decision) => {
      const note = decision.explanation || null;
      const fixedKey = decision.action === "fix" && choice && decision.correctedKey?.length === 1
        ? singleExamKey({ options, correct_answers: decision.correctedKey })
        : null;
      if (decision.action === "fix" && !fixedKey) throw new Error("invalid_exam_correction");
      if (!decision.valid || decision.action === "none") return {};
      // Şüpheli şıkkı saklayıp sayfa yenilenince yeniden doğru göstermeyelim.
      if (choice && (fixedKey || decision.action === "void")) {
        const { error } = await service
          .from("practice_exam_questions")
          .update({
            correct_answer: fixedKey,
            correct_answers: null,
            ...(note ? { explanation: note } : {}),
          })
          .eq("id", row.id);
        if (error) throw new Error(error.message);
      }
      if (review) {
        // İtirazın tam puanı öğrencinin yanlış seçeneğini doğruya dönüştürmez.
        const picked = String(review.user_answer ?? "").trim();
        const matched = !fixedKey || picked === fixedKey;
        const { error } = await service
          .from("practice_exam_item_reviews")
          .update({
            is_correct: matched,
            verdict: matched ? "dogru" : picked ? "yanlis" : "bos",
            points_earned: Number(review.points_max ?? 1),
            ...(note ? { explanation: note } : {}),
            feedback: { met: [], missed: [], note: note ?? undefined, voided: true, keyFixed: Boolean(fixedKey) },
          })
          .eq("id", review.id);
        if (error) throw new Error(error.message);
      }
      // Başka bir soruya itiraz eski çoklu anahtarı yeniden puana katmasın.
      const { data: rows } = await service
        .from("practice_exam_item_reviews")
        .select("points_earned, points_max, question:practice_exam_questions!inner(question_type, options, correct_answer, correct_answers)")
        .eq("question.exam_id", input.targetId)
        .eq("attempt_id", attempt.id);
      let earned = 0;
      let max = 0;
      for (const item of rows ?? []) {
        const question = Array.isArray(item.question) ? item.question[0] : item.question;
        if (!question || !isUsableExamQuestion(question)) continue;
        earned += Number(item.points_earned ?? 0);
        max += Number(item.points_max ?? 0);
      }
      // Eski çoklu sorunun dışarıda kalması kazanılmış puanı düşürmesin.
      const previous = Number(attempt.score ?? 0);
      const score = max > 0 ? Math.max(previous, Math.min(100, Math.round((earned / max) * 100))) : undefined;
      if (score != null && (attempt.score == null || score > previous)) {
        await service.from("practice_exam_attempts").update({ score }).eq("id", attempt.id)
          .or(`score.is.null,score.lt.${score}`);
      }
      // Defter bozuk soruyu bir daha sormasın: düzeltmede doğru anahtar, geçersizde defterden çıkmış sayılır.
      await service
        .from("mistake_entries")
        .update(
          fixedKey
            ? { correct_answer: fixedKey, ...(note ? { explanation: note } : {}) }
            : { mastered_at: new Date().toISOString() },
        )
        .eq("user_id", input.userId)
        .eq("source_question_id", row.id)
        .then(
          () => undefined,
          () => undefined,
        );
      return {
        ...(fixedKey ? { correctedKey: [fixedKey] } : {}),
        ...(score != null ? { score, total: 100 } : {}),
      };
    },
  };
}
