import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/guards";
import { INCOMPLETE_EXAM } from "./single-key";
import { MAX_SKETCHES, validSketch } from "./sketch";
import { withExamDraftMeta } from "./exam-draft";

export const runnerSchema = z.object({ examId: z.string().uuid(), runnerId: z.string().uuid() });

// #945 ne oturum kimliği ne de yazım sırası taşır. Bu isteğe yeni bir
// oturum uydurma. Eski ekran yalnız HTTP durumuna bakarak taslağı temizliyor.
export function invalidExamRequest(body: unknown) {
  if (body && typeof body === "object" && "examId" in body &&
      !("runnerId" in body || "lease" in body || "sequence" in body) &&
      runnerSchema.shape.examId.safeParse(body.examId).success) {
    return NextResponse.json({
      ok: false, code: "exam_update_required",
      error: "Bu ekran eski. İstek kaydedilmedi. Son yanıtlarını not al, sayfayı aynı tarayıcıda yenile ve yanıtlarını kontrol et.",
    }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }
  return errorResponse(400, "invalid_input");
}
export const leaseSchema = runnerSchema.extend({
  lease: z.string().uuid(), sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export const examWriteSchema = leaseSchema.extend({
  answers: z.record(z.string().uuid(), z.union([z.string(), z.array(z.string())])),
  flaggedIds: z.array(z.string().uuid()).optional(),
  choiceHistory: z.record(z.string().uuid(), z.array(z.number().int().min(0).max(99)).min(2).max(20))
    .refine(rows => Object.keys(rows).length <= 500).optional(),
  uncertainIds: z.array(z.string().uuid()).optional(),
  drawings: z.record(z.string().uuid(), z.string().refine(validSketch))
    .refine(map => Object.values(map).reduce((n, value) => n + value.length, 0) <= MAX_SKETCHES).optional(),
  cursorIndex: z.number().int().min(0).optional(),
});

export function examWrite(data: z.infer<typeof examWriteSchema>, savedAt: string) {
  const { drawings, choiceHistory, ...request } = data;
  return { ...request, answers: withExamDraftMeta(data.answers, {
    cursor: data.cursorIndex, savedAt, drawings, choiceHistory,
    uncertainIds: data.uncertainIds?.filter(id => data.flaggedIds?.includes(id)),
  }) };
}

/** İşlem adı yalnız sunucudan gelir. Tarama, kilit bırakma ve notlandırma ayrı yetki sınırlarıdır. */
export async function transitionExam(
  service: SupabaseClient, userId: string, action: "start" | "save" | "claim" | "release" | "paper" | "paper_check",
  input: Record<string, unknown> & { examId: string },
) {
  const { examId, ...data } = input;
  const result = await service.rpc("exam_session_transition", {
    p_user: userId, p_exam: examId, p_action: action, p_data: data,
  });
  if (action === "start" && result.error?.code === "P0420") return { code: "incomplete" };
  const record = result.data;
  if (result.error || !record?.code) return { code: "unavailable" };
  return record;
}

export function examTransitionFailure(record: { code: string; challenge?: string; deadlineAt?: string }) {
  if (record.code === "missing") return errorResponse(404, "not_found");
  if (record.code === "unavailable") return errorResponse(503, "exam_load_failed");
  const messages: Record<string, string> = {
    incomplete: INCOMPLETE_EXAM,
    conflict: "Bu deneme başka bir cihazda açık.",
    completed: "Bu deneme zaten değerlendirildi.",
    expired: "Denemenin süresi doldu.",
    locked: "Yanıtların değerlendirmeye alındı. Kısa süre sonra tekrar dene.",
    stale: "Bu kayıttan daha güncel bir yanıt var.",
  };
  return NextResponse.json({
    code: record.code, error: messages[record.code] ?? "Denemeyi yeniden aç.",
    challenge: record.challenge, deadlineAt: record.deadlineAt,
  }, { status: 409 });
}
