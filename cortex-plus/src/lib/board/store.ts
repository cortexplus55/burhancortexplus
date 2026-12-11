import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BoardModel } from "@/lib/board/model";

/**
 * Tahta dersinin kaydı ve "Tahta notu" (11 Aralık 2026; göç `20261211170000_tahta_dersleri.sql`). Bütün okuma ve
 * yazmalar sunucu anahtarıyla, her sorgu öğrencinin kimliğiyle süzülür. Tablo yoksa (göçten önce) kayıt atlanır:
 * tahta yine oynar, yalnız not kaydı "şu an kaydedilemedi" der.
 */

export const BOARD_TABLE = "board_lessons";

function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find the table/i.test(error.message ?? "");
}

export type BoardLessonRow = {
  id: string;
  userId: string;
  prepId: string | null;
  question: string;
  title: string;
  mode: "board" | "notebook";
  model: BoardModel | { title: string; text: string };
  teacherCharacter: string | null;
};

export async function saveBoardLesson(service: SupabaseClient, row: BoardLessonRow): Promise<boolean> {
  try {
    const { error } = await service.from(BOARD_TABLE).insert({
      id: row.id,
      user_id: row.userId,
      exam_prep_id: row.prepId,
      question: row.question.slice(0, 400),
      title: row.title.slice(0, 120) || "Tahta",
      mode: row.mode,
      model: row.model,
      teacher_character: row.teacherCharacter,
    });
    if (error && !missingTable(error)) console.warn("board_lesson_save_failed", { code: error.code });
    return !error;
  } catch {
    return false;
  }
}

/** Tahta notu: tahtanın son hâli kayıtta; maddeler (özet) ayrıca saklanır. `cram`: Sınav Sabahı Kağıdı'na eklendi. */
export async function saveBoardNote(
  service: SupabaseClient,
  input: { userId: string; boardId: string; prepId: string; cram?: boolean },
): Promise<"saved" | "missing" | "unavailable"> {
  try {
    const { data, error } = await service
      .from(BOARD_TABLE)
      .select("id, model, exam_prep_id, note_saved_at")
      .eq("id", input.boardId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (error) return missingTable(error) ? "unavailable" : "unavailable";
    if (!data || data.exam_prep_id !== input.prepId) return "missing";
    const model = data.model as Partial<BoardModel> | null;
    const lines = Array.isArray(model?.summary) ? model.summary.filter((line): line is string => typeof line === "string").slice(0, 4) : [];
    const patch: Record<string, unknown> = { note_lines: lines };
    if (!data.note_saved_at) patch.note_saved_at = new Date().toISOString();
    if (input.cram) patch.in_cram = true;
    const { error: updateError } = await service.from(BOARD_TABLE).update(patch).eq("id", input.boardId).eq("user_id", input.userId);
    return updateError ? "unavailable" : "saved";
  } catch {
    return "unavailable";
  }
}

export type BoardCramNote = { title: string; lines: string[] };

/** Sınav Sabahı Kağıdı'nın okuduğu tahta notları (yalnız öğrencinin eklediği). Okunamazsa boş. */
export async function loadBoardCramNotes(service: SupabaseClient, input: { userId: string; prepId: string }): Promise<BoardCramNote[]> {
  try {
    const { data, error } = await service
      .from(BOARD_TABLE)
      .select("title, note_lines")
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("in_cram", true)
      .not("note_saved_at", "is", null)
      .order("created_at", { ascending: true })
      .limit(8);
    if (error || !Array.isArray(data)) return [];
    return data.flatMap((row) => {
      const lines = Array.isArray(row.note_lines) ? (row.note_lines as unknown[]).filter((line): line is string => typeof line === "string" && line.trim().length > 0) : [];
      return lines.length ? [{ title: String(row.title ?? "Tahta notu"), lines }] : [];
    });
  } catch {
    return [];
  }
}
