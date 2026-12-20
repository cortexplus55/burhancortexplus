import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyTeachingMemory, type LessonSpine, type PrepTeachingMemory } from "@/lib/learning/spine/spine";
import { reportPrepError } from "@/lib/observability/prep-error";

/*
  Tahta çapaları (Hazırlık Motoru A8, 17 Aralık 2026; bayrak `prep_board_anchors`, öğrencinin hesabında).
  "Tahtada anlat" ekranı aynı dersin devamı gibi görünsün: hazırlıktan açılan tahtaya ünitenin çapa örneği, son tahtanın
  başlığı ve hazırlıkta anlatılmış terimler gider; tahta bitince başlığı öğretim hafızasına (`boardAnchors`) yazılır.
  Yeni tahta komut türü yok; şema ve doğrulayıcı aynen. Model çağrısı yok. Bayrak kapalıyken hiçbir istem değişmez.
*/

export const PREP_BOARD_ANCHORS_FLAG = "prep_board_anchors";
export const BOARD_ANCHORS_MAX = 20;
const MAX_TAUGHT = 15;
const FIELD_CHARS = 200;

export type BoardAnchorContext = {
  unitKey: string | null;
  anchorExample?: string;
  lastBoardTitle?: string;
  alreadyTaught: string[];
};

const fold = (value: string) => value.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
const clip = (value: string, max = FIELD_CHARS) => {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};
const stems = (value: string) =>
  new Set(
    fold(value)
      .split(/[^a-zçğıöşü0-9]+/u)
      .filter((word) => word.length >= 4)
      .map((word) => word.slice(0, 5)),
  );

/** Sorunun hangi üniteye ait olduğu: ünite adıyla en çok ortak kök (en az bir). Eşitlikte sıradaki ilk. Saf. */
export function pickBoardUnit(question: string, units: ReadonlyArray<{ id: string; label: string }>): string | null {
  const asked = stems(question);
  let best: { id: string; score: number } | null = null;
  for (const unit of units) {
    let score = 0;
    for (const stem of stems(unit.label)) if (asked.has(stem)) score += 1;
    if (score > 0 && (!best || score > best.score)) best = { id: unit.id, score };
  }
  return best?.id ?? null;
}

/** Pakette istemi değiştirecek bir şey var mı (yoksa istem bayrak kapalıyken olduğu gibi kalır). */
export function boardAnchorsHaveContent(context: BoardAnchorContext | null | undefined): context is BoardAnchorContext {
  return Boolean(context && (context.anchorExample || context.lastBoardTitle || context.alreadyTaught.length));
}

/** Paket (saf): ünitenin çapa örneği, son tahta başlığı (önce aynı ünite), anlatılmış terimler. Ünite yine taşınır. */
export function composeBoardAnchors(input: {
  unitKey: string | null;
  spine: LessonSpine | null;
  memory: PrepTeachingMemory | null;
}): BoardAnchorContext {
  const unit = input.unitKey ? input.spine?.units.find((item) => item.unitKey === input.unitKey) : undefined;
  const anchors = input.memory?.boardAnchors ?? [];
  const last = [...anchors].reverse().find((item) => item.unitKey === input.unitKey) ?? anchors[anchors.length - 1];
  const alreadyTaught = [...new Map((input.memory?.taughtConcepts ?? []).map((item) => [fold(item.term), item.term])).values()].slice(-MAX_TAUGHT);
  const context: BoardAnchorContext = {
    unitKey: input.unitKey,
    ...(unit?.anchorExample ? { anchorExample: clip(`${unit.anchorExample.title}: ${unit.anchorExample.setup}`) } : {}),
    ...(last?.label ? { lastBoardTitle: clip(last.label, 120) } : {}),
    alreadyTaught,
  };
  return context;
}

/** İsteme giden blok (saf). */
export function boardAnchorsBlock(context: BoardAnchorContext): string {
  const lines = ["SÜREKLİLİK (bu tahta aynı hazırlığın devamı):"];
  if (context.lastBoardTitle) lines.push(`- Son tahta: ${context.lastBoardTitle}`);
  if (context.anchorExample) lines.push(`- Ünitenin çapa örneği: ${context.anchorExample}`);
  if (context.alreadyTaught.length) lines.push(`- Anlatıldı: ${context.alreadyTaught.join(", ")}`);
  lines.push(
    "Anlatılmış terimleri baştan tanımlama; gerekirse tek cümleyle hatırlat. Çapa örnek soruya uyuyorsa onu kullan, uymuyorsa zorlama. Son tahtaya en çok bir cümleyle bağlanabilirsin.",
  );
  return lines.join("\n");
}

function missingRelation(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const message = String((error as { message?: unknown } | null)?.message ?? "");
  return code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(message);
}

/** Paketi kayıtlardan kurar. Hiç atmaz; bir okuma düşerse o parça boş kalır. */
export async function loadBoardAnchors(
  service: SupabaseClient,
  input: { prepId: string; question: string },
): Promise<BoardAnchorContext | null> {
  try {
    const [spineRead, memoryRead, topicsRead] = await Promise.all([
      service.from("prep_lesson_spine").select("status, spine").eq("prep_id", input.prepId).maybeSingle(),
      service.from("prep_teaching_memory").select("memory").eq("prep_id", input.prepId).maybeSingle(),
      service.from("exam_prep_topics").select("id, label").eq("exam_prep_id", input.prepId),
    ]);
    const spineRow = spineRead.error ? null : (spineRead.data as { status?: string; spine?: LessonSpine } | null);
    const spine = spineRow?.status === "ready" && spineRow.spine && Array.isArray(spineRow.spine.units) ? spineRow.spine : null;
    const stored = memoryRead.error ? null : (memoryRead.data as { memory?: PrepTeachingMemory } | null)?.memory;
    const memory = stored && Array.isArray(stored.taughtConcepts) ? { ...emptyTeachingMemory(input.prepId), ...stored } : null;
    const units = ((topicsRead.error ? [] : topicsRead.data) as Array<{ id: string; label: string | null }> | null ?? []).map((row) => ({
      id: row.id,
      label: row.label ?? "",
    }));
    for (const error of [spineRead.error, memoryRead.error, topicsRead.error]) {
      if (error && !missingRelation(error)) reportPrepError(error, { step: "board_anchors", code: "read_failed", prepId: input.prepId }, PREP_BOARD_ANCHORS_FLAG);
    }
    return composeBoardAnchors({ unitKey: pickBoardUnit(input.question, units), spine, memory });
  } catch (error) {
    reportPrepError(error, { step: "board_anchors", code: "load_failed", prepId: input.prepId }, PREP_BOARD_ANCHORS_FLAG);
    return null;
  }
}

/** Hafızaya tahtanın başlığı (saf): aynı başlık art arda iki kez yazılmaz, en çok BOARD_ANCHORS_MAX. */
export function appendBoardAnchor(memory: PrepTeachingMemory, anchor: { unitKey: string; label: string }): PrepTeachingMemory {
  const label = clip(anchor.label, 120);
  const list = memory.boardAnchors ?? [];
  const previous = list[list.length - 1];
  if (!label || (previous && previous.label === label && previous.unitKey === anchor.unitKey)) return memory;
  return { ...memory, boardAnchors: [...list, { unitKey: anchor.unitKey, label }].slice(-BOARD_ANCHORS_MAX) };
}

/** Tahta bitince ilk başlığı öğretim hafızasına yazar. Hiç atmaz. */
export async function recordBoardAnchor(
  service: SupabaseClient,
  input: { prepId: string; userId: string; unitKey: string | null; title: string },
): Promise<"written" | "skipped"> {
  try {
    const read = await service.from("prep_teaching_memory").select("memory").eq("prep_id", input.prepId).maybeSingle();
    if (read.error) {
      if (!missingRelation(read.error)) reportPrepError(read.error, { step: "board_anchors", code: "memory_read_failed", prepId: input.prepId }, PREP_BOARD_ANCHORS_FLAG);
      return "skipped";
    }
    const stored = (read.data as { memory?: PrepTeachingMemory } | null)?.memory;
    const base = stored && Array.isArray(stored.taughtConcepts) ? { ...emptyTeachingMemory(input.prepId), ...stored } : emptyTeachingMemory(input.prepId);
    const next = appendBoardAnchor(base, { unitKey: input.unitKey ?? "", label: input.title });
    if (next === base) return "skipped";
    const { error } = await service
      .from("prep_teaching_memory")
      .upsert({ prep_id: input.prepId, user_id: input.userId, memory: next, updated_at: new Date().toISOString() }, { onConflict: "prep_id" });
    if (error) {
      reportPrepError(error, { step: "board_anchors", code: "memory_write_failed", prepId: input.prepId }, PREP_BOARD_ANCHORS_FLAG);
      return "skipped";
    }
    return "written";
  } catch (error) {
    reportPrepError(error, { step: "board_anchors", code: "record_failed", prepId: input.prepId }, PREP_BOARD_ANCHORS_FLAG);
    return "skipped";
  }
}
