import { z } from "zod";
import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";

// Sekme kapanmış olabilir. Yalnız bu isteğin kalıcı kart setini doğrula.
// "resume" son etkin seti getirebilir. Burada başka bir sete düşmek, üretmek
// veya kaydı bulunmayan bir isteğe başarısız/iade edilmiş demek güvenli olmaz.
const cardStatusQuery = z.object({
  prepId: z.string().uuid(),
  nodeId: z.string().uuid(),
  clientRequestId: z.string().uuid(),
});

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-card-status", limit: 48 });
  if (!guard.ok) return guard.response;
  const query = cardStatusQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return errorResponse(400, "invalid_input");
  const { prepId, nodeId, clientRequestId } = query.data;
  const { data, error } = await guard.ctx.service.from("exam_prep_node_attempts")
    .select("id, status, generation_id, payload")
    .eq("user_id", guard.ctx.userId)
    .eq("exam_prep_id", prepId)
    .eq("node_id", nodeId)
    .eq("client_request_id", clientRequestId)
    .maybeSingle();
  if (error) return errorResponse(503, "status_unavailable");
  const payload = data?.payload;
  const ready = data?.generation_id && (data.status === "active" || data.status === "completed")
    && payload?.type === "cards" && Array.isArray(payload.cards) && payload.cards.length > 0;
  return NextResponse.json(ready
    ? { state: "done", attemptId: data.id }
    : { state: data?.status === "failed" ? "failed" : data?.status === "creating" ? "running" : "unknown" },
  { headers: { "Cache-Control": "private, no-store" } });
}
