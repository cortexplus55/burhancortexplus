"use client";

import { useSyncExternalStore } from "react";
import { googleBlockedWebViewApp } from "@/lib/auth/in-app-browser";
import {
  signInProviders,
  type SignInPlatform,
  type SocialProvider,
  type SocialSignInConfig,
} from "@/lib/auth/sign-in-providers";
import { getNativePlatform } from "@/lib/platform/native";

const noSubscribe = () => () => undefined;

/**
 * Bu tarayıcıda hangi sağlayıcı düğmesi, hangi sırayla (10 Aralık 2026). Sunucu ve hidrasyon çizimi web sayılır;
 * tarayıcı hemen ardından gerçek platformu (uygulama, Google'ın reddettiği uygulama tarayıcısı) okur.
 */
export function useSocialProviders(config: SocialSignInConfig): {
  platform: SignInPlatform;
  providers: SocialProvider[];
  /** Google'ın reddettiği web tarayıcısının adı (Instagram vb.); uygulamada ve normal tarayıcıda `null`. */
  blockedApp: string | null;
} {
  const platform = useSyncExternalStore(noSubscribe, getNativePlatform, () => "web" as const);
  const blockedApp = useSyncExternalStore(
    noSubscribe,
    () => (getNativePlatform() === "web" ? googleBlockedWebViewApp(navigator.userAgent) : null),
    () => null,
  );
  const providers = signInProviders({
    platform,
    enabled: config.enabled,
    nativeOAuth: config.nativeOAuth,
    googleBlocked: blockedApp !== null,
  });
  return { platform, providers, blockedApp };
}
