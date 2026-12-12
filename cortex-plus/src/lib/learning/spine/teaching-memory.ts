import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportPrepError } from "@/lib/observability/prep-error";
import {
  applyStationToMemory,
  emptyTeachingMemory,
  lastSentence,
  PREP_SPINE_SHADOW_FLAG,
  type LessonSpine,
  type PrepTeachingMemory,
} from "@/lib/learning/spine/spine";

/**
 * Öğretim Hafızası yazıcısı (Hazırlık Motoru Aşama 3, gölge mod). Bir istasyon (ders, test, kart, doğru/yanlış,
 * podcast, sözlü) bitince yanıttan sonra koşar: o ünitenin sahip olduğu terimlerden istasyonda geçenler, ünitenin çapa
 * örneği ve dersin son cümlesi. Omurga hazır değilse ya da tablo yoksa hiçbir şey yazmaz. Asla atmaz.
 */

export const STATION_KINDS: ReadonlySet<string> = new Set(["lesson", "quiz", "true_false", "flashcards", "podcast", "oral"]);

/** İçerikteki yazıları toplar (sınırlı): terim eşleşmesi için. Anahtar/cevap alanı ayırt edilmez; yalnız sayılır. */
export function stationText(payload: unknown, limit = 40_000): string {
  const out: string[] = [];
  let size = 0;
  const walk = (value: unknown, depth: number) => {
    if (size >= limit || depth > 8 || value == null) return;
    if (typeof value === "string") {
      out.push(value);
      size += value.length;
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    if (typeof value === "object") for (const item of Object.values(value as Record<string, unknown>)) walk(item, depth + 1);
  };
  walk(payload, 0);
  return out.join("\n").slice(0, limit);
}

function missing(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const message = String((error as { message?: unknown } | null)?.message ?? "");
  return code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(message);
}

export async function recordStationMemory(
  service: SupabaseClient,
  input: { prepId: string; userId: string; unitKey: string; kind: string; payload: unknown; at?: string },
): Promise<"written" | "skipped"> {
  try {
    if (!STATION_KINDS.has(input.kind)) return "skipped";
    const spineRead = await service.from("prep_lesson_spine").select("status, spine").eq("prep_id", input.prepId).maybeSingle();
    if (spineRead.error) {
      if (!missing(spineRead.error)) {
        reportPrepError(spineRead.error, { step: "teaching_memory", code: "spine_read_failed", prepId: input.prepId }, PREP_SPINE_SHADOW_FLAG);
      }
      return "skipped";
    }
    const row = spineRead.data as { status?: string; spine?: LessonSpine } | null;
    if (row?.status !== "ready" || !row.spine) return "skipped";
    if (!row.spine.units.some((unit) => unit.unitKey === input.unitKey)) return "skipped";
    const memoryRead = await service.from("prep_teaching_memory").select("memory").eq("prep_id", input.prepId).maybeSingle();
    if (memoryRead.error) return "skipped";
    const stored = (memoryRead.data as { memory?: PrepTeachingMemory } | null)?.memory;
    const base: PrepTeachingMemory =
      stored && Array.isArray(stored.taughtConcepts) ? { ...emptyTeachingMemory(input.prepId), ...stored } : emptyTeachingMemory(input.prepId);
    const text = stationText(input.payload);
    const next = applyStationToMemory(base, row.spine, {
      unitKey: input.unitKey,
      text,
      closingLine: input.kind === "lesson" ? lastSentence(text) : null,
      at: input.at ?? new Date().toISOString(),
    });
    const { error } = await service
      .from("prep_teaching_memory")
      .upsert({ prep_id: input.prepId, user_id: input.userId, memory: next, updated_at: new Date().toISOString() }, { onConflict: "prep_id" });
    if (error) {
      reportPrepError(error, { step: "teaching_memory", code: "memory_write_failed", prepId: input.prepId }, PREP_SPINE_SHADOW_FLAG);
      return "skipped";
    }
    return "written";
  } catch (error) {
    reportPrepError(error, { step: "teaching_memory", code: "memory_failed", prepId: input.prepId }, PREP_SPINE_SHADOW_FLAG);
    return "skipped";
  }
}
