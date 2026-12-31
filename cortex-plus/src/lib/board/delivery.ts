import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { v5 as uuidFor } from "uuid";
import { boardRequestTag } from "@/lib/board/pending-board";
import { BOARD_ACTION_CODE } from "@/lib/board/copy";
import type { BoardModel } from "@/lib/board/model";
import { saveBoardLesson, type BoardLessonRow } from "@/lib/board/store";
import { creditRefundState } from "@/lib/credits/refund-state";

export type BoardContent = { mode: "board"; model: BoardModel } | { mode: "notebook"; title: string; text: string };
type ReadResult =
  | { state: "ready"; reservationId: string; question: string; boardId: string; result: BoardContent; character: string | null }
  | { state: "refunded" | "pending" | "new" | "conflict" };

/** Ayrılan tutar kesinleşmeden önce yalnız o denemeye ait tahta kaydedilir.
 * İstek kimliği farklı bir soru, çözüm veya hazırlığa taşınamaz. */
export function boardDelivery(service: SupabaseClient, input: {
  userId: string; key: string; prepId?: string; requestId: string;
} & ({ question: string; solution?: string } | { tag: string })) {
  const { userId, key } = input;
  const question = "question" in input ? input.question : undefined;
  const tag = "tag" in input ? input.tag : boardRequestTag(input.requestId, input.question, input.solution);
  const prepId = input.prepId ?? null;
  const boardIdFor = (reservation: string) => uuidFor(JSON.stringify(
    [userId, BOARD_ACTION_CODE, prepId, tag],
  ), reservation);
  let attempted: string | undefined;
  async function save(result: BoardContent, reservation: string, character: string) {
    if (!question) throw new Error("read_only_board");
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
      // Yeni kimlik, kapanıştan sonra metin veya çözüm olmadan bulunabilir.
      // Önceki sürümde kaydedilmiş bir teslim de tam istekle açılabilmeli.
      const find = (boardId: string) => service.from("board_lessons")
        .select("mode,model,question,exam_prep_id,teacher_character")
        .eq("user_id", userId).eq("id", boardId).maybeSingle();
      let boardId = boardIdFor(id);
      let row = await find(boardId);
      if (!row.error && !row.data && "question" in input) {
        boardId = uuidFor(JSON.stringify([userId, BOARD_ACTION_CODE, prepId, input.question, input.solution?.trim() || null]), id);
        row = await find(boardId);
      }
      if (row.error) return { state: "pending" };
      const data = row.data;
      if (!data || typeof data.question !== "string" || (question !== undefined && data.question !== question)
        || data.exam_prep_id !== prepId) return { state: "conflict" };
      const character = data.teacher_character;
      const model = data.model;
      if (data.mode === "notebook" && typeof model?.text === "string" && typeof model.title === "string") {
        return { state: "ready", reservationId: id, question: data.question, boardId, character, result: { mode: "notebook", title: model.title, text: model.text } };
      }
      if (data.mode === "board" && model?.version === 1 && Array.isArray(model.speech)
        && Array.isArray(model.elements) && Array.isArray(model.beats) && Array.isArray(model.asks)) {
        return { state: "ready", reservationId: id, question: data.question, boardId, character, result: { mode: "board", model } };
      }
    } catch {
      // Belirsiz kayıt yenisiyle değiştirilmez.
    }
    return { state: "pending" };
  }
  return { read, save };
}
