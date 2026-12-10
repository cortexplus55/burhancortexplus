import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { exchangeFailurePath, providerFailurePath } from "@/lib/auth/link-failure";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { afterProviderSignIn, providerSignInDeps } from "@/lib/auth/after-provider-sign-in";
import { parseSocialProvider } from "@/lib/auth/sign-in-providers";
import { captureAppleProviderToken } from "@/lib/auth/apple-server";
import { runAfterResponse } from "@/lib/auth/after-response";

/**
 * Google ve Apple ile girişin dönüşü (web, Android tarayıcısı ve iPhone'un güvenli penceresi aynı uç).
 * `?p=google|apple` başlatanın koyduğu sağlayıcı işaretidir (`oauth-start.ts`); yalnız hata sayfasını seçer.
 *
 * Oturum açıldıktan sonrası tek işlevde (`after-provider-sign-in.ts`, 10 Aralık 2026): doğrulanmamış hesabı sahiplenme
 * (Google ve Apple), hoş geldin kredisi, onay ekranı, `next`.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));
  const provider = parseSocialProvider(searchParams.get("p"));

  // Hata parametresi geldiyse kod yok. Süresi dolmuş e-posta bağlantısı, öğrencinin vazgeçmesi (sessizce geri) ve
  // sağlayıcı hatası ayrı yollara gider (bkz. lib/auth/link-failure.ts).
  const providerFailure = providerFailurePath(searchParams, next);
  if (providerFailure) {
    return NextResponse.redirect(`${origin}${providerFailure}`);
  }

  if (code) {
    const supabase = await createClient();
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
      const target = await afterProviderSignIn(
        data?.user ?? null,
        next,
        providerSignInDeps(supabase, createServiceClient),
      );
      return NextResponse.redirect(`${origin}${target}`);
    }
    return NextResponse.redirect(`${origin}${exchangeFailurePath(error, next, provider)}`);
  }

  return NextResponse.redirect(`${origin}/auth/auth-code-error`);
}
