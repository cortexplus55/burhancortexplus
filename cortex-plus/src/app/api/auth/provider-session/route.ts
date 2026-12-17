import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { afterProviderSignIn, providerSignInDeps } from "@/lib/auth/after-provider-sign-in";
import { appleName, hasAccountName } from "@/lib/auth/apple-name";
import { captureAppleTokenFromCode } from "@/lib/auth/apple-server";
import { runAfterResponse } from "@/lib/auth/after-response";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { sessionIdOf } from "@/lib/auth/account-security";
import { recordLinkedIdentity, retireOldSession } from "@/lib/auth/account-security-server";
import { linkResultPath } from "@/lib/auth/link-failure";
import { allowedOrigins } from "@/lib/security/csrf";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { clientKey } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Kimlik belirteciyle açılan oturumdan sonrası (10 Aralık 2026, G-2: iPhone'da yerel Apple girişi). Oturum tarayıcıda
 * `signInWithIdToken` ile açılır; bu uç `/auth/callback`'in kod değiş tokuşundan sonra yaptığını yapar: doğrulanmamış
 * hesabı sahiplenme, hoş geldin kredisi, onay ekranı, `next` (`after-provider-sign-in.ts`). Cevap `{ redirect }`.
 *
 * - Yalnız kendi sayfamızdan: `Origin` izinli kökenlerden biri olmalı (yoksa 403); IP başına dakikada 10.
 * - Apple'ın verdiği ad yalnız hesapta ad yoksa yazılır (Apple adı yalnız ilk yetkilendirmede verir).
 * - `authorizationCode` (G-3): yanıttan sonra Apple'ın belirteç ucunda yenileme belirtecine çevrilir ve şifreli
 *   saklanır (`apple-server.ts`); hesap silinirken Apple'da iptal edilir. Kod ve belirteç günlüğe yazılmaz; sırlar
 *   yoksa bu adım atlanır, giriş etkilenmez.
 * - G-4 (11 Aralık 2026): `link: true` Ayarlar'dan bağlamadır; kimlik bu girişte hesaba yeni eklendiyse kayıt hemen,
 *   e-posta + bildirim yanıttan sonra yazılır, bağlamadan önceki oturum (`previousSession`) kapanır ve cevap Ayarlar'a
 *   döner (`?baglama=tamam`). Bir oturum yalnız aynı hesabın oturumunu kapatabilir (`retire_auth_session`).
 */

const bodySchema = z.object({
  provider: z.enum(["apple", "google"]).default("apple"),
  next: z.string().max(500).optional(),
  authorizationCode: z.string().max(4000).optional(),
  givenName: z.string().max(200).optional(),
  familyName: z.string().max(200).optional(),
  link: z.boolean().optional(),
  previousSession: z.string().uuid().optional(),
});

const PROVIDER_SESSION_LIMIT = 10;

export async function POST(request: Request) {
  const origin = request.headers.get("origin")?.trim() ?? "";
  const allowed = allowedOrigins({
    requestOrigin: new URL(request.url).origin,
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? null,
  });
  if (!origin || !allowed.has(origin)) {
    return NextResponse.json({ error: "cross_origin_blocked" }, { status: 403 });
  }
  const limited = await guestLimit(request, { scope: "provider-session", limit: PROVIDER_SESSION_LIMIT, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const body = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const fromProvider = (user.identities ?? []).some((identity) => identity.provider === body.provider);
  if (!fromProvider) return NextResponse.json({ error: "not_provider_session" }, { status: 403 });

  let current = user;
  const name = body.provider === "apple" ? appleName(body.givenName, body.familyName) : null;
  if (name && !hasAccountName(user.user_metadata)) {
    const { data, error } = await supabase.auth.updateUser({
      data: { full_name: name.fullName, given_name: name.givenName, family_name: name.familyName },
    });
    if (error) console.warn("apple_name_write_failed", { userId: user.id, code: error.code ?? null });
    else if (data.user) current = data.user;
    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    if (!profile?.full_name?.trim()) {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ full_name: name.fullName })
        .eq("id", user.id);
      if (profileError) console.warn("apple_profile_name_write_failed", { userId: user.id, code: profileError.code });
    }
  }

  const code = body.provider === "apple" ? body.authorizationCode?.trim() : undefined;
  if (code) {
    const service = createServiceClient();
    const signedIn = current;
    runAfterResponse(() => captureAppleTokenFromCode(service, signedIn, code));
  }

  const service = createServiceClient();
  const recorded = await recordLinkedIdentity(service, { user: current, provider: body.provider }, runAfterResponse).catch(
    () => "failed" as const,
  );
  if (body.link && recorded !== "not_fresh") {
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = current.id;
    const previous = body.previousSession?.toLowerCase() ?? null;
    const now = sessionIdOf(claimsData?.claims ?? null);
    runAfterResponse(() => retireOldSession(service, userId, previous, now));
  }

  const redirect = await afterProviderSignIn(
    current,
    safeNextPath(body.next),
    providerSignInDeps(supabase, createServiceClient, { ipKey: clientKey(request, "signup-free-hour") }),
  );
  if (body.link && !redirect.startsWith("/onay")) {
    return NextResponse.json({ redirect: linkResultPath("tamam", body.provider) });
  }
  return NextResponse.json({ redirect });
}
