"use client";

import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import type { SocialProvider } from "@/lib/auth/sign-in-providers";

/**
 * Web'de Google ve Apple ile giriş / kayıt (10 Aralık 2026). Supabase'in web akışı: sayfa sağlayıcıya gider, dönüş
 * `/auth/callback?next=…&p=<sağlayıcı>`. `p` yalnız işarettir (hata sayfasını seçer); oturumu kod açar.
 */

export type WebOAuthOutcome = "redirected" | "failed";

/** Dönüş yolu: yalnız site içi `next`, sağlayıcı işaretiyle. */
export function oauthCallbackPath(next: string, provider: SocialProvider, options: { link?: boolean } = {}): string {
  const params = new URLSearchParams({ next: safeNextPath(next), p: provider });
  // G-4: Ayarlar'dan bağlamanın işareti (`l=1`); dönüş sonucu Ayarlar'da söyler, kayıt ve haber dönüşte yazılır.
  if (options.link) params.set("l", "1");
  return `/auth/callback?${params.toString()}`;
}

/** Google hesap seçimini her seferinde gösterir (öğrenci yanlış hesapla girmesin). */
export function providerQueryParams(provider: SocialProvider): Record<string, string> | undefined {
  return provider === "google" ? { prompt: "select_account" } : undefined;
}

/**
 * `link: true` (G-3, Ayarlar → Giriş yöntemleri): oturum açıkken sağlayıcıyı bu hesaba bağlar (`linkIdentity`; Supabase'de
 * elle bağlama açık olmalı). Dönüş aynı yoldan.
 */
export async function startWebOAuth(
  provider: SocialProvider,
  next: string,
  options: { link?: boolean } = {},
): Promise<WebOAuthOutcome> {
  try {
    const supabase = createClient();
    const queryParams = providerQueryParams(provider);
    const credentials = {
      provider,
      options: {
        redirectTo: `${window.location.origin}${oauthCallbackPath(next, provider, { link: options.link })}`,
        ...(queryParams ? { queryParams } : {}),
      },
    };
    const { error } = options.link
      ? await supabase.auth.linkIdentity(credentials)
      : await supabase.auth.signInWithOAuth(credentials);
    return error ? "failed" : "redirected";
  } catch {
    return "failed";
  }
}
