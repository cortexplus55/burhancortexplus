import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { MULTI_SOLVE_MAX } from "@/lib/solve/multi-question";
import { SOLVE_BATCH_ID_RE, chargeQuestionBatch, cleanQuestionNumbers } from "@/lib/solve/solve-batch";

/*
  Çok sorulu sayfanın onayı (3 Aralık 2026, Merkezi Kredi): öğrenci "Hepsini çöz (4 Kredi)" dedi. Tek istekte bütün
  soruların kredisi düşer (soru başına 2 Kredi, her soru kendi anahtarıyla; ya hepsi ya hiçbiri). Kredi yetmezse
  `INSUFFICIENT_CREDITS` (402; gereken, mevcut, eksik), hiçbir şey düşmez. Sorular sonra `/api/ai/solve`'a aynı toplu kimlik
  ve numarayla gelir; çözücü yeniden kesmez, çözülemeyen sorunun kredisi iade edilir. Dakikada 10.
*/
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  batchId: z.string().regex(SOLVE_BATCH_ID_RE),
  questions: z.array(z.union([z.string(), z.number()])).min(1).max(MULTI_SOLVE_MAX),
  /** Fotoğraftaki sorular mı (okunamayan fotoğraf kapısı yalnız fotoğrafta). */
  photo: z.boolean().default(false),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "solve-confirm", limit: 10 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const questions = cleanQuestionNumbers(parsed.data.questions);
  if (!questions.length) return errorResponse(400, "invalid_input");

  const result = await chargeQuestionBatch(service, userId, { batchId: parsed.data.batchId, questions, photo: parsed.data.photo });
  if (!result.ok) {
    const { ok: _ok, status, message, ...rest } = result;
    return NextResponse.json({ ...rest, error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
