import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { changeLimitReached } from "@/lib/auth/account-security";
import { reauthMethodsFor } from "@/lib/auth/account-reauth";
import {
  createLinkPermit,
  hasFreshAuth,
  loadRecentSecurityEvents,
  manualLinkingEnabled,
} from "@/lib/auth/account-security-server";
import { loadAuthProviders } from "@/lib/auth/provider-settings";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Ayarlar → Giriş yöntemleri → "Bağla" (11 Aralık 2026, G-4). Bağlama sayfası açılmadan önce sunucu sorar:
 * elle bağlama açık mı, sağlayıcı açık mı, zaten bağlı mı, bugünkü 3 değişiklik doldu mu, öğrenci son 10 dakikada
 * kimliğini doğruladı mı (değilse 403 `reauth_required` ve kullanılabilir doğrulama yolları). Hepsi tamamsa
 * veritabanına 10 dakikalık bağlama izni yazılır; izin olmadan farklı e-postalı kimlik hesaba eklenemez
 * (`guard_identity_link` tetikleyicisi). Köken denetimi ara katmanda; kişi başına dakikada 10.
 */
const bodySchema = z.object({ provider: z.enum(["google", "apple"]) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await guestLimit(request, { scope: "identity-link-start", limit: 10, windowSeconds: 60, subject: user.id });
  if (limited) return NextResponse.json({ error: "too_many" }, { status: 429 });
  if (!manualLinkingEnabled()) return NextResponse.json({ error: "linking_off" }, { status: 409 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { provider } = parsed.data;

  const providers = await loadAuthProviders();
  if (providers && !providers[provider]) return NextResponse.json({ error: "provider_off" }, { status: 409 });
  if ((user.identities ?? []).some((identity) => identity.provider === provider)) {
    return NextResponse.json({ error: "already_linked" }, { status: 409 });
  }

  const service = createServiceClient();
  const events = await loadRecentSecurityEvents(service, user.id);
  if (!events) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (changeLimitReached(events, Date.now())) return NextResponse.json({ error: "daily_limit" }, { status: 429 });

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!hasFreshAuth({ accessToken: session?.access_token, cookies: await cookies(), userId: user.id })) {
    return NextResponse.json({ error: "reauth_required", methods: reauthMethodsFor(user) }, { status: 403 });
  }

  if (!(await createLinkPermit(service, user.id, provider))) {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
