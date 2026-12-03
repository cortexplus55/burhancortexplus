"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { GoogleBlockedNote } from "@/components/auth/google-blocked-note";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { NATIVE_APP_LABEL } from "@/lib/auth/in-app-browser";
import { loadMobileConfig } from "@/lib/platform/mobile-config-client";
import { startNativeOAuth, type NativeOAuthProvider } from "@/lib/platform/native-auth";
import { cn } from "@/lib/utils";

/**
 * Mobil uygulamada Apple ve Google ile devam et (4 Aralık 2026). Yalnız uygulamada çizilir; anahtar kapalıyken
 * (`MOBILE_NATIVE_OAUTH`) ya da ayar okunamazsa bugünkü not: "Uygulamada e-posta ve şifrenle giriş yapılıyor".
 * App Store 4.8: Google'ın yanında Apple ile giriş aynı görünürlükte (önce Apple).
 */

export const NATIVE_SIGN_IN_COPY = {
  apple: "Apple ile devam et",
  google: "Google ile devam et",
  failed: "Giriş başlatılamadı. Bağlantını kontrol edip yeniden dene.",
  update: "Bu giriş için uygulamanın yeni sürümü gerekiyor. Uygulamayı güncelleyebilir ya da e-postanla devam edebilirsin.",
  or: "ya da e-postanla",
} as const;

export function NativeSocialSignIn({
  next,
  prepare,
  noteClassName,
  children,
}: {
  /** Girişten sonra gidilecek yol. */
  next: string;
  /** Başlamadan önce (kayıtta onay kutuları); `false` dönerse başlamaz. */
  prepare?: () => boolean;
  noteClassName?: string;
  /** Düğmelerin altında (girişte onay cümlesi); yalnız düğmeler görünürken. */
  children?: React.ReactNode;
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<NativeOAuthProvider | null>(null);

  useEffect(() => {
    let active = true;
    void loadMobileConfig().then((config) => {
      if (active) setEnabled(Boolean(config?.nativeOAuth));
    });
    return () => {
      active = false;
    };
  }, []);

  if (enabled === null) return null;
  if (!enabled) return <GoogleBlockedNote app={NATIVE_APP_LABEL} className={noteClassName} />;

  async function start(provider: NativeOAuthProvider) {
    if (busy) return;
    if (prepare && !prepare()) return;
    setBusy(provider);
    const outcome = await startNativeOAuth(provider, next);
    if (outcome === "failed") toast.error(NATIVE_SIGN_IN_COPY.failed);
    if (outcome === "unavailable") toast.error(NATIVE_SIGN_IN_COPY.update);
    // "redirected" sayfayı değiştirir; "opened" (Android) dönüşü bekler.
    if (outcome !== "redirected") setBusy(null);
  }

  return (
    <div className="space-y-3" data-testid="native-social-sign-in">
      <button
        type="button"
        onClick={() => void start("apple")}
        disabled={busy !== null}
        className={cn(
          "flex min-h-11 w-full items-center justify-center gap-3 rounded-full bg-white px-4 py-3 text-sm font-semibold text-black transition-opacity hover:opacity-95 disabled:opacity-50",
        )}
      >
        <svg width="18" height="18" viewBox="0 0 384 512" aria-hidden="true" fill="currentColor">
          <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
        </svg>
        {NATIVE_SIGN_IN_COPY.apple}
      </button>
      <GoogleSignInButton
        label={NATIVE_SIGN_IN_COPY.google}
        onClick={() => void start("google")}
        disabled={busy !== null}
        className="min-h-11"
      />
      {children}
      <p className="text-center text-xs opacity-80">{NATIVE_SIGN_IN_COPY.or}</p>
    </div>
  );
}
