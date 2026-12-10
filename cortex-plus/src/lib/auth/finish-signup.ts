"use client";

import { completeSignup } from "@/app/kayit/actions";
import type { SignupPayload } from "@/lib/parity/signup";

/**
 * Kaydı tamamlar (profil, hedef, onay kayıtları; 10 Aralık 2026, PR-2). Oturum çerezi yeni yazıldıysa sunucu onu
 * birkaç yüz milisaniye görmeyebilir: "Oturum bulunamadı." gelirse en çok 6 kez yeniden denenir. `/kayit/tamamla`
 * ve uygulamanın "Planını kaydet" sayfası aynı yolu kullanır.
 */
export type FinishSignupResult = Awaited<ReturnType<typeof completeSignup>>;

export const SIGNUP_SESSION_MISSING = "Oturum bulunamadı.";

export async function completeSignupWithRetry(
  payload: SignupPayload,
  options: { onRetry?: () => void; attempts?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<FinishSignupResult> {
  const attempts = options.attempts ?? 6;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let last: FinishSignupResult = { ok: false, error: SIGNUP_SESSION_MISSING };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) {
      options.onRetry?.();
      await wait(400);
    }
    last = await completeSignup(payload);
    if (last.ok || last.error !== SIGNUP_SESSION_MISSING) return last;
  }
  return last;
}
