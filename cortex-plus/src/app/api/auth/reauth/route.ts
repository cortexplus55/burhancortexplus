import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { normalizeReauthCode } from "@/lib/auth/account-security";
import {
  checkReauthCode,
  reauthCookie,
  reauthMethodsFor,
  sendReauthCode,
  verifyAccountPassword,
} from "@/lib/auth/account-reauth";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Yeniden kimlik doğrulama (11 Aralık 2026, G-4). Giriş yöntemlerini değiştirmeden önce:
 * - `{ method: "password", password }`: hesabın şifresi (yalnız şifreyle açılmış hesap).
 * - `{ method: "send_code" }`: e-postaya 6 haneli kod (30 sn arayla, 15 dakikada en çok 3).
 * - `{ method: "code", code }`: kodu denetler (kod başına 5 deneme).
 * Başarıda aynı oturuma bağlı `cp_reauth` çerezi (10 dakika). Hata kodları öğrenci cümlesine çevrilir
 * (`account-security-copy.ts`). Köken denetimi ara katmanda; kişi başına 10 dakikada 20 istek.
 */
const bodySchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("password"), password: z.string().min(1).max(200) }),
  z.object({ method: z.literal("send_code") }),
  z.object({ method: z.literal("code"), code: z.string().max(20) }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await guestLimit(request, {
    scope: "account-reauth",
    limit: 20,
    windowSeconds: 600,
    subject: user.id,
    signal: "token_bruteforce",
    severity: "medium",
  });
  if (limited) return NextResponse.json({ error: "too_many" }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const methods = reauthMethodsFor(user);
  // Oturum kimliği imzası doğrulanmış iddialardan (çerez buna bağlanır).
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims ?? null;

  const grant = async () => {
    const cookie = reauthCookie(user.id, claims);
    if (!cookie) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    (await cookies()).set(cookie.name, cookie.value, cookie.options);
    return NextResponse.json({ ok: true });
  };

  const body = parsed.data;
  if (body.method === "password") {
    if (!methods.password || !user.email) return NextResponse.json({ error: "unavailable" }, { status: 409 });
    const result = await verifyAccountPassword(user.email, user.id, body.password);
    if (result === "ok") return grant();
    if (result === "wrong") return NextResponse.json({ error: "wrong_password" }, { status: 400 });
    if (result === "too_many") return NextResponse.json({ error: "too_many" }, { status: 429 });
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const service = createServiceClient();
  if (body.method === "send_code") {
    if (!methods.code || !user.email) return NextResponse.json({ error: "unavailable" }, { status: 409 });
    const { data: profile } = await service.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    const full = typeof profile?.full_name === "string" ? profile.full_name.trim() : "";
    const sent = await sendReauthCode(service, { id: user.id, email: user.email, firstName: full ? full.split(/\s+/)[0] : null });
    if (sent.ok) return NextResponse.json({ ok: true, resendIn: sent.resendIn, emailHint: methods.emailHint });
    const status = sent.error === "code_limit" ? 429 : sent.error === "send_failed" ? 502 : 503;
    return NextResponse.json({ error: sent.error, retryIn: sent.retryIn ?? null }, { status });
  }

  const code = normalizeReauthCode(body.code);
  if (!code) return NextResponse.json({ error: "wrong_code", remaining: null }, { status: 400 });
  const result = await checkReauthCode(service, user.id, code);
  if (result.ok) return grant();
  const status = result.error === "unavailable" ? 503 : 400;
  return NextResponse.json({ error: result.error, remaining: result.remaining ?? null }, { status });
}
