/**
 * "Yeni Sorularla Üret" (3 Aralık 2026, kural D) için konunun eski setleri: yol adımının bütün eski denemeleri ve aynı
 * konunun öbür adımları (`exam_prep_node_attempts`), hazırlığın önceki yazılı denemeleri (`practice_exam_questions`) ve
 * Çalışma Stüdyosu'nun önceki setleri (`quiz_questions`, `flashcards`). Yalnız okuma; eski set silinmez. Okuma düşerse
 * boş liste: üretim bugünkü gibi sürer (istem değişmez). Model çağrısı ve kredi yok.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { askedItemsFromPayload } from "@/lib/learning/previous-items";
import { readLessonV3 } from "@/lib/learning/lesson-v3";
import { limitPreviousQuestions } from "@/lib/learning/anti-clone";
import type { PreviousSet } from "@/lib/learning/regenerate-copy";

type Payload = Record<string, unknown> | null | undefined;

/** Ders gövdesinin soru kökleri ve kavram özetleri ("Kavram: …"). Ders değilse boş. */
export function lessonItemsFromPayload(payload: Payload): string[] {
  if (!payload || payload.type !== "lesson") return [];
  const lesson = readLessonV3(payload.lesson);
  if (!lesson) return [];
  const out: string[] = [];
  const concepts = new Set<string>();
  for (const screen of lesson.screens) {
    const concept = (screen.concept || screen.heading || "").trim();
    if (concept && !concepts.has(concept)) {
      concepts.add(concept);
      out.push(`Kavram: ${concept}`);
    }
    for (const block of screen.blocks) {
      if (block.type !== "check") continue;
      const check = block.check as { prompt?: unknown; review?: { prompt?: unknown } | null };
      if (typeof check.prompt === "string" && check.prompt.trim()) out.push(check.prompt.trim());
      if (typeof check.review?.prompt === "string" && check.review.prompt.trim()) out.push(check.review.prompt.trim());
    }
  }
  return out;
}

/** Bir kaydın yeni sette tekrar edilmeyecek öğeleri: soru kökü, önerme, kart, sözlü sorusu, dinleme kontrolü, ders. */
export function regenerationItemsFromPayload(payload: Payload): string[] {
  return [...askedItemsFromPayload(payload).map((item) => item.text), ...lessonItemsFromPayload(payload)];
}

/**
 * Sıra: bu adımın setleri (yeniden eskiye), sonra aynı konunun öbür adımları. Tekrarsız, sınırlı
 * (`limitPreviousQuestions`). Saf; test edilir.
 */
export function collectRegenerationItems(
  rows: readonly { payload: Payload; nodeId?: string | null }[],
  input: { nodeId: string },
): string[] {
  const own: string[] = [];
  const topic: string[] = [];
  for (const row of rows) {
    const items = regenerationItemsFromPayload(row.payload);
    (row.nodeId === input.nodeId ? own : topic).push(...items);
  }
  return limitPreviousQuestions([...own, ...topic]);
}

/** Yol adımı: bu adımın ve aynı konunun eski setleri. */
export async function loadNodeRegenerationItems(
  service: SupabaseClient,
  input: { userId: string; prepId: string; nodeId: string; topicId?: string | null },
): Promise<string[]> {
  try {
    const base = () =>
      service
        .from("exam_prep_node_attempts")
        .select("payload, node_id, created_at")
        .eq("user_id", input.userId)
        .eq("exam_prep_id", input.prepId)
        .not("payload", "is", null)
        .in("status", ["completed", "active"]);
    const [node, topic] = await Promise.all([
      base().eq("node_id", input.nodeId).order("created_at", { ascending: false }).limit(20),
      input.topicId
        ? base().eq("topic_id", input.topicId).order("created_at", { ascending: false }).limit(30)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);
    const rows = [...(node.data ?? []), ...(topic.data ?? [])].map((row) => ({
      payload: (row as { payload?: Payload }).payload,
      nodeId: typeof (row as { node_id?: unknown }).node_id === "string" ? ((row as { node_id: string }).node_id) : null,
    }));
    return collectRegenerationItems(rows, { nodeId: input.nodeId });
  } catch {
    return [];
  }
}

/** Yazılı deneme: hazırlığın önceki kâğıtlarının kökleri (yeniden eskiye). */
export async function loadPreviousMockQuestions(
  service: SupabaseClient,
  input: { userId: string; prepId: string },
): Promise<string[]> {
  try {
    const { data: exams } = await service
      .from("practice_exams")
      .select("id")
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .order("created_at", { ascending: false })
      .limit(8);
    const ids = (exams ?? []).map((row) => String((row as { id?: unknown }).id ?? "")).filter(Boolean);
    if (!ids.length) return [];
    const { data: rows } = await service
      .from("practice_exam_questions")
      .select("question_text")
      .in("exam_id", ids)
      .limit(120);
    return limitPreviousQuestions((rows ?? []).map((row) => String((row as { question_text?: unknown }).question_text ?? "")));
  } catch {
    return [];
  }
}

/**
 * Çalışma Stüdyosu: öğrencinin kendi önceki setleri (test ve doğru/yanlış `quizzes` → `quiz_questions`, kartlar
 * `flashcard_sets` → `flashcards`). Sahiplik sunucuda: yalnız bu öğrencinin setleri okunur; başkasının kimliği sessizce
 * düşer. Tarayıcıdan metin alınmaz (istem enjeksiyonu yok), yalnız set kimliği.
 */
export async function loadStudioPreviousQuestions(
  service: SupabaseClient,
  input: { userId: string; kind: "quiz" | "cards"; setIds: readonly string[] },
): Promise<string[]> {
  const ids = [...new Set(input.setIds.filter((id) => typeof id === "string" && id))].slice(0, 10);
  if (!ids.length) return [];
  try {
    if (input.kind === "quiz") {
      const { data: owned } = await service.from("quizzes").select("id").eq("user_id", input.userId).in("id", ids);
      const mine = (owned ?? []).map((row) => String((row as { id?: unknown }).id ?? "")).filter(Boolean);
      if (!mine.length) return [];
      const { data: rows } = await service
        .from("quiz_questions")
        .select("question_text")
        .in("quiz_id", mine)
        .limit(120);
      return limitPreviousQuestions((rows ?? []).map((row) => String((row as { question_text?: unknown }).question_text ?? "")));
    }
    const { data: owned } = await service.from("flashcard_sets").select("id").eq("user_id", input.userId).in("id", ids);
    const mine = (owned ?? []).map((row) => String((row as { id?: unknown }).id ?? "")).filter(Boolean);
    if (!mine.length) return [];
    const { data: rows } = await service.from("flashcards").select("front_text, back_text").in("set_id", mine).limit(150);
    return limitPreviousQuestions(
      (rows ?? []).map((row) => {
        const card = row as { front_text?: unknown; back_text?: unknown };
        return `${String(card.front_text ?? "")} ${String(card.back_text ?? "")}`.trim();
      }),
    );
  } catch {
    return [];
  }
}

/**
 * Yol adımının önceki setleri ("Önceki setler", 0 Kredi): bitmiş, üretilmiş denemeler (tekrar kopyaları sayılmaz),
 * yeniden eskiye, en çok 10. Okuma düşerse boş.
 */
export async function loadPreviousSets(
  service: SupabaseClient,
  input: { userId: string; prepId: string; nodeId: string },
): Promise<PreviousSet[]> {
  try {
    const { data } = await service
      .from("exam_prep_node_attempts")
      .select("id, created_at, score, total, reviewed:payload->>reviewed, replayed:payload->>replayed")
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("node_id", input.nodeId)
      .eq("status", "completed")
      .not("payload", "is", null)
      .order("created_at", { ascending: false })
      .limit(20);
    return ((data ?? []) as Record<string, unknown>[])
      .filter((row) => row.reviewed !== "true" && row.reviewed !== true && row.replayed !== "true" && row.replayed !== true)
      .slice(0, 10)
      .map((row) => ({
        id: String(row.id ?? ""),
        createdAt: String(row.created_at ?? ""),
        score: typeof row.score === "number" ? row.score : null,
        total: typeof row.total === "number" ? row.total : null,
      }))
      .filter((row) => row.id);
  } catch {
    return [];
  }
}
