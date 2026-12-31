"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import Link from "next/link";
import { Gift } from "lucide-react";
import { CreditSheet } from "@/components/credits/credit-sheet";
import { useReturnPath } from "@/components/credits/use-return-path";
import { TOPUP_PACKS, creditLabel } from "@/lib/credits/config";
import type { CreditShortfall } from "@/lib/credits/credit-events";
import {
  closeInsufficientCredits,
  getInsufficientState,
  registerInsufficientHost,
  startCreditListeners,
  subscribeInsufficient,
  useCreditWallet,
  type InsufficientState,
} from "@/lib/credits/wallet-store";
import {
  REFERRAL_EARN_LINE,
  packagesHref,
  suggestedTopup,
  topupButtonLabel,
  topupPurchaseHref,
} from "@/lib/credits/wallet-view";
import { cn } from "@/lib/utils";
import { openTrialOffer, useTrialOffer } from "@/lib/billing/trial-offer-store";
import { TRIAL_CTA } from "@/lib/billing/store-trial";
import { useEntitlementUi } from "@/components/entitlements/entitlement-ui";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { PARENT_LINK_HREF, PARENT_LINK_LABEL, cheaperPath, outOfCreditsLine, shortfallLine } from "@/lib/credits/usage-view";

/** Pencerenin cümlesi (guards.ts `errorResponse` ile aynı kalıp). */
export function insufficientLine(shortfall: CreditShortfall | null): string {
  if (!shortfall) return "Bu işlem için yeterli kredin yok.";
  return `Bu işlem için ${creditLabel(shortfall.required)} gerekiyor; bakiyen ${creditLabel(shortfall.available)}.`;
}

/**
 * Bileşen kapısının eski cümlesi: paket kilidi dili ("Plus'ta", "Plus'a geç") ve hak/geri sayım cümleleri ("hakkın
 * doldu", "yenilenene kadar") pencereye yazılmaz; yerine kredi cümlesi. Başka bir sebep (ör. günlük güvenlik sınırı)
 * olduğu gibi kalır.
 */
export function gateReason(message: string | null | undefined): string | null {
  const text = message?.trim();
  if (!text) return null;
  if (/Plus|Sigma|Sınav Haftası|hakk?ın[^.]*(doldu|bitti|kalmadı|yetmedi)|yenilenene kadar|Pazartesi|haftalık/i.test(text)) {
    return null;
  }
  return text;
}

/**
 * "Yetersiz Kredi" penceresi (3 Aralık 2026, Merkezi Kredi): tek pencere. Sunucu 402 `INSUFFICIENT_CREDITS` dönünce
 * (istek gözlemcisi) ya da bir bileşen kapısı açınca gelir: bakiye, gereken kredi, eksik tutar; tek tıkla Ek Kredi
 * (200 / 600) ya da paketler. Pencere sayfanın üstünde: çalışma yerinde kalır, ödeme dönüşü aynı sayfaya.
 * Paket kilidi, geri sayım ya da "Plus'ta açık" dili yok.
 */
export function InsufficientCreditsDialog({
  shortfall,
  message = null,
  returnPath = null,
  sourcePath = null,
  onClose,
}: {
  /** K2: 402'yi döndüren adres (daha ucuz yol önerisi; yalnız `ui.v2.kullanim` açıkken). */
  sourcePath?: string | null;
  shortfall: CreditShortfall | null;
  /**
   * Sayı bilinmiyorsa pencerenin cümlesi (ör. günlük güvenlik sınırı); eski paket dili (`gateReason`) süzülmüş olarak
   * gelir. Sayılar varsa sayılı cümle yazılır.
   */
  message?: string | null;
  /** Ödemeden sonra dönülecek sayfa (verilmezse pencerenin açıldığı sayfa). */
  returnPath?: string | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const returnTo = useReturnPath(returnPath);
  const credits = useCreditWallet();
  const available = shortfall?.available ?? credits.summary?.totalCredits ?? null;
  const suggested = suggestedTopup(shortfall?.deficit ?? 0);
  // K2 (bayrak `ui.v2.kullanim`): "Bu iş 25 Kredi, sende 12 var", varsa daha ucuz yol ve veli bağlantısı.
  const usage = useEntitlementUi()?.usage ?? null;
  const native = useNativeApp();
  const lead = shortfall
    ? usage
      ? shortfallLine(shortfall.required, shortfall.available)
      : insufficientLine(shortfall)
    : (gateReason(message) ?? insufficientLine(null));
  const emptyLine = usage ? outOfCreditsLine(credits.summary) : null;
  const cheaper =
    usage && shortfall
      ? cheaperPath({ path: sourcePath, required: shortfall.required, available: shortfall.available, tariff: usage.tariff })
      : null;
  // Mağaza bu hesaba ücretsiz denemeyi sunuyorsa (yalnız uygulamada; `TrialOfferHost` doğruladı) teklif buradan da açılır.
  const trial = useTrialOffer();
  return (
    <CreditSheet studioId={130} titleId={titleId} title="Yetersiz Kredi" onClose={onClose} testId="insufficient-credits-dialog">
      <span className="v2-gem v2-gem-4 v2-need-credits" aria-hidden />
      <p className="cx-credit-lead">{lead}</p>
      {emptyLine ? <p className="cx-credit-note" data-testid="credit-empty-line">{emptyLine}</p> : null}
      <dl className="cx-credit-shortfall" data-testid="credit-shortfall">
        <div>
          <dt>Bakiyen</dt>
          <dd>{available === null ? "–" : creditLabel(available)}</dd>
        </div>
        {shortfall ? (
          <>
            <div>
              <dt>Gereken</dt>
              <dd>{creditLabel(shortfall.required)}</dd>
            </div>
            <div data-deficit>
              <dt>Eksik</dt>
              <dd>{creditLabel(shortfall.deficit)}</dd>
            </div>
          </>
        ) : null}
      </dl>
      <details name={titleId} className="cx-credit-methods">
        <summary className="cx-credit-btn cx-glass">Ücretsiz çalışmaya devam et</summary>
        <nav className="cx-credit-actions" aria-label="Kayıtlı çalışmalar">
          <Link href="/yanlislarim" className="cx-credit-btn cx-glass" onClick={onClose}>Yanlış defterim</Link>
          <Link href="/dokumanlar" className="cx-credit-btn cx-glass" onClick={onClose}>Ders notlarım</Link>
          <Link href="/flashcardlar" className="cx-credit-btn cx-glass" onClick={onClose}>Bilgi kartlarım</Link>
          <Link href="/sinav-radyosu" className="cx-credit-btn cx-glass" onClick={onClose}>Hazır podcast’ler</Link>
          <Link href="/studio/podcast#pod-library-heading" className="cx-credit-btn cx-glass" onClick={onClose}>Stüdyo yayınlarım</Link>
          <Link href="/deneme-sinavlari/hazirliklarim" className="cx-credit-btn cx-glass" onClick={onClose}>Hazırlıklarım ve özetlerim</Link>
        </nav>
      </details>
      <details name={titleId} className="cx-credit-methods">
        <summary className="cx-credit-btn cx-brand">Kredi al</summary>
        <div className="cx-credit-actions">
        {cheaper ? (
          <Link href={cheaper.href} className="cx-credit-btn cx-glass" data-testid="credit-cheaper" onClick={onClose}>
            {cheaper.label} · {creditLabel(cheaper.credits)}
          </Link>
        ) : null}
        {trial.info ? (
          <button
            type="button"
            className="cx-credit-btn cx-weak"
            data-testid="credit-trial-offer"
            onClick={() => {
              onClose();
              openTrialOffer("credits");
            }}
          >
            {TRIAL_CTA}
          </button>
        ) : null}
        {TOPUP_PACKS.map((pack) => (
          <Link
            key={pack.slug}
            href={topupPurchaseHref(pack, returnTo)}
            className={cn("cx-credit-btn", pack.slug === suggested.slug ? "cx-brand" : "cx-weak")}
            data-pack={pack.slug}
            onClick={onClose}
          >
            {topupButtonLabel(pack)}
          </Link>
        ))}
        <Link href={packagesHref(returnTo)} className="cx-credit-btn cx-glass" onClick={onClose}>
          Paketleri İncele
        </Link>
        {usage && !native ? (
          <Link href={PARENT_LINK_HREF} className="cx-credit-btn cx-weak" data-web-only data-testid="credit-parent-link" onClick={onClose}>
            {PARENT_LINK_LABEL}
          </Link>
        ) : null}
        <button type="button" className="cx-credit-btn cx-credit-btn--quiet" onClick={onClose}>
          Vazgeç
        </button>
        </div>
        <p className="cx-credit-note">Ek Kredi süresizdir. Ödemeden sonra kaldığın sayfaya dönebilirsin.</p>
      <Link href="/davet" className="cx-credit-invite" onClick={onClose}>
        <Gift aria-hidden />
        <span>{REFERRAL_EARN_LINE}</span>
      </Link>
      </details>
    </CreditSheet>
  );
}

const CLOSED: InsufficientState = { open: false, shortfall: null, message: null, returnPath: null, sourcePath: null };

/** Kabuktaki tek pencere: olay ve istek gözlemcisi açar. */
export function InsufficientCreditsHost() {
  const current = useSyncExternalStore(subscribeInsufficient, getInsufficientState, () => CLOSED);
  useEffect(() => {
    startCreditListeners();
    return registerInsufficientHost();
  }, []);
  if (!current.open) return null;
  return (
    <InsufficientCreditsDialog
      shortfall={current.shortfall}
      message={current.message}
      returnPath={current.returnPath ?? null}
      sourcePath={current.sourcePath ?? null}
      onClose={closeInsufficientCredits}
    />
  );
}
