"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { SOCIAL_SIGN_IN_COPY, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { startWebOAuth } from "@/lib/auth/oauth-start";
import { appleNativeAvailable, startNativeApple } from "@/lib/auth/apple-native";
import { startNativeOAuth } from "@/lib/platform/native-auth";
import { nativePluginHasMethod } from "@/lib/platform/native-device";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { cn } from "@/lib/utils";

/**
 * Google ve Apple ile devam et: TEK bileşen (10 Aralık 2026). Giriş sayfası, kayıt sihirbazının hesap adımı ve
 * uygulamanın ilk açılış akışındaki kayıt ve giriş sayfaları bunu kullanır; başka düğme kodu yok.
 *
 * - Hangi düğmenin hangi sırayla çizileceğini çağıran verir (`signInProviders`, `sign-in-providers.ts`).
 * - Tek seferde tek akış: bir düğmeye basılınca hepsi kilitlenir (`onBusyChange` ile çağıranın e-posta düğmesi de),
 *   basılan düğmede küçük ilerleme halkası.
 * - Öğrencinin vazgeçmesi hata değildir: düğmeler sessizce açılır. Hata olursa tek cümle ve "Tekrar dene".
 * - Android'de giriş telefonun tarayıcısında açılır; öğrenci giriş yapmadan uygulamaya dönerse düğmeler uygulama öne
 *   gelince açılır (takılı "bekliyor" kalmaz).
 * - Uygulamanın eski sürümü güvenli pencereyi açamıyorsa düğmeler çizilmez (ölü düğme yok).
 * - iPhone'da "Apple ile devam et" (G-2): `appleNative` açık ve uygulamanın bu sürümü taşıyorsa sistemin kendi Apple
 *   sayfası (`apple-native.ts`); değilse güvenli pencere. Eski sürümde ya da yöntem yoksa güvenli pencereye düşer.
 */

export type SocialButtonsVariant = "web" | "first-run";

/** Android'de tarayıcıdan dönüşte düğmelerin açılması için bekleme (gerçek dönüş bu arada sayfayı değiştirir). */
export const ANDROID_RETURN_UNLOCK_MS = 1_500;

type Props = {
  providers: SocialProvider[];
  /** iPhone'da yerel Apple girişi açık mı (`MOBILE_APPLE_NATIVE`). */
  appleNative?: boolean;
  /** Girişten sonra gidilecek yol (kayıtta `/kayit/tamamla`). */
  next: string;
  /** Başlamadan önce (kayıtta onaylar ve yük); `false` dönerse başlamaz. */
  prepare?: () => boolean;
  variant?: SocialButtonsVariant;
  onBusyChange?: (busy: boolean) => void;
  /** Basıldığı an (ilk açılış akışında titreşim). */
  onStart?: (provider: SocialProvider) => void;
  className?: string;
  errorClassName?: string;
};

export function SocialSignInButtons({
  providers,
  appleNative = false,
  next,
  prepare,
  variant = "web",
  onBusyChange,
  onStart,
  className,
  errorClassName,
}: Props) {
  const native = useNativeApp();
  const [busy, setBusyState] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<{ message: string; provider: SocialProvider } | null>(null);
  const [usable, setUsable] = useState(true);
  const resumeCleanup = useRef<(() => void) | null>(null);

  const setBusy = useCallback(
    (value: SocialProvider | null) => {
      setBusyState(value);
      onBusyChange?.(value !== null);
    },
    [onBusyChange],
  );

  // Uygulamanın eski sürümü güvenli pencereyi taşımıyorsa düğme çalışmaz: çizme.
  useEffect(() => {
    if (native) setUsable(nativePluginHasMethod("startAuthSession"));
  }, [native]);

  useEffect(() => () => resumeCleanup.current?.(), []);

  // Web: sağlayıcı sayfasından tarayıcının geri tuşuyla dönülürse sayfa önbellekten (kilitli hâliyle) gelir; aç.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [setBusy]);

  /** Android: tarayıcıdan giriş yapmadan dönülürse (uygulama öne gelir) düğmeler açılır. */
  const unlockOnReturn = useCallback(() => {
    resumeCleanup.current?.();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        resumeCleanup.current?.();
        setBusy(null);
      }, ANDROID_RETURN_UNLOCK_MS);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    let appHandle: { remove: () => Promise<void> } | null = null;
    let gone = false;
    void import("@capacitor/app")
      .then(({ App }) =>
        App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) onVisible();
        }),
      )
      .then((handle) => {
        if (gone) void handle.remove();
        else appHandle = handle;
      })
      .catch(() => undefined);
    resumeCleanup.current = () => {
      gone = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      if (appHandle) void appHandle.remove();
      resumeCleanup.current = null;
    };
  }, [setBusy]);

  async function start(provider: SocialProvider) {
    if (busy) return;
    if (prepare && !prepare()) return;
    setError(null);
    setBusy(provider);
    onStart?.(provider);
    if (!native) {
      const outcome = await startWebOAuth(provider, next);
      // "redirected": sayfa sağlayıcıya gidiyor; düğmeler kilitli kalır.
      if (outcome === "failed") {
        setBusy(null);
        setError({ message: SOCIAL_SIGN_IN_COPY.failed, provider });
      }
      return;
    }
    if (provider === "apple" && appleNativeAvailable(appleNative)) {
      const apple = await startNativeApple(next);
      if (apple === "redirected") return;
      if (apple !== "unavailable") {
        setBusy(null);
        if (apple === "failed") setError({ message: SOCIAL_SIGN_IN_COPY.failed, provider });
        // "cancelled": sessiz.
        return;
      }
      // "unavailable": bu sürümde yöntem yok; güvenli pencereyle sürer.
    }
    const outcome = await startNativeOAuth(provider, next);
    if (outcome === "redirected") return;
    if (outcome === "opened") {
      unlockOnReturn();
      return;
    }
    setBusy(null);
    if (outcome === "failed") setError({ message: SOCIAL_SIGN_IN_COPY.failed, provider });
    else if (outcome === "unavailable") setError({ message: SOCIAL_SIGN_IN_COPY.update, provider });
    // "cancelled": sessiz.
  }

  if (!providers.length || !usable) return null;
  const firstRun = variant === "first-run";

  return (
    <div className={cn(firstRun ? "cx-social cx-social--fr" : "space-y-3", className)} data-testid="social-sign-in">
      {providers.map((provider, index) => {
        const label = provider === "apple" ? SOCIAL_SIGN_IN_COPY.apple : SOCIAL_SIGN_IN_COPY.google;
        const pressed = busy === provider;
        return (
          <button
            key={provider}
            type="button"
            data-provider={provider}
            aria-busy={pressed || undefined}
            disabled={busy !== null}
            onClick={() => void start(provider)}
            className={
              firstRun
                ? cn("sb", firstRunTone(index))
                : "flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-white/10 bg-white px-4 py-3 text-[15px] font-semibold text-[#1f1f1f] transition-opacity hover:opacity-95 disabled:opacity-60"
            }
          >
            {pressed ? (
              <Loader2 aria-hidden className="size-[18px] motion-safe:animate-spin" />
            ) : provider === "apple" ? (
              <AppleMark color={firstRun && firstRunTone(index) === "d" ? "#fff" : "#050506"} />
            ) : (
              <GoogleMark />
            )}
            {label}
          </button>
        );
      })}
      {error ? (
        <p role="alert" className={cn(firstRun ? "fe" : "text-center text-sm text-red-300", errorClassName)}>
          {error.message}{" "}
          <button
            type="button"
            className="inline-flex min-h-11 items-center underline underline-offset-2"
            onClick={() => void start(error.provider)}
          >
            {SOCIAL_SIGN_IN_COPY.retry}
          </button>
        </p>
      ) : null}
    </div>
  );
}

/** İlk açılış tasarımı: ilk düğme beyaz, sonrakiler koyu yüzey. */
function firstRunTone(index: number): "w" | "d" {
  return index === 0 ? "w" : "d";
}

/** Apple logosu tek renk, değiştirilmeden. */
export function AppleMark({ color = "#050506", size = 19 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

/** Google "G" kendi renkleriyle, değiştirilmeden. */
export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}
