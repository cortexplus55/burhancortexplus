import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readLessonV3, screenCheck, screenConcept } from "./lesson-v3";
import { recordedGrade, type LessonCheckAnswer } from "./lesson-play";
import { lessonCheckItem, readStoredReviewItem, screenSource, type StoredReviewItem } from "./review-items";
import { poolSliceForTopic, sliceOutcomeIds } from "@/lib/content-pool/serve";
import { examChoiceConsistent } from "./mock-exam/publication-key";
import { reviewedPoolChoice } from "./mock-exam/reviewed-pool-choice";
import type { PoolExamItem } from "./mock-exam/pool-pick";

const normalize = (text: string) => text.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\d]+/gu," ").trim();

export function confidenceSource(payload: unknown, savedAnswers: unknown, index: number) {
  const data = payload as {type?:string; lesson?:unknown; reviewed?:boolean} | null;
  if (data?.type !== "lesson" || data.reviewed === true) return null;
  const screens = readLessonV3(data.lesson)?.screens;
  const screen = screens?.[index];
  if (!screens || !screen) return null;
  const check = screenCheck(screen);
  const answers = savedAnswers as Record<string, unknown> | null;
  const entry = (answers?.lessonAnswers as Record<string, LessonCheckAnswer> | undefined)?.[index];
  if (!check || !answers || !entry || typeof entry !== "object") return null;
  const grade = recordedGrade(check, entry, answers, index);
  if (!grade.correct || grade.half || grade.unmeasured) return null;

  const concept = screenConcept(screen);
  const prompt = normalize(check.prompt);
  const original = lessonCheckItem(check, screenSource(screen));
  let variant: StoredReviewItem | null = null;
  if (original?.mode === "choice" && original.variant && normalize(original.variant.prompt) !== prompt) {
    const v = original.variant;
    if (v.explanation && v.correct.length === 1 && new Set(v.options.map(normalize)).size === v.options.length &&
        (original.trueFalse || examChoiceConsistent({
          text: v.prompt, options: v.options, correctAnswers: v.correct, explanation: v.explanation, optionWhy: [],
        }))) {
      variant = readStoredReviewItem({mode:"choice", multi:false, trueFalse:original.trueFalse, ...v});
    }
  }

  // Yeni kök yazılmaz. Önce yazarın ikinci sorusu, sonra doğrulanmış havuz.
  // Son seçenek, aynı kaynak ve kavramdaki farklı çözümlü örneğin hatırlama kartı.
  let recall: StoredReviewItem | null = null;
  for (let i = index; i >= 0 && !recall; i--) {
    const part = screens[i]!;
    if (screenConcept(part) !== concept || part.source?.file !== screen.source?.file || part.source?.page !== screen.source?.page) break;
    for (const block of part.blocks) {
      if (block.type !== "example" || normalize(block.example.prompt) === prompt) continue;
      recall = readStoredReviewItem({mode:"recall", front:block.example.prompt, back:block.example.solution});
      break;
    }
  }
  return { concept, prompt, variant, recall };
}

export async function differentPoolReview(service: SupabaseClient, userId: string, prefs: unknown, topic: string, prompt: string | string[]) {
  const selection = await poolReviewSelection(service, userId, prefs, topic, prompt);
  return selection && selection !== "unavailable" ? selection.exercise : null;
}

/**
 * Geçmiş yalnız ilk seçimde kullanılır. Yanıt geldiğinde başka cihazın geçmişi
 * farklı olsa bile aynı kaydı, hâlâ doğrulanmış ve kapsamdaysa geri getir.
 * İstemcinin o soruyu gerçekten görüp görmediğini çağıran uç imzadan denetler.
 */
export async function poolReviewSelection(
  service: SupabaseClient, userId: string, prefs: unknown, topic: string, prompt: string | string[], itemId?: string,
) {
  const slice = poolSliceForTopic(prefs, topic);
  if (!slice?.units.length) return null;
  const outcomes = sliceOutcomeIds(slice);
  const query = service.from("item_bank")
    .select("id,unit_id,outcome_id,difficulty,stem,choices,answer,explanation,qa")
    .eq("status","verified").in("unit_id", slice.units.map(u => u.unitId));
  const {data, error} = await (itemId ? query.eq("id", itemId).limit(1) : query.order("id").limit(80));
  if (error) return "unavailable" as const;
  if (!data?.length) return null;
  const seen = new Set<string>();
  if (!itemId) {
    const {data:previous, error:historyError} = await service.from("item_responses").select("item_id")
      .eq("user_id",userId).in("item_id", data.map(item => item.id));
    if (historyError) return "unavailable" as const;
    for (const row of previous ?? []) seen.add(row.item_id);
  }
  const originals = new Set((Array.isArray(prompt) ? prompt : [prompt]).map(normalize));
  const match = (data as PoolExamItem[]).find(item => (!itemId || item.id === itemId)
    && !seen.has(item.id) && (!outcomes || outcomes.has(item.outcome_id))
    && item.stem && !originals.has(normalize(item.stem)) && reviewedPoolChoice(item));
  if (!match) return null;
  const exercise = readStoredReviewItem({
    mode:"choice", multi:false, prompt:match.stem, options:match.choices, correct:[match.choices[match.answer]], explanation:match.explanation,
  });
  return exercise?.mode === "choice" && exercise.correct.length === 1 ? { itemId: match.id, exercise } : null;
}
