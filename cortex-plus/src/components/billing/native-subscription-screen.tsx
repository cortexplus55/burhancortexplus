"use client";

import { PlanFit, planDisplayName } from "@/components/credits/plan-fit";
import { activityEstimates, recommendPlan, type CreditForecast } from "@/lib/credits/forecast";
import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useState } from "react";
import Link from "next/link";
import { storeReturnPath } from "@/lib/billing/pending-store";
import { useStoreCheckout } from "./use-store-checkout";
import { formatTryWhole } from "@/lib/format";
import {
  GO_PASS,
  storeManageUrl,
  storeName,
  storePeriodUnit,
  storePeriodWord,
  storeRenewalTerms,
  type StoreConsumableOffer,
  type StorePlanOffer,
} from "@/lib/billing/store-products";
import {
  STORE_BILLING_CLOSED_NOTE,
  STORE_BILLING_LIVE,
} from "@/lib/billing/store-billing";
import type { StoreBillingConfig } from "@/lib/billing/store-billing-config";
import { TRIAL_CTA, isStoreTrialPlan, offersStoreTrial, trialPriceLine } from "@/lib/billing/store-trial";
import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";
import { formatNumber } from "@/lib/format";
import {
  ensureStorePurchases,
  storePriceStrings,
  storeTrialDays,
} from "@/lib/platform/native-purchases";
import type { NativePlatform } from "@/lib/platform/native-ua";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import "@/styles/native-subscription.css";

/**
 * Mobil uygulamanın abonelik ekranı (26 Kasım 2026, mağaza uyumluluğu). Uygulamada `/pay` bunu çizer; PayTR, veli ödeme
 * bağlantısı, kampanya kodu ve web fiyat karşılaştırması burada yoktur (App Store 3.1.1, Google Play ödeme politikası).
 * Ekranda zorunlu olanlar: planın adı, dönemi ve fiyatı, otomatik yenileme ve 24 saat kuralı, mağazadan iptal yolu,
 * "Satın Alımları Geri Yükle", Gizlilik Politikası ve Kullanım Şartları bağlantıları.
 *
 * Satın alma (4 Aralık 2026): sunucu açtıysa (`billing.live`, `store-billing-config.ts`) düğmeler RevenueCat ile
 * mağazanın satın alma penceresini açar. Plan ve kredi yalnız sunucuda, mağazanın bildirimiyle yazılır; ekran
 * hesabın durumunu birkaç saniye yoklayıp sonucu söyler.
 */

/** Planın Paket Kredisi ("600 Paket Kredisi · "); tek kaynak `PLAN_CREDIT_GRANTS`. */
function planCreditsLine(slug: string): string {
  const grant = PLAN_CREDIT_GRANTS.find((item) => item.slug === slug);
  return grant ? `${formatNumber(grant.credits)} Paket Kredisi · ` : "";
}
function offerKind(offer: StorePlanOffer) {
  return offer.productId === GO_PASS.productId ? "pass" as const : "subscription" as const;
}

export function NativeSubscriptionScreen({
  returnTo = null,
  forecast = null,
  platform,
  offers,
  currentPlan,
  founder = false,
  consumables = [],
  billing = { live: STORE_BILLING_LIVE, apiKey: null },
  userId = null,
  trialDaysPreview = null,
}: {
  returnTo?: string | null;
  forecast?: CreditForecast | null;
  platform: NativePlatform;
  offers: StorePlanOffer[];
  /** Süresiz Ek Kredi (tüketilebilir ürün; 3 Aralık 2026). Mağaza satışı açılana kadar düğme kapalı. */
  consumables?: StoreConsumableOffer[];
  /** Hesabın bugünkü planı ("Plus", "Sigma"), ücretsizse null. */
  currentPlan: string | null;
  founder?: boolean;
  /** Sunucunun satın alma kararı ve RevenueCat genel anahtarı. */
  billing?: StoreBillingConfig;
  /** RevenueCat bu kimlikle kurulur (mağaza bildirimi aynı hesaba yazılsın). */
  userId?: string | null;
  /** Yalnız örnek ekran: mağazanın sunduğu deneme günü (gerçekte cihaz mağazaya sorar). */
  trialDaysPreview?: number | null;
}) {
  const [horizon, setHorizon] = useState<7 | 30>((forecast?.activeDays ?? 0) > 7 ? 30 : 7);
  const personal = founder || currentPlan ? null : forecast;
  const fit = recommendPlan(personal, offers, horizon);
  const [selected, setSelected] = useState(fit?.slug ?? offers.find((offer) => offer.slug === "plus-aylik")?.slug ?? offers[0]?.slug ?? "");
  const live = billing.live && Boolean(billing.apiKey) && Boolean(userId);
  const [verified, setVerified] = useState<{ userId: string; path: string } | null>(null);
  const { buy: purchase, restore, buying, restoring, pending, savedReturn, clearReturn } = useStoreCheckout(live && !founder ? billing.apiKey : null, userId, returnTo);
  const buy = async (...args: Parameters<typeof purchase>) => {
    // Bekleyen işlemi başka bir dersten kontrol etsek de ilk dersin bağlantısını koru.
    const path = storeReturnPath(pending ? pending.returnTo : returnTo);
    if (await purchase(...args) && userId && path) setVerified({ userId, path });
  };
  const pendingLabel = pending && (pending.kind === "pass" ? PLAN_DISPLAY_NAMES.week :
    [...offers, ...consumables].find(item => item.productId === pending.productId)?.label);
  const store = storeName(platform);
  const chosen = offers.find((offer) => offer.slug === selected) ?? null;
  const passSelected = chosen && offerKind(chosen) === "pass";
  const trialOffer = offers.find((offer) => isStoreTrialPlan(offer.slug)) ?? null;
  const [trialDays, setTrialDays] = useState<number | null>(trialDaysPreview);
  // G4 (App Store 3.1.2): satın alma açıkken fiyat mağazanın kendi metninden; gelmezse veritabanındaki fiyat.
  const [storePrices, setStorePrices] = useState<Record<string, string>>({});
  const priceOf = (productId: string, priceKurus: number) => storePrices[productId] ?? formatTryWhole(priceKurus);
  // Go mevcut dönemin kredisini ezmemeli. Satış için mağazanın doğruladığı
  // tek seferlik ürün ve yerel fiyatı gerekir. Kapalı mağazada yalnız bilgi göster.
  const passBlocked = passSelected && live && (!!currentPlan || !storePrices[GO_PASS.productId]);
  const productKey = [...offers.map((offer) => offer.productId), ...consumables.map((item) => item.productId)].join(",");
  // Ücretsiz deneme (L-2): yalnız satın alma açıkken, planı olmayan hesapta ve mağaza bu hesaba gerçekten sunuyorsa.
  // Bilinmiyorsa "ücretsiz" kelimesi yazılmaz.
  const trial = live && !founder && !currentPlan && offersStoreTrial(trialDays) ? trialOffer : null;

  useEffect(() => {
    if (!live || founder || currentPlan || !trialOffer || !billing.apiKey || !userId || trialDaysPreview !== null) return;
    let cancelled = false;
    void (async () => {
      if (!(await ensureStorePurchases(billing.apiKey!, userId))) return;
      const days = await storeTrialDays(trialOffer.productId);
      if (!cancelled) setTrialDays(days);
    })();
    return () => {
      cancelled = true;
    };
  }, [live, founder, currentPlan, trialOffer, billing.apiKey, userId, trialDaysPreview]);

  useEffect(() => {
    if (!live || !billing.apiKey || !userId) return;
    let cancelled = false;
    void (async () => {
      if (!(await ensureStorePurchases(billing.apiKey!, userId))) return;
      const prices = await storePriceStrings([
        ...offers.map((offer) => ({ productId: offer.productId, kind: offerKind(offer) })),
        ...consumables.map((item) => ({ productId: item.productId, kind: "consumable" as const })),
      ]);
      if (!cancelled) setStorePrices(prices);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ürün listesi anahtarla izlenir (her çizimde yeni dizi gelse de bir kez)
  }, [live, billing.apiKey, userId, productKey]);

  const confirmedPath = verified?.userId === userId ? verified.path : null;
  const resume = confirmedPath ?? (!pending && !buying ? savedReturn : null);
  if (resume) return (
    <section {...studioScreen(134)} className="cx-store" aria-labelledby="cx-store-title">
      <header className="cx-store-head">
        <h1 id="cx-store-title">{confirmedPath ? "Ödemen onaylandı" : "Kaldığın ders"}</h1>
        <p role="status">Hazır olduğunda çalışmana devam edebilirsin.</p>
      </header>
      <Link href={resume} prefetch={false} replace className="cx-store-buy" onClick={clearReturn}>Derse devam et</Link>
      {!confirmedPath && <button type="button" className="cx-store-restore" onClick={clearReturn}>Paketlere dön</button>}
    </section>
  );

  return (
    <section {...studioScreen(134)} className="cx-store" aria-labelledby="cx-store-title">
      <header className="cx-store-head">
        <h1 id="cx-store-title">Paketler ve abonelikler</h1>
        <p className="cx-store-current" data-testid="store-current-plan">
          {founder
            ? "Kurucu hesabında bütün özellikler açık; ödeme gerekmez."
            : currentPlan
              ? `Şu anki planın: ${currentPlan}`
              : "Şu anki planın: Ücretsiz"}
        </p>
      </header>

      <PlanFit forecast={personal} horizon={horizon} onHorizon={setHorizon} fit={fit} />
      {offers.length ? (
        <div className="cx-store-plans" role="radiogroup" aria-label="Paketler ve abonelikler">
          {offers.map((offer) => {
            const active = offer.slug === selected;
            const grant = PLAN_CREDIT_GRANTS.find(item => item.slug === offer.slug);
            const pass = offerKind(offer) === "pass";
            return (
              <button
                key={offer.slug}
                type="button"
                role="radio"
                aria-checked={active}
                className="cx-store-plan"
                data-active={active || undefined}
                onClick={() => setSelected(offer.slug)}
              >
                <span className="cx-store-plan-main">
                  <span className="cx-store-plan-name">{forecast ? planDisplayName(offer.slug) : pass ? PLAN_DISPLAY_NAMES.week : offer.label}{fit?.slug === offer.slug ? " · Önerilen" : ""}</span>
                  <span className="cx-store-plan-period">
                    {planCreditsLine(offer.slug)}
                    {offer.periodDays} gün · {pass ? "tek seferlik, yenilenmez" : `${storePeriodWord(offer.period)} otomatik yenilenir`}
                  </span>
                  {grant && forecast ? <span className="cx-store-plan-period">{activityEstimates(grant.credits, forecast.tariff)}</span> : null}
                  {trial && trial.slug === offer.slug ? (
                    <>
                      <span className="cx-store-plan-trial" data-testid="store-trial">
                        {TRIAL_CTA}
                      </span>
                      <span className="cx-store-plan-trial-terms">{trialPriceLine(offer.priceKurus, storePrices[offer.productId])}</span>
                    </>
                  ) : null}
                </span>
                <span className="cx-store-plan-price">
                  {priceOf(offer.productId, offer.priceKurus)}
                  {!pass ? <span className="cx-store-plan-unit"> / {storePeriodUnit(offer.period)}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="cx-store-note">Planlar şu an okunamadı. Sayfayı yenileyip yeniden dene.</p>
      )}

      <div className="cx-store-actions">
        <button
          type="button"
          className="cx-store-buy"
          disabled={!live || !chosen || !!passBlocked || founder || buying !== null || restoring || !!pending}
          aria-busy={buying === chosen?.productId || undefined}
          aria-describedby={live ? undefined : "cx-store-closed"}
          onClick={() => chosen && !passBlocked && void buy(chosen.productId, offerKind(chosen))}
        >
          {!pending && buying && buying === chosen?.productId
            ? "Mağaza açılıyor…"
            : passSelected
              ? passBlocked
                ? currentPlan ? "Etkin planın var" : "Go şu an satın alınamıyor"
                : `Go · ${priceOf(chosen.productId, chosen.priceKurus)} · tek seferlik`
            : chosen
              ? trial && trial.slug === chosen.slug
                ? TRIAL_CTA
                : `${chosen.label} · ${priceOf(chosen.productId, chosen.priceKurus)} / ${storePeriodUnit(chosen.period)} ile başla`
              : "Plan seç"}
        </button>
        {live ? null : (
          <p id="cx-store-closed" className="cx-store-note">
            {STORE_BILLING_CLOSED_NOTE}
          </p>
        )}
        {pending ? (
          <div className="cx-store-note" role="status">
            {pendingLabel ? <strong>{pendingLabel} · </strong> : null}
            {pending.transactionId || pending.startedAt
              ? "Ödemeyi tekrarlamadan aynı işlemi kontrol edebilirsin."
              : "İşlem numarası alınamadı. Yeniden ödeme yapmadan önce mağazadaki satın alma geçmişini kontrol et."}
            {pending.transactionId || pending.startedAt ? (
              <button type="button" className="cx-store-restore" disabled={!!buying || restoring}
                onClick={() => void buy(pending.productId, pending.kind)}>
                {buying ? "Kontrol ediliyor…" : "Tekrar kontrol et"}
              </button>
            ) : null}
            <Link href="/destek?konu=odeme" prefetch={false} className="cx-store-manage">Ödeme desteği al</Link>
          </div>
        ) : null}
        <button type="button" className="cx-store-restore" onClick={() => void restore()} disabled={restoring || !!buying}>
          {restoring ? "Kontrol ediliyor…" : "Satın Alımları Geri Yükle"}
        </button>
      </div>

      {consumables.length ? (
        <div className="cx-store-terms" aria-label="Ek Kredi" data-testid="store-consumables">
          <h2>Ek Kredi (Süresiz)</h2>
          <ul>
            {consumables.map((item) => (
              <li key={item.productId}>
                <button
                  type="button"
                  className="cx-store-restore"
                  disabled={!live || founder || buying !== null || restoring || !!pending}
                  aria-busy={buying === item.productId || undefined}
                  aria-describedby={live ? undefined : "cx-store-closed"}
                  data-product={item.productId}
                  onClick={() => void buy(item.productId, "consumable")}
                >
                  {item.label} · {priceOf(item.productId, item.priceKurus)} (tek seferlik)
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="cx-store-terms" aria-label="Abonelik koşulları">
        <h2>Otomatik yenileme ve iptal</h2>
        <ul>
          {storeRenewalTerms(platform).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <ExternalAnchor className="cx-store-manage" href={storeManageUrl(platform)}>
          {store} aboneliklerini yönet
        </ExternalAnchor>
      </div>

      <nav className="cx-store-legal" aria-label="Hukuki metinler">
        <Link href="/gizlilik">Gizlilik Politikası</Link>
        <Link href="/kullanim-kosullari">Kullanım Şartları</Link>
      </nav>
    </section>
  );
}
