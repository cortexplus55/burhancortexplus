"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * E-postayla hesap açma (10 Aralık 2026, PR-2): web kayıt sihirbazı ve uygulamanın "Planını kaydet" sayfası aynı yolu
 * kullanır. Hesap sunucuda açılır (`/api/auth/signup`, "hemen gir, içeride onayla"; Supabase'in kendi kayıt e-postası
 * kullanılmaz), öğrenci şifresiyle hemen girer. Uç düşerse (5xx, ağ) aynı uca bir kez daha denenir.
 */

export type EmailSignupBody = {
  email: string;
  password: string;
  fullName: string;
  gradeLevel?: string;
  learningGoal?: string;
  tutorStyle?: string;
  avatarEmoji?: string;
  consentAcceptedAt: string;
  consentEvidence: unknown;
  ageDeclaration?: unknown;
  marketingEmail?: boolean;
  next?: string;
  referralCode?: string;
  termsAccepted: boolean;
  kvkkAccepted: boolean;
  ageConfirmed: boolean;
};

export type EmailSignupResult =
  | { kind: "signed-in" }
  /** Hesap açıldı ama giriş yapılamadı: giriş sayfasından devam edilir. */
  | { kind: "created" }
  | { kind: "error"; message: string };

export const EMAIL_SIGNUP_FAILED = "Kayıt şu an tamamlanamadı. Birkaç saniye sonra yeniden dene.";

export async function createEmailAccount(
  body: EmailSignupBody,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
): Promise<EmailSignupResult> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const parsed = (await response.json().catch(() => ({}))) as { error?: string; fallback?: boolean };
      if (response.ok) {
        const { error } = await createClient().auth.signInWithPassword({ email: body.email, password: body.password });
        return error ? { kind: "created" } : { kind: "signed-in" };
      }
      if (response.status < 500 && !parsed.fallback) return { kind: "error", message: parsed.error ?? EMAIL_SIGNUP_FAILED };
    } catch {
      /* ağ kopması: bir kez daha denenir */
    }
    if (attempt === 0) await wait(1_500);
  }
  return { kind: "error", message: EMAIL_SIGNUP_FAILED };
}
