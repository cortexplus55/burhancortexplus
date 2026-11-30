import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { countMistakes, loadOpenMistakes } from "@/lib/learning/mistake-notebook";
import type { NotebookCounts, NotebookMistake } from "@/lib/teacher/mistake-run";

/** Öğretmenin okuduğu defter kayıtları: defterin kendi sırasıyla (en çok yanlış önce) en çok 10 kayıt. */
export const TUTOR_NOTEBOOK_LIMIT = 10;

/**
 * Yanlışlar defteri, öğretmen sohbeti için (30 Kasım 2026): son çözülmemiş soruların tam metni, şıkları, öğrencinin ilk
 * yanlış cevabı, doğru cevap ve açıklama. Okumalar öğrencinin kimliğiyle süzülür (defterin kendi yükleyicileri).
 * Doğru cevap yalnız sunucuda kalır: soru kartı ve öğretmenin istemi onu taşımaz; cevap gelince notlamada kullanılır.
 */
export async function loadNotebookForTutor(
  service: SupabaseClient,
  userId: string,
): Promise<{ rows: NotebookMistake[]; counts: NotebookCounts }> {
  const [groups, counts] = await Promise.all([loadOpenMistakes(service, userId, 40), countMistakes(service, userId)]);
  const rows = groups
    .flatMap((group) => group.entries)
    .sort((a, b) => (b.wrongCount ?? 1) - (a.wrongCount ?? 1))
    .slice(0, TUTOR_NOTEBOOK_LIMIT)
    .map((entry) => ({
      id: entry.id,
      topicLabel: entry.topicLabel ?? null,
      question: String(entry.questionText ?? ""),
      options: Array.isArray(entry.options) ? entry.options.map(String) : [],
      correctAnswer: entry.correctAnswer ?? null,
      firstWrongAnswer: entry.firstWrongAnswer ?? null,
      explanation: entry.explanation ?? null,
      wrongCount: Number(entry.wrongCount ?? 1),
    }));
  return { rows, counts };
}
