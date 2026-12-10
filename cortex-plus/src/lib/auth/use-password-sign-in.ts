"use client";

import { useCallback, useState } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth/messages";

/**
 * E-posta ve şifreyle giriş (10 Aralık 2026, PR-1). Web giriş sayfası (`/giris`) ve uygulamanın ilk açılış akışındaki
 * giriş sayfası aynı mantığı kullanır; ikisi kopya tutmaz.
 *
 * - "Giriş başarısız" her hatada aynı değil: e-postası doğrulanmamış hesap (`unconfirmed`) ayrı söylenir.
 * - Şifre yanlış görünüyorsa hesap Google ile açılmış ve şifresi hiç olmayabilir: `/api/auth/giris-ipucu` nedeni
 *   söyler (`googleHint`).
 * - Yükleniyor durumu tıklamayla aynı karede açılır (`loading`).
 *
 * Başarıda yönlendirme çağıranın işidir (web sayfası `next` adresine, akış ana ekrana).
 */
export type PasswordSignInResult = { ok: true } | { ok: false; message: string };

export function usePasswordSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [googleHint, setGoogleHint] = useState<string | null>(null);

  const submit = useCallback(async (): Promise<PasswordSignInResult> => {
    setLoading(true);
    setError(null);
    setGoogleHint(null);
    let failure: Pick<AuthError, "message"> | null = null;
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) failure = signInError;
    } catch {
      failure = { message: "network" };
    }
    if (!failure) {
      setLoading(false);
      return { ok: true };
    }
    const needsConfirm = failure.message.toLowerCase().includes("email not confirmed");
    setUnconfirmed(needsConfirm);
    if (needsConfirm) {
      try {
        sessionStorage.setItem("cortex-signup-email", email.trim());
      } catch {
        /* saklanamazsa doğrulama sayfası e-postayı yeniden sorar */
      }
    }
    const message = failure.message === "network" ? "İnternete ulaşılamadı. Bağlantını kontrol edip yeniden dene." : authErrorMessage(failure as AuthError);
    setError(message);
    setLoading(false);
    if (!needsConfirm && failure.message !== "network") {
      const response = await fetch("/api/auth/giris-ipucu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      }).catch(() => null);
      const body = (await response?.json().catch(() => null)) as { hint?: string | null } | null;
      setGoogleHint(body?.hint ?? null);
    }
    return { ok: false, message };
  }, [email, password]);

  return {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword: () => setShowPassword((current) => !current),
    loading,
    error,
    unconfirmed,
    googleHint,
    submit,
  };
}
