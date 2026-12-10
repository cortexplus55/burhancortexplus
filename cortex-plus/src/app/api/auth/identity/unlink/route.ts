import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { revokeStoredAppleToken } from "@/lib/auth/apple-server";
import { changeLimitReached, recentLinkLock } from "@/lib/auth/account-security";
import { reauthMethodsFor } from "@/lib/auth/account-reauth";
import {
  announceIdentityChange,
  hasFreshAuth,
  loadRecentSecurityEvents,
  manualLinkingEnabled,
  recordSecurityEvent,
} from "@/lib/auth/account-security-server";
import { canRemoveIdentity } from "@/lib/auth/sign-in-methods";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Ayarlar → Giriş yöntemleri → "Kaldır" (G-3, 10 Aralık 2026; güvenlik kontrolleri G-4, 11 Aralık 2026).
 * Yalnız Google ve Apple; son giriş yöntemi kaldırılamaz (409 `last_method`). Sıra:
 * 1. Elle bağlama açık mı (`AUTH_MANUAL_LINKING`, değilse 409 `linking_off`).
 * 2. Son 24 saatte 3 değişiklik (429 `daily_limit`).
 * 3. Kilit: son 24 saatte BAŞKA bir yöntem bağlandıysa bu yöntem kaldırılamaz (409 `recent_link_lock`, `until`).
 *    Hesabı ele geçiren biri kendi yöntemini bağlayıp öğrencinin yöntemini silerek onu dışarıda bırakamaz.
 * 4. Son 10 dakikada kimlik doğrulaması (403 `reauth_required`).
 * Kaldırınca: kayıt, e-posta + bildirim ("Bu ben değilim" bağlantısıyla), Apple'da saklı belirtecin iptali.
 * Köken denetimi ara katmanda; kişi başına dakikada 10.
 */
const bodySchema = z.object({ provider: z.enum(["google", "apple"]) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await guestLimit(request, { scope: "identity-unlink", limit: 10, windowSeconds: 60, subject: user.id });
  if (limited) return NextResponse.json({ error: "too_many" }, { status: 429 });
  if (!manualLinkingEnabled()) return NextResponse.json({ error: "linking_off" }, { status: 409 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { provider } = parsed.data;

  const identities = user.identities ?? [];
  const identity = identities.find((item) => item.provider === provider);
  if (!identity) return NextResponse.json({ error: "not_linked" }, { status: 409 });
  if (!canRemoveIdentity(identities, provider)) {
    return NextResponse.json({ error: "last_method" }, { status: 409 });
  }

  const service = createServiceClient();
  const nowMs = Date.now();
  const events = await loadRecentSecurityEvents(service, user.id, nowMs);
  if (!events) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (changeLimitReached(events, nowMs)) return NextResponse.json({ error: "daily_limit" }, { status: 429 });
  const lock = recentLinkLock(events, provider, nowMs);
  if (lock) {
    return NextResponse.json({ error: "recent_link_lock", until: lock.until, provider: lock.provider }, { status: 409 });
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!hasFreshAuth({ accessToken: session?.access_token, cookies: await cookies(), userId: user.id, nowMs })) {
    return NextResponse.json({ error: "reauth_required", methods: reauthMethodsFor(user) }, { status: 403 });
  }

  const { error } = await supabase.auth.unlinkIdentity(identity);
  if (error) {
    console.warn("identity_unlink_failed", { provider, code: error.code ?? null });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
  if (provider === "apple") await revokeStoredAppleToken(service, user.id).catch(() => "none");
  const event = await recordSecurityEvent(service, {
    userId: user.id,
    kind: "identity_unlinked",
    provider,
    identityId: identity.identity_id ?? null,
  });
  if (event?.created) {
    await announceIdentityChange(service, {
      userId: user.id,
      email: user.email,
      provider,
      kind: "identity_unlinked",
      eventId: event.id,
    });
  }
  return NextResponse.json({ ok: true });
}
