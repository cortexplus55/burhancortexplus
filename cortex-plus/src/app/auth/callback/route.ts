import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { exchangeFailurePath, linkFailurePath, linkResultPath, providerFailurePath } from "@/lib/auth/link-failure";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { afterProviderSignIn, providerSignInDeps } from "@/lib/auth/after-provider-sign-in";
import { parseSocialProvider } from "@/lib/auth/sign-in-providers";
import { captureAppleProviderToken } from "@/lib/auth/apple-server";
import { runAfterResponse } from "@/lib/auth/after-response";
import { sessionIdOf } from "@/lib/auth/account-security";
import { recordLinkedIdentity, retireOldSession } from "@/lib/auth/account-security-server";
import { clientKey } from "@/lib/rate-limit";

/**
 * Google ve Apple ile girişin dönüşü (web, Android tarayıcısı ve iPhone'un güvenli penceresi aynı uç).
 * `?p=google|apple` başlatanın koyduğu sağlayıcı işaretidir (`oauth-start.ts`); yalnız hata sayfasını seçer.
 *
 * Oturum açıldıktan sonrası tek işlevde (`after-provider-sign-in.ts`, 10 Aralık 2026): doğrulanmamış hesabı sahiplenme
 * (Google ve Apple), hoş geldin kredisi, onay ekranı, `next`.
 *
 * G-4 (11 Aralık 2026): `?l=1` Ayarlar'dan bağlamanın işaretidir; sonuç Ayarlar'da söylenir (`?baglama=`). Sağlayıcının
 * kimliği bu girişte hesaba YENİ eklendiyse (bağlama ya da aynı e-postanın kendiliğinden birleşmesi) kayıt hemen,
 * e-posta + bildirim yanıttan sonra yazılır; bağlamada bu cihazın eski oturumu kapanır (cihaz sınırında yer tutmasın).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));
  const provider = parseSocialProvider(searchParams.get("p"));
  const linking = searchParams.get("l") === "1";

  // Hata parametresi geldiyse kod yok. Süresi dolmuş e-posta bağlantısı, öğrencinin vazgeçmesi (sessizce geri) ve
  // sağlayıcı hatası ayrı yollara gider (bkz. lib/auth/link-failure.ts). Bağlamada sonuç Ayarlar'da söylenir.
  const providerFailure = linking ? linkFailurePath(searchParams, provider) : providerFailurePath(searchParams, next);
  if (providerFailure) {
    return NextResponse.redirect(`${origin}${providerFailure}`);
  }

  if (code) {
    const supabase = await createClient();
    let previousSessionId: string | null = null;
    if (linking) {
      const before = await supabase.auth.getClaims().catch(() => null);
      previousSessionId = sessionIdOf(before?.data?.claims ?? null);
    }
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // G-3: Apple ile web / Android girişinde (ve Apple bağlamada) Supabase oturumunun sağlayıcı yenileme belirteci
      // şifreli saklanır; hesap silinirken Apple'da iptal edilir. Supabase belgesi Apple için bu alanı garanti etmez:
      // gelmezse yalnız iPhone'daki yerel girişin belirteci saklanır.
      const providerRefresh = data?.session?.provider_refresh_token ?? null;
      if (provider === "apple" && providerRefresh && data?.user) {
        const user = data.user;
        runAfterResponse(() => captureAppleProviderToken(createServiceClient(), user, providerRefresh));
      }
      if (provider && data?.user) {
        const service = createServiceClient();
        const recorded = await recordLinkedIdentity(service, { user: data.user, provider }, runAfterResponse).catch(
          () => "failed" as const,
        );
        if (linking && recorded !== "not_fresh") {
          const userId = data.user.id;
          const newSessionId = sessionIdOf(data.session?.access_token);
          runAfterResponse(() => retireOldSession(service, userId, previousSessionId, newSessionId));
        }
      }
      const target = await afterProviderSignIn(
        data?.user ?? null,
        next,
        providerSignInDeps(supabase, createServiceClient, { ipKey: clientKey(request, "signup-free-hour") }),
      );
      if (linking && !target.startsWith("/onay")) {
        return NextResponse.redirect(`${origin}${linkResultPath("tamam", provider)}`);
      }
      return NextResponse.redirect(`${origin}${target}`);
    }
    if (linking) return NextResponse.redirect(`${origin}${linkResultPath("olmadi", provider)}`);
    return NextResponse.redirect(`${origin}${exchangeFailurePath(error, next, provider)}`);
  }

  return NextResponse.redirect(`${origin}/auth/auth-code-error`);
}
