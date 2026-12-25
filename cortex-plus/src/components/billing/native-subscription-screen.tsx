"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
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
  storePlanName,
} from "@/lib/billing/store-billing";
import type { StoreBillingConfig } from "@/lib/billing/store-billing-config";
import { TRIAL_CTA, isStoreTrialPlan, offersStoreTrial, trialPriceLine } from "@/lib/billing/store-trial";
import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";
import { formatNumber } from "@/lib/format";
import {
  STORE_PURCHASE_COPY,
  ensureStorePurchases,
  storePriceStrings,
  storeTrialQuote,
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

type SubscriptionProps = {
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
};

/** Hesap veya erişim durumu değişince eski mağazanın fiyatını ve deneme sözünü bir kare bile gösterme. */
export function NativeSubscriptionScreen(props: SubscriptionProps) {
  const session = JSON.stringify([props.platform, props.userId, props.currentPlan, props.founder,
    props.billing?.live, props.billing?.apiKey, props.trialDaysPreview]);
  return <StoreSession key={session} {...props} />;
}

function StoreSession({
  platform,
  offers,
  currentPlan,
  founder = false,
  consumables = [],
  billing = { live: STORE_BILLING_LIVE, apiKey: null },
  userId = null,
  trialDaysPreview = null,
}: SubscriptionProps) {
  const [selected, setSelected] = useState(offers.find((offer) => offer.slug === "plus-aylik")?.slug ?? offers[0]?.slug ?? "");
  const live = billing.live && Boolean(billing.apiKey) && Boolean(userId);
  const preview = trialDaysPreview !== null;
  const showStorePrices = live && !founder && !preview;
  const { buy, restore, buying, restoring, pending } = useStoreCheckout(showStorePrices ? billing.apiKey : null, userId);
  const pendingLabel = pending && (pending.kind === "pass" ? PLAN_DISPLAY_NAMES.week :
    [...offers, ...consumables].find(item => item.productId === pending.productId)?.label);
  const store = storeName(platform);
  const chosen = offers.find((offer) => offer.slug === selected) ?? null;
  const passSelected = chosen && offerKind(chosen) === "pass";
  const trialOffer = offers.find((offer) => isStoreTrialPlan(offer.slug)) ?? null;
  const [trialDays, setTrialDays] = useState<number | null>(trialDaysPreview);
  const [storePrices, setStorePrices] = useState<Record<string, string> | null>(null);
  const priceOf = (id: string, priceKurus: number) => storePrices?.[id] ||
    (showStorePrices ? (storePrices ? "Fiyat alınamadı" : "…") : formatTryWhole(priceKurus));
  const hasPrice = (id: string) => Boolean(storePrices?.[id]);
  const passBlocked = live && passSelected && !!currentPlan;
  const priceMissing = chosen && showStorePrices && !hasPrice(chosen.productId);
  const productKey = [...offers.map((offer) => offer.productId), ...consumables.map((item) => item.productId)].join(",");
  const trial = live && !founder && !currentPlan && offersStoreTrial(trialDays) ? trialOffer : null;

  useEffect(() => {
    if (!showStorePrices || !billing.apiKey || !userId) return;
    let cancelled = false;
    void (async () => {
      const ready = await ensureStorePurchases(billing.apiKey!, userId);
      if (cancelled) return;
      if (!ready) {
        setStorePrices({});
        setTrialDays(null);
        return;
      }
      const [prices, quote] = await Promise.all([
        storePriceStrings([
          ...offers.map((offer) => ({ productId: offer.productId, kind: offerKind(offer) })),
          ...consumables.map((item) => ({ productId: item.productId, kind: "consumable" as const })),
        ]),
        !currentPlan && trialOffer
          ? storeTrialQuote(trialOffer.productId, userId) : null,
      ]);
      if (cancelled) return;
      setStorePrices(prices);
      setTrialDays(quote && trialOffer && prices[trialOffer.productId] === quote.priceString ? quote.days : null);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ürün listesi anahtarla izlenir (her çizimde yeni dizi gelse de bir kez)
  }, [showStorePrices, currentPlan, billing.apiKey, userId, productKey]);

  function startPurchase() {
    if (!chosen || passBlocked) return;
    const priceString = storePrices?.[chosen.productId];
    if (preview || !priceString) {
      toast.error(STORE_PURCHASE_COPY.unavailable);
      return;
    }
    void buy(chosen.productId, offerKind(chosen), { priceString, trial: trial?.slug === chosen.slug });
  }

  return (
    <section className="cx-store" aria-labelledby="cx-store-title">
      <header className="cx-store-head">
        <h1 id="cx-store-title">Paketler ve abonelikler</h1>
        <p className="cx-store-current" data-testid="store-current-plan">
          {founder
            ? "Kurucu hesabında bütün özellikler açık; ödeme gerekmez."
            : currentPlan
              ? `Şu anki planın: ${storePlanName(currentPlan)}`
              : "Şu anki planın: Ücretsiz"}
        </p>
      </header>

      {offers.length ? (
        <div className="cx-store-plans" role="radiogroup" aria-label="Paketler ve abonelikler">
          {offers.map((offer) => {
            const active = offer.slug === selected;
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
                  <span className="cx-store-plan-name">{pass ? PLAN_DISPLAY_NAMES.week : storePlanName(offer.label)}</span>
                  <span className="cx-store-plan-period">
                    {planCreditsLine(offer.slug)}
                    {offer.periodDays} gün · {pass ? "tek seferlik, yenilenmez" : `${storePeriodWord(offer.period)} otomatik yenilenir`}
                  </span>
                  {trial && trial.slug === offer.slug ? (
                    <>
                      <span className="cx-store-plan-trial" data-testid="store-trial">
                        {TRIAL_CTA}
                      </span>
                      <span className="cx-store-plan-trial-terms">{trialPriceLine(offer.priceKurus, storePrices?.[offer.productId])}</span>
                    </>
                  ) : null}
                </span>
                <span className="cx-store-plan-price">
                  {priceOf(offer.productId, offer.priceKurus)}
                  {!pass && (!showStorePrices || hasPrice(offer.productId)) ? <span className="cx-store-plan-unit"> / {storePeriodUnit(offer.period)}</span> : null}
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
          disabled={!live || !chosen || !!passBlocked || !!priceMissing || founder || buying !== null || restoring || !!pending}
          aria-busy={buying === chosen?.productId || undefined}
          aria-describedby={live ? undefined : "cx-store-closed"}
          onClick={startPurchase}
        >
          {!pending && buying && buying === chosen?.productId
            ? "Mağaza açılıyor…"
            : passBlocked ? "Etkin planın var"
            : priceMissing ? storePrices ? "Mağaza fiyatı alınamadı" : "Mağaza fiyatı yükleniyor…"
            : passSelected
              ? `${PLAN_DISPLAY_NAMES.week} · ${priceOf(chosen.productId, chosen.priceKurus)} · tek seferlik`
            : chosen
              ? trial && trial.slug === chosen.slug
                ? TRIAL_CTA
                : `${storePlanName(chosen.label)} · ${priceOf(chosen.productId, chosen.priceKurus)} / ${storePeriodUnit(chosen.period)} ile başla`
              : "Plan seç"}
        </button>
        {live ? null : (
          <p id="cx-store-closed" className="cx-store-note">
            {STORE_BILLING_CLOSED_NOTE}
          </p>
        )}
        {pending ? (
          <div className="cx-store-note" role="status">
            {pendingLabel ? <strong>{storePlanName(pendingLabel)} · </strong> : null}
            {pending.transactionId
              ? "Ödemeyi tekrarlamadan aynı işlemi kontrol edebilirsin."
              : "İşlem numarası alınamadı. Yeniden ödeme yapmadan önce mağazadaki satın alma geçmişini kontrol et."}
            {pending.transactionId ? (
              <button type="button" className="cx-store-restore" disabled={!!buying || restoring}
                onClick={() => void buy(pending.productId, pending.kind)}>
                {buying ? "Kontrol ediliyor…" : "Tekrar kontrol et"}
              </button>
            ) : null}
            <Link href="/destek?konu=odeme" prefetch={false} className="cx-store-manage">Ödeme desteği al</Link>
          </div>
        ) : null}
        <button type="button" className="cx-store-restore" onClick={() => {
          if (preview) toast.error(STORE_PURCHASE_COPY.unavailable);
          else void restore();
        }} disabled={restoring || !!buying}>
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
                  disabled={!live || founder || !hasPrice(item.productId) || buying !== null || restoring || !!pending}
                  aria-busy={buying === item.productId || undefined}
                  aria-describedby={live ? undefined : "cx-store-closed"}
                  data-product={item.productId}
                  onClick={() => storePrices?.[item.productId] && void buy(item.productId, "consumable", { priceString: storePrices[item.productId] })}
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
