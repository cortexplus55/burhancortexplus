import { NextResponse } from "next/server";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { withCreditCharge } from "@/lib/credits/service";
import { ScheduleUnreadableError, readScheduleImage } from "@/lib/schedule/schedule-reader";
import { pickSolveImage, loadSolveImage } from "@/lib/solve/solve-form-image";

/*
  Ders programı fotoğrafını okuma (11 Aralık 2026, L-5). Fotoğraf cihazda küçültülür (tek küçültücü), gövdede gelir;
  sunucuda HEIC çevrilir, boyut sınırı soru çözücüyle aynı. TEK model çağrısı; kredi `SCHEDULE_PHOTO_READ` (2 Kredi,
  `withCreditCharge`); okunamazsa ya da çağrı düşerse kredi iade. Okunan tablo KAYDEDİLMEZ: öğrenci onay ekranında
  düzenleyip kaydeder (`PUT /api/schedule`). Fotoğraf hiçbir yere yazılmaz.

  Cevap: { entries: ScheduleEntry[], charged } · 422 `schedule_unreadable` (kredi iade edildi).
*/
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "schedule-read", limit: 6, dailyLimit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, "invalid_input");
  if (form.get("documentId")) return errorResponse(400, "invalid_input");
  const picked = pickSolveImage(form);
  if (!picked.ok) return NextResponse.json({ error: picked.refusal.error, code: picked.refusal.code }, { status: picked.refusal.status });
  if (!picked.uploaded) return errorResponse(400, "invalid_input");
  const loaded = await loadSolveImage(service, userId, picked);
  if (!loaded.ok || !loaded.imageDataUrl) {
    const refusal = loaded.ok ? { status: 400, code: "image_unsupported", error: "Fotoğraf okunamadı." } : loaded.refusal;
    return NextResponse.json({ error: refusal.error, code: refusal.code }, { status: refusal.status });
  }
  const requestId = String(form.get("requestId") ?? "");
  const key = `schedule_photo:${userId}:${REQUEST_ID.test(requestId) ? requestId : crypto.randomUUID()}`;

  try {
    const outcome = await withCreditCharge({
      service,
      userId,
      actionCode: "SCHEDULE_PHOTO_READ",
      idempotencyKey: key,
      execute: ({ reservationId }) => readScheduleImage({ service, userId, imageDataUrl: loaded.imageDataUrl!, reservationId }),
    });
    if (!outcome.ok) {
      if (outcome.status === 402) {
        return creditRefusalResponse({ reason: "insufficient_credits", required: outcome.required, available: outcome.available, deficit: outcome.deficit });
      }
      return errorResponse(outcome.status, outcome.code);
    }
    return NextResponse.json({ entries: outcome.value, charged: outcome.charged }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ScheduleUnreadableError) {
      return NextResponse.json(
        { error: "Bu fotoğrafta ders programı okunamadı. Kredin iade edildi; daha net bir fotoğraf dene ya da elle gir.", code: "schedule_unreadable", refunded: true },
        { status: 422 },
      );
    }
    console.warn("schedule_read_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return NextResponse.json(
      { error: "Ders programı şu an okunamadı. Kredin iade edildi; birazdan yeniden dene.", code: "schedule_read_failed", refunded: true },
      { status: 503 },
    );
  }
}
