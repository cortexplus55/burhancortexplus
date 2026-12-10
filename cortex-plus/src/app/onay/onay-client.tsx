"use client";

import { useState } from "react";
import { ConsentGateDialog } from "@/components/legal/consent-gate";
import { SOCIAL_PROVIDER_NAME } from "@/lib/auth/sign-in-providers";
import type { MissingConsent } from "@/lib/legal/consent-evidence";

/** Yeni hesap bilgisi (sunucudan; `new-account.ts`). */
export type OnayNotice = { provider: "google" | "apple"; email: string | null };

export const NEW_ACCOUNT_COPY = {
  lead: (provider: "google" | "apple") => `${SOCIAL_PROVIDER_NAME[provider]} hesabınla yeni bir Cortex Plus hesabı açılıyor.`,
  other: "Daha önce başka yöntemle kayıt oldum",
  leaving: "Çıkış yapılıyor…",
  failed: "Çıkış yapılamadı. Bağlantını kontrol edip yeniden dene.",
} as const;

/**
 * Onay ekranı: onay kapısının penceresi sayfa olarak; onaydan sonra `next`e tam sayfa geçiş (kabuk taze okunur).
 * Yeni hesap açılıyorsa (10 Aralık 2026) pencerenin başında bilgi ve "Daha önce başka yöntemle kayıt oldum":
 * oturum kapanır, boş hesap koşullar tutuyorsa silinir, öğrenci giriş sayfasına döner.
 */
export function OnayClient({
  state,
  next,
  notice = null,
}: {
  state: { missing: MissingConsent[]; ageNeeded: boolean };
  next: string;
  notice?: OnayNotice | null;
}) {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function otherMethod() {
    if (leaving) return;
    setLeaving(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/new-account/discard", { method: "POST" });
      if (!response.ok && response.status !== 401) throw new Error(String(response.status));
      window.location.assign("/giris");
    } catch {
      setLeaving(false);
      setError(NEW_ACCOUNT_COPY.failed);
    }
  }

  const lead = notice ? (
    <div className="cp-new-account" data-new-account role="status">
      <p className="cp-new-account-lead">{NEW_ACCOUNT_COPY.lead(notice.provider)}</p>
      {notice.email ? <p className="cp-new-account-email">{notice.email}</p> : null}
      <button type="button" className="cp-new-account-other" disabled={leaving} aria-busy={leaving} onClick={() => void otherMethod()}>
        {leaving ? NEW_ACCOUNT_COPY.leaving : NEW_ACCOUNT_COPY.other}
      </button>
      {error ? (
        <p className="cp-consent-gate-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  ) : null;

  return (
    <ConsentGateDialog
      state={state}
      lead={lead}
      onDone={() => {
        window.location.assign(next);
      }}
    />
  );
}
