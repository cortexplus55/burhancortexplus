import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { recordLibraryRating } from "@/lib/learning/library-card-reviews";

const rating = z.object({
  setId: z.string().uuid(), cardId: z.string().uuid(), knew: z.boolean(), examId: z.string().uuid().nullable(),
}).strict();

// A grade for an existing card is free. No generation, wallet or model call.
export async function POST(request: Request) {
  const auth = await withUser(request,{scope:"library-card-review",limit:120,dailyLimit:1200});
  if (!auth.ok) return auth.response;
  const parsed = rating.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return errorResponse(400,"invalid_input");
  const day = request.headers.get("X-Card-Review-Day");
  // The previous client can send identical bodies for an old retry and a
  // deliberate new grade. Never choose a day or acknowledge a write for it.
  if (day === null) return errorResponse(428, "review_day_required", {
    message:"Yanıtın kaydedilmedi. Kartların korunuyor. Sayfayı yenile ve tekrar tarihini kontrol et.",
  });
  if (!z.string().date().safeParse(day).success) return errorResponse(400,"invalid_input");
  const result = await recordLibraryRating(auth.ctx.service, auth.ctx.userId, parsed.data, new Date(), day);
  if (!result.ok && result.status === 409) return errorResponse(409, "review_day_changed");
  if (!result.ok) return errorResponse(result.status,result.status === 404 ? "not_found" : "save_failed");
  return NextResponse.json({dueOn:result.dueOn},{headers:{"Cache-Control":"private, no-store"}});
}
