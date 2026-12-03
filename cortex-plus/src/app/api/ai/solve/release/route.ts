import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { MULTI_SOLVE_MAX } from "@/lib/solve/multi-question";
import { SOLVE_BATCH_ID_RE, cleanQuestionNumbers, releaseUnstartedQuestions } from "@/lib/solve/solve-batch";

/*
  Yarıda bırakılan toplu çözüm (3 Aralık 2026, Merkezi Kredi): öğrenci "Hepsini çöz"den sonra durdurdu. Onayda kredisi
  düşen ama çözümü hiç başlamamış soruların kredisi iade edilir (aynı havuzlara, bir kez). Çözümü başlamış soru iade
  edilmez; çözüm gelmezse çözücü zaten iade eder. Dakikada 10.
*/
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  batchId: z.string().regex(SOLVE_BATCH_ID_RE),
  questions: z.array(z.union([z.string(), z.number()])).min(1).max(MULTI_SOLVE_MAX),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "solve-release", limit: 10 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const questions = cleanQuestionNumbers(parsed.data.questions);
  if (!questions.length) return errorResponse(400, "invalid_input");
  const released = await releaseUnstartedQuestions(service, userId, { batchId: parsed.data.batchId, questions });
  return NextResponse.json({ ok: true, released }, { headers: { "Cache-Control": "no-store" } });
}
