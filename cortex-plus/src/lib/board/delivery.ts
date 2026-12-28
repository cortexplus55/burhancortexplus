import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { v5 as uuidFor } from "uuid";
import { BOARD_ACTION_CODE } from "@/lib/board/copy";
import type { BoardModel } from "@/lib/board/model";
import { saveBoardLesson, type BoardLessonRow } from "@/lib/board/store";
import { creditRefundState } from "@/lib/credits/refund-state";

export type BoardContent = { mode: "board"; model: BoardModel } | { mode: "notebook"; title: string; text: string };
type ReadResult =
  | { state: "ready"; boardId: string; result: BoardContent; character: string | null }
  | { state: "refunded" | "pending" | "new" | "conflict" };

/** Ayrılan tutar kesinleşmeden önce yalnız o denemeye ait tahta kaydedilir.
 * İstek kimliği farklı bir soru, çözüm veya hazırlığa taşınamaz. */
export function boardDelivery(service: SupabaseClient, input: {
  userId: string; key: string; question: string; prepId?: string; solution?: string;
}) {
  const { userId, key, question } = input;
  const prepId = input.prepId ?? null;
  const boardIdFor = (reservation: string) => uuidFor(JSON.stringify(
    [userId, BOARD_ACTION_CODE, prepId, question, input.solution?.trim() || null],
  ), reservation);
  let attempted: string | undefined;
  async function save(result: BoardContent, reservation: string, character: string) {
    attempted = reservation;
    const row: BoardLessonRow = {
      id: boardIdFor(reservation), userId, prepId, question, teacherCharacter: character,
      mode: result.mode,
      title: result.mode === "board" ? result.model.title : result.title,
      model: result.mode === "board" ? result.model : { title: result.title, text: result.text },
    };
    if (!await saveBoardLesson(service, row)) throw new Error("board_not_saved");
  }
  async function read(): Promise<ReadResult> {
    try {
      const held = await service.from("credit_reservations").select("id,status,action_code")
        .eq("user_id", userId).eq("idempotency_key", key).maybeSingle();
      if (held.error) return { state: "pending" };
      if (!held.data) return { state: attempted ? "pending" : "new" };
      const { id, status, action_code: action } = held.data;
      if (action !== BOARD_ACTION_CODE || (attempted && attempted !== id)) return { state: "conflict" };
      if (status === "refunded") {
        const verified = await creditRefundState(service, userId, id);
        return { state: verified === "refunded" ? "refunded" : "pending" };
      }
      if (status !== "committed") return { state: "pending" };
      const boardId = boardIdFor(id);
      const { error, data } = await service.from("board_lessons")
        .select("mode,model,question,exam_prep_id,teacher_character")
        .eq("user_id", userId).eq("id", boardId).maybeSingle();
      if (error) return { state: "pending" };
      if (!data || data.question !== question || data.exam_prep_id !== prepId) return { state: "conflict" };
      const character = data.teacher_character;
      const model = data.model;
      if (data.mode === "notebook" && typeof model?.text === "string" && typeof model.title === "string") {
        return { state: "ready", boardId, character, result: { mode: "notebook", title: model.title, text: model.text } };
      }
      if (data.mode === "board" && model?.version === 1 && Array.isArray(model.speech)
        && Array.isArray(model.elements) && Array.isArray(model.beats) && Array.isArray(model.asks)) {
        return { state: "ready", boardId, character, result: { mode: "board", model } };
      }
    } catch {
      // Belirsiz kayıt yenisiyle değiştirilmez.
    }
    return { state: "pending" };
  }
  return { read, save };
}
