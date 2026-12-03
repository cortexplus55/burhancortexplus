"use client";

import Link from "next/link";
import { PremiumAuthShell } from "@/components/layout/premium-auth-shell";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { PasswordToggle } from "@/components/auth/password-toggle";
import { GoogleBlockedNote } from "@/components/auth/google-blocked-note";
import { NativeSocialSignIn } from "@/components/auth/native-social-sign-in";
import { NATIVE_APP_LABEL } from "@/lib/auth/in-app-browser";
import { useGoogleBlockedWebViewApp } from "@/lib/auth/in-app-browser";
import { createClient } from "@/lib/supabase/client";
import { signInWithGoogle } from "@/lib/auth/google-oauth";
import { authErrorMessage } from "@/lib/auth/messages";
import { OTHER_DEVICE_NOTE, OTHER_DEVICE_PARAM } from "@/lib/auth/device-limit";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { guestHandoffTarget, readGuestMarker } from "@/lib/documents/guest-handoff";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function GirisPage() {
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  // Faz 5 §1.3: ana sayfada seçilen dosya bu sekmede bekliyorsa adı (giriş sonrası kurulum sihirbazına aktarılır).
  const [guestDocument, setGuestDocument] = useState<string | null>(null);
  useEffect(() => {
    const marker = readGuestMarker();
    if (marker) setGuestDocument(marker.names.length === 1 ? `“${marker.names[0]}”` : `${marker.names.length} dosya`);
  }, []);
  // Hesap Google ile açılmış ve şifresi yoksa (8 Kasım 2026): "Giriş başarısız" yerine nedeni söyleyen not.
  const [googleHint, setGoogleHint] = useState<string | null>(null);
  // Instagram / Facebook / TikTok tarayıcısında Google girişi reddediliyor (beta duyurusu, 20 Ekim 2026).
  const blockedApp = useGoogleBlockedWebViewApp();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setGoogleHint(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      // "Giriş başarısız" her hatada aynıydı; e-postasını doğrulamamış
      // öğrenci şifresini yanlış sanıyordu.
      const needsConfirm = error.message.toLowerCase().includes("email not confirmed");
      setUnconfirmed(needsConfirm);
      if (needsConfirm) {
        try {
          sessionStorage.setItem("cortex-signup-email", email);
        } catch {
          /* ignore */
        }
      }
      toast.error(authErrorMessage(error));
      // Yanlış şifrenin tek sebebi şifrenin hiç olmaması olabilir: Google ile açılmış hesap.
      if (!needsConfirm) {
        const response = await fetch("/api/auth/giris-ipucu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        }).catch(() => null);
        const body = (await response?.json().catch(() => null)) as { hint?: string | null } | null;
        setGoogleHint(body?.hint ?? null);
      }
      return;
    }
    // Faz 5 §1.3: ana sayfada dosya bırakan misafir girişten sonra kurulum sihirbazına gider (dosya orada eklenir).
    router.push(guestHandoffTarget(next, { explicitNext: Boolean(params.get("next")) }));
    router.refresh();
  }

  async function google() {
    const supabase = createClient();
    const origin = window.location.origin;
    const { error } = await signInWithGoogle(
      supabase,
      `${origin}/auth/callback?next=${encodeURIComponent(guestHandoffTarget(next, { explicitNext: Boolean(params.get("next")) }))}`,
    );
    if (error) toast.error("Google ile giriş başlatılamadı.");
  }

  return (
    <PremiumAuthShell
      title="Tekrar hoş geldin"
      subtitle={
        blockedApp
          ? "E-postanla giriş yap."
          : "Google ile saniyeler içinde devam et veya e-postanla giriş yap."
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
        {blockedApp === NATIVE_APP_LABEL ? (
          // Mobil uygulama (4 Aralık 2026): Apple ve Google ile giriş sistemin güvenli penceresinde.
          <NativeSocialSignIn
            next={guestHandoffTarget(next, { explicitNext: Boolean(params.get("next")) })}
            noteClassName="border-[var(--cpx-border)] text-[var(--cpx-muted)]"
          >
            <p className="text-center text-xs text-[var(--cpx-muted)]">
              Apple ya da Google ile devam ederek{" "}
              <Link href="/kullanim-kosullari" className="underline">
                Kullanım Koşulları
              </Link>
              {" ve "}
              <Link href="/kvkk" className="underline">
                KVKK Aydınlatma Metni
              </Link>
              &apos;ni kabul etmiş olursun.
            </p>
          </NativeSocialSignIn>
        ) : blockedApp ? (
          <GoogleBlockedNote
            app={blockedApp}
            className="border-[var(--cpx-border)] text-[var(--cpx-muted)]"
          />
        ) : (
          <>
            <GoogleSignInButton onClick={google} disabled={loading} />
            {/* Google ile ilk girişte hesap burada da açılabiliyor; kayıt
                sihirbazındaki onay kutusu bu yolda hiç görünmüyordu. */}
            <p className="text-center text-xs text-[var(--cpx-muted)]">
              Google ile devam ederek{" "}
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
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-[var(--cpx-muted)]">
              E-posta
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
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
                required
                className="cortex-premium-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} controls="password" />
            </div>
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
            Şifreni mi unuttun?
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
