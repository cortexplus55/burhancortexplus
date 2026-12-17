import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { DEVICE_COOKIE, deviceCookieOptions, nativeDeviceValue } from "@/lib/abuse/device-id";

export const dynamic = "force-dynamic";

/**
 * Uygulamanın cihaz kimliği (K0, 17 Aralık 2026): yerel eklentinin kimliği gelir, özeti `cp_did` çerezine yazılır.
 * Ham kimlik saklanmaz ve yanıtta dönmez. Oturum istemez (kayıttan önce de çalışmalı); dakikada 20.
 */
export async function POST(request: Request) {
  const limited = await guestLimit(request, { scope: "app-device", limit: 20, windowSeconds: 60 });
  if (limited) return limited;
  const parsed = z.object({ id: z.string().max(120) }).safeParse(await request.json().catch(() => null));
  const value = parsed.success ? nativeDeviceValue(parsed.data.id) : null;
  if (!value) return NextResponse.json({ ok: false }, { status: 400 });
  (await cookies()).set(DEVICE_COOKIE, value, deviceCookieOptions);
  return NextResponse.json({ ok: true });
}
