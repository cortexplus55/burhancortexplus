"use client";

import Link from "next/link";
import { PremiumAuthShell } from "@/components/layout/premium-auth-shell";
import { PasswordToggle } from "@/components/auth/password-toggle";
import { GoogleBlockedNote } from "@/components/auth/google-blocked-note";
import { SocialSignInButtons } from "@/components/auth/social-sign-in-buttons";
import { NATIVE_APP_LABEL } from "@/lib/auth/in-app-browser";
import { providerConsentLead, type SocialSignInConfig } from "@/lib/auth/sign-in-providers";
import { useSocialProviders } from "@/lib/auth/use-social-providers";
import { usePasswordSignIn } from "@/lib/auth/use-password-sign-in";
import { OTHER_DEVICE_NOTE, OTHER_DEVICE_PARAM } from "@/lib/auth/device-limit";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { guestHandoffTarget, readGuestMarker } from "@/lib/documents/guest-handoff";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FieldError } from "@/components/auth/field-error";
import { useKeyboardVisible } from "@/lib/ui/use-keyboard-visible";
import "@/styles/auth-fields.css";

export default function GirisPage({ social }: { social: SocialSignInConfig }) {
  const router = useRouter();
  const params = useSearchParams();
  // Giriş sonrası varsayılan ana sayfa öğrenme döngüsü (dashboard); AI sohbet
  // yalnızca açıkça `next=/ogretmen` istenirse.
  //
  // `next` doğrudan router.push'a gidiyordu: /giris?next=https://… girişten
  // sonra öğrenciyi başka bir siteye götürüyordu (açık yönlendirme). Google
  // yolu sunucuda (auth/callback) temizleniyordu, şifreli giriş yolu değil.
  const next = safeNextPath(params.get("next"));
  // Askıya alınan hesap ara katmandan buraya düşer (plan 4.1): neden yazmazsak
  // öğrenci şifresini yanlış sanır ve destek yerine sıfırlama döngüsüne girer.
  const suspended = params.get("durum") === "askida";
  // Hesap en çok 2 cihazda açık kalır (31 Ekim 2026): üçüncü cihaz girince en eski cihazın oturumu kapanır ve o
  // tarayıcı buraya düşer. Neden yazmazsak öğrenci şifresinin çalındığını ya da bir hata olduğunu sanır.
  const otherDevice = params.get("oturum") === OTHER_DEVICE_PARAM;
  // E-posta ve şifreyle giriş: uygulamanın ilk açılış akışıyla ortak mantık (10 Aralık 2026, `use-password-sign-in.ts`).
  const {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword,
    loading,
    unconfirmed,
    googleHint,
    submit,
  } = usePasswordSignIn();
  // Faz 5 §1.3: ana sayfada seçilen dosya bu sekmede bekliyorsa adı (giriş sonrası kurulum sihirbazına aktarılır).
  const [guestDocument, setGuestDocument] = useState<string | null>(null);
  useEffect(() => {
    const marker = readGuestMarker();
    if (marker) setGuestDocument(marker.names.length === 1 ? `“${marker.names[0]}”` : `${marker.names.length} dosya`);
  }, []);
  // Google ve Apple (10 Aralık 2026): hangi düğmenin çizileceği Supabase'de açık sağlayıcılardan ve bu tarayıcıdan
  // (uygulama, Instagram / Facebook / TikTok tarayıcısı) seçilir; Google'ın reddettiği tarayıcıda not gösterilir.
  const { platform, providers, blockedApp } = useSocialProviders(social);
  const afterSignIn = guestHandoffTarget(next, { explicitNext: Boolean(params.get("next")) });
  // P3 (12 Aralık 2026): hata bildirim balonunda değil, şifre alanının altında; klavye açılınca etkin alan görünür.
  const [formError, setFormError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useKeyboardVisible(formRef);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // "Giriş başarısız" her hatada aynıydı; e-postasını doğrulamamış öğrenci şifresini yanlış sanıyordu. Yanlış
    // şifrenin tek sebebi şifrenin hiç olmaması olabilir (Google ile açılmış hesap): ipucu `googleHint`te.
    setFormError(null);
    const result = await submit();
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    // Faz 5 §1.3: ana sayfada dosya bırakan misafir girişten sonra kurulum sihirbazına gider (dosya orada eklenir).
    router.push(guestHandoffTarget(next, { explicitNext: Boolean(params.get("next")) }));
    router.refresh();
  }

  return (
    <PremiumAuthShell studioId={111}
      title="Tekrar hoş geldin"
      subtitle={
        providers.length
          ? `${providerConsentLead(providers)} saniyeler içinde devam et veya e-postanla giriş yap.`
          : "E-postanla giriş yap."
      }
    >
      <div className="space-y-4">
        {suspended ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--cpx-border)] px-4 py-3 text-sm text-[var(--cpx-muted)]"
          >
            Hesabın askıya alındı; şu an giriş yapılamıyor. Bilgi ve itiraz için{" "}
            <a href="mailto:cortexplus@cortexplus.app" className="underline">
              cortexplus@cortexplus.app
            </a>
            {" "}adresine yaz.
          </p>
        ) : null}
        {guestDocument && !suspended ? (
          <p
            role="status"
            data-guest-document="login"
            className="rounded-xl border border-[var(--cpx-border)] px-4 py-3 text-sm text-[var(--cpx-muted)]"
          >
            <span aria-hidden>📎</span> Ana sayfada seçtiğin {guestDocument} bu cihazda bekliyor; giriş yapınca kurulum
            sihirbazına kendiliğinden aktarılır.
          </p>
        ) : null}
        {otherDevice && !suspended ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--cpx-border)] px-4 py-3 text-sm text-[var(--cpx-muted)]"
          >
            {OTHER_DEVICE_NOTE}
          </p>
        ) : null}
        {/* Google ve Apple ile devam et: tek bileşen (10 Aralık 2026). Yeni hesap açılırsa onaylar `/onay`da alınır. */}
        <SocialSignInButtons providers={providers} appleNative={social.appleNative} next={afterSignIn} />
        {blockedApp ? (
          <GoogleBlockedNote resetLinkBelow app={blockedApp} className="border-[var(--cpx-border)] text-[var(--cpx-muted)]" />
        ) : platform !== "web" && !providers.length ? (
          <GoogleBlockedNote resetLinkBelow app={NATIVE_APP_LABEL} className="border-[var(--cpx-border)] text-[var(--cpx-muted)]" />
        ) : null}
        {providers.length ? (
          <>
            <p className="text-center text-xs text-[var(--cpx-muted)]">
              {providerConsentLead(providers)} devam ederek{" "}
              <Link href="/kullanim-kosullari" className="underline">
                Kullanım Koşulları
              </Link>
              {" ve "}
              <Link href="/kvkk" className="underline">
                KVKK Aydınlatma Metni
              </Link>
              &apos;ni kabul etmiş olursun.
            </p>
            <div className="flex items-center gap-3 text-xs text-[var(--cpx-muted)]">
              <span className="h-px flex-1 bg-[var(--cpx-border)]" aria-hidden />
              veya e-posta ile
              <span className="h-px flex-1 bg-[var(--cpx-border)]" aria-hidden />
            </div>
          </>
        ) : null}

        <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-[var(--cpx-muted)]">
              E-posta
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              enterKeyHint="next"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="cortex-premium-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="password" className="text-sm font-medium text-[var(--cpx-muted)]">
              Şifre
            </label>
            <div className="cx-pw">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="go"
                required
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "login-error" : undefined}
                className="cortex-premium-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <PasswordToggle shown={showPassword} onToggle={toggleShowPassword} controls="password" />
            </div>
            <FieldError id="login-error" message={formError} />
          </div>
          <button type="submit" disabled={loading} aria-busy={loading} className="cortex-premium-btn-primary w-full">
            Giriş yap
          </button>
        </form>
        {googleHint ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--cpx-border)] px-4 py-3 text-sm text-[var(--cpx-muted)]"
          >
            {googleHint}
          </p>
        ) : null}
        {unconfirmed ? (
          <p className="text-center text-sm text-[var(--cpx-muted)]" role="status">
            Doğrulama e-postası gelmediyse{" "}
            <Link href="/email-dogrula" className="text-[var(--cpx-gold-hover)] underline">
              yenisini gönder
            </Link>
            .
          </p>
        ) : null}
        <p className="text-center text-sm text-[var(--cpx-muted)]">
          <Link href="/sifremi-unuttum" className="text-[var(--cpx-gold-hover)] underline">
            Şifremi unuttum
          </Link>
          {" · "}
          {/* Beta kodu bağlantısıyla gelen yeni öğrenci (/pay?kod=…) kayıttan sonra koda dönsün. */}
          <Link
            href={params.get("next") ? `/kayit?next=${encodeURIComponent(next)}` : "/kayit"}
            className="text-[var(--cpx-gold-hover)] underline"
          >
            Kayıt ol
          </Link>
        </p>
      </div>
    </PremiumAuthShell>
  );
}
