import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { reviewNotes } from "./mock-exam/review-followup";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Hazırlığın notlanmış denemeleri (10 Kasım 2026).
 *
 * İlerleme sekmesi denemeleri yalnız yol adımının kayıtlarından okuyordu. Kurulumdan çözülen yazılı deneme kendi
 * tablosuna (`practice_exam_attempts`) yazılır ve yoldaki adımı ancak adım açıksa bitirir (30 Ekim 2026, Paket I #8);
 * adım kilitliyken çözülen deneme İlerleme'de hiç görünmüyordu: "Henüz deneme çözmedin", Deneme Performansı %0.
 * Bu okuyucu denemeyi kendi kaydından getirir; her denemenin en son notlanan çözümü sayılır.
 */
export type PrepMockResult = {
  examId: string;
  practiceOnly?: boolean;
  title: string;
  /** 0–100; notlandırmanın yazdığı yüzde. */
  pct: number;
  /** Notlandığı an (ISO). */
  date: string;
  /** Geçerli soru sayısı; okunamadıysa null. */
  questions: number | null;
  /** Soru soru inceleme sayfası. */
  href: string;
};

type ExamRow = { id: string; title: string | null };
type AttemptRow = { exam_id: string; analysis?: string | null; score: number | string | null; completed_at: string | null };

/** Postgres numeric notu sayı veya metin gelebilir. Boş not, sıfır puan değildir. */
export function readMockScore(value: unknown): number | null {
  const score = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof score === "number" && score >= 0 && score <= 100 ? score : null;
}

/** Saf birleştirici: deneme başına en son notlanan çözüm, yeniden eskiye. */
export function mockResultsFromRows(input: {
  prepId: string;
  exams: ExamRow[];
  attempts: AttemptRow[];
  questionCounts?: Map<string, number>;
}): PrepMockResult[] {
  const examById = new Map(input.exams.map((exam) => [exam.id, exam]));
  const latest = new Map<string, { score: number; completed_at: string; practiceOnly: boolean }>();
  for (const attempt of input.attempts) {
    if (!attempt.completed_at || !examById.has(attempt.exam_id)) continue;
    const score = readMockScore(attempt.score);
    if (score == null) continue;
    const seen = latest.get(attempt.exam_id);
    if (!seen || Date.parse(attempt.completed_at) > Date.parse(seen.completed_at)) {
      latest.set(attempt.exam_id, {
        score, completed_at: attempt.completed_at, practiceOnly: reviewNotes(attempt.analysis).fields.practiceOnly === true,
      });
    }
  }
  return [...latest]
    .map(([examId, attempt]) => ({
      examId,
      ...(attempt.practiceOnly ? { practiceOnly: true } : {}),
      title: attempt.practiceOnly ? "Öğretici çalışma" : examById.get(examId)?.title?.trim() || "Yazılı deneme",
      pct: Math.round(attempt.score),
      date: attempt.completed_at,
      questions: input.questionCounts?.get(examId) ?? null,
      href: `/deneme-sinavlari/${input.prepId}/deneme/${examId}/incele`,
    }))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Yalnız sahipliği doğrulanmış ve notlanmış denemeleri sunucuda say. Anahtarlar istemciye çıkmaz. */
async function countQuestions(userId: string, prepId: string, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!ids.length) return counts;
  const service = createServiceClient();
  const size = 500;
  for (let start = 0; ; start += size) {
    const { data, error } = await service.from("practice_exam_questions")
      .select("exam_id, question_type, options, correct_answer, correct_answers, practice_exams!inner(user_id, exam_prep_id)")
      .eq("practice_exams.user_id", userId)
      .eq("practice_exams.exam_prep_id", prepId)
      .in("exam_id", ids)
      .order("id")
      .range(start, start + size - 1);
    if (error || !data) return new Map(); // Kısmi sayıyı tam sayı olarak gösterme.
    for (const row of data) {
      counts.set(row.exam_id, (counts.get(row.exam_id) ?? 0) + Number(isUsableExamQuestion(row)));
    }
    if (data.length < size) return counts;
  }
}

/**
 * Hazırlığın notlanmış denemelerini okur. Okuma düşerse boş liste döner: İlerleme sayfası deneme kaydı yüzünden
 * düşmez (yol adımının kayıtları yine gösterilir).
 */
export async function loadPrepMockResults(db: SupabaseClient, userId: string, prepId: string): Promise<PrepMockResult[]> {
  try {
    const { data: exams, error } = await db
      .from("practice_exams")
      .select("id, title")
      .eq("user_id", userId)
      .eq("exam_prep_id", prepId)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error || !exams?.length) return [];
    const ids = exams.map((exam) => String(exam.id));
    const { data: attempts, error: attemptError } = await db
      .from("practice_exam_attempts")
      .select("exam_id, score, completed_at, analysis")
      .eq("user_id", userId)
      .in("exam_id", ids)
      .not("completed_at", "is", null)
      .not("score", "is", null)
      .gte("score", 0)
      .lte("score", 100)
      .order("completed_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200);
    if (attemptError || !attempts?.length) return [];
    const completed = new Set(attempts.map((attempt) => attempt.exam_id));
    const questionCounts = await countQuestions(userId, prepId, ids.filter((id) => completed.has(id)))
      .catch(() => undefined);
    return mockResultsFromRows({
      prepId,
      exams: exams.map((exam) => ({ id: String(exam.id), title: (exam.title as string | null) ?? null })),
      attempts: (attempts ?? []) as AttemptRow[],
      questionCounts,
    });
  } catch {
    return [];
  }
}
