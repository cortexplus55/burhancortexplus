"use client";

import { Icon3D } from "@/components/ui/icon-3d";
import { useState } from "react";
import { toast } from "sonner";
import {
  referralPitch,
  referralStatus,
  referralSteps,
  type ReferralSummary,
} from "@/lib/credits/referral";
import { REFERRAL_GIFT } from "@/lib/billing/free-tier-copy";
import { whatsappShareHref } from "@/lib/learning/duel-share";
import { REFERRAL_V2_SHARE_TEXT, REFERRAL_V2_STEPS } from "@/lib/billing/free-tier-copy";
import { ExternalAnchor } from "@/components/ui/external-anchor";

/** WhatsApp metni (31 Ekim 2026): davetler çoğunlukla sınıfın grubundan gelir; tek yol "kopyala"ydı. */
export function referralShareText(): string {
  return `Notlarımdan kendi dersimi çıkarıp çalışıyorum. Bu bağlantıyla katılırsan ikimize de ${REFERRAL_GIFT}:`;
}

/**
 * Davet ödülü kartı.
 *
 * Kotanın hemen yanında duruyor, çünkü kullanıcı limitine baktığı anda
 * "nasıl artırırım" sorusunu soruyor.
 *
 * 24 Ekim 2026: davet çarpanı kalktı (ürün sahibinin kararı). Arkadaş hesabını
 * doğrulayıp ilk çalışmasını yapınca ikisine de bir kez davet hediyesi (o günkü fiyatla üç ders); davet
 * eden en çok 3 davet için alır (SQL `grant_referral_gift`). Kart çarpan
 * alanlarını okumaz: başlık, adımlar ve durum hediyeyi anlatır, durum satırı
 * yazılmış hediyeden gelir (`referral.ts`).
 */
export function ReferralRewardCard({
  summary,
  inviteUrl,
  v2Pitch,
}: {
  summary: ReferralSummary;
  inviteUrl: string;
  /** K3: bayrak referral_v2 açıkken yeni ödül cümlesi. */
  v2Pitch?: string | null;
}) {
  const [explaining, setExplaining] = useState(false);
  const status = v2Pitch ? null : referralStatus(summary);

  // Ödül altyapısı henüz yoksa kart çizilmez — olmayan bir şey vaat etmektense
  // hiç görünmemesi doğru.
  if (!summary.available) return null;

  return (
    <div className="cp-ref-card">
      {v2Pitch ? null : <span className="cp-ref-badge">
        {summary.giftsKnown
          ? `${summary.giftsGranted}/${summary.maxCount} davet hediyesi`
          : `${summary.usedCount}/${summary.maxCount} davet sayıldı`}
      </span>}

      <Icon3D name="davet" size={64} className="cp-ref-art" />

      <h2 className="cp-ref-title">{v2Pitch ? "Arkadaşını davet et, ödülü birlikte kazanın" : `Arkadaşını davet et, ikinize de ${REFERRAL_GIFT}`}</h2>
      <p className="cp-ref-body">{v2Pitch ?? referralPitch(summary)}</p>

      {status ? <p className="cp-ref-status">{status}</p> : null}

      <div className="cp-ref-actions">
        <button
          type="button"
          className="cp-ref-primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(inviteUrl);
              toast.success("Davet bağlantısı kopyalandı.");
            } catch {
              // Pano izni yoksa kullanıcı elle kopyalayabilsin.
              toast.error("Kopyalanamadı. Bağlantı: " + inviteUrl);
            }
          }}
        >
          Bağlantıyı kopyala
        </button>
        <ExternalAnchor
          className="cp-ref-ghost"
          href={whatsappShareHref(v2Pitch ? REFERRAL_V2_SHARE_TEXT : referralShareText(), inviteUrl)}
        >
          WhatsApp&apos;ta gönder
        </ExternalAnchor>
        <button
          type="button"
          className="cp-ref-ghost"
          aria-expanded={explaining}
          onClick={() => setExplaining((v) => !v)}
        >
          Nasıl çalışır?
        </button>
      </div>

      {explaining ? (
        <ul className="cp-ref-steps">
          {(v2Pitch ? [...REFERRAL_V2_STEPS] : referralSteps(summary)).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
