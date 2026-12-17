"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatTryWhole } from "@/lib/format";
import {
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
  restoreAccountPurchases,
  restoreMessage,
} from "@/lib/billing/store-billing";
import type { StoreBillingConfig } from "@/lib/billing/store-billing-config";
import { TRIAL_CTA, isStoreTrialPlan, offersStoreTrial, trialPriceLine } from "@/lib/billing/store-trial";
import { refreshCredits } from "@/lib/credits/wallet-store";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";
import { formatNumber } from "@/lib/format";
import {
  STORE_PURCHASE_COPY,
  buyStoreProduct,
  ensureStorePurchases,
  restoreStorePurchases,
  storePriceStrings,
  storeTrialDays,
  type StorePurchaseKind,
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

const ACTIVATION_POLL_MS = 2500;
const ACTIVATION_TRIES = 8;

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** Planın Paket Kredisi ("600 Paket Kredisi · "); tek kaynak `PLAN_CREDIT_GRANTS`. */
function planCreditsLine(slug: string): string {
  const grant = PLAN_CREDIT_GRANTS.find((item) => item.slug === slug);
  return grant ? `${formatNumber(grant.credits)} Paket Kredisi · ` : "";
}
export function NativeSubscriptionScreen({
  platform,
  offers,
  currentPlan,
  founder = false,
  consumables = [],
  billing = { live: STORE_BILLING_LIVE, apiKey: null },
  userId = null,
  trialDaysPreview = null,
}: {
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
  const router = useRouter();
  const [selected, setSelected] = useState(offers.find((offer) => offer.slug === "plus-aylik")?.slug ?? offers[0]?.slug ?? "");
  const [restoring, startRestore] = useTransition();
  const [buying, setBuying] = useState<string | null>(null);
  const live = billing.live && Boolean(billing.apiKey) && Boolean(userId);
  const store = storeName(platform);
  const chosen = offers.find((offer) => offer.slug === selected) ?? null;
  const trialOffer = offers.find((offer) => isStoreTrialPlan(offer.slug)) ?? null;
  const [trialDays, setTrialDays] = useState<number | null>(trialDaysPreview);
  // G4 (App Store 3.1.2): satın alma açıkken fiyat mağazanın kendi metninden; gelmezse veritabanındaki fiyat.
  const [storePrices, setStorePrices] = useState<Record<string, string>>({});
  const priceOf = (productId: string, priceKurus: number) => storePrices[productId] ?? formatTryWhole(priceKurus);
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
        ...offers.map((offer) => ({ productId: offer.productId, kind: "subscription" as const })),
        ...consumables.map((item) => ({ productId: item.productId, kind: "consumable" as const })),
      ]);
      if (!cancelled) setStorePrices(prices);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ürün listesi anahtarla izlenir (her çizimde yeni dizi gelse de bir kez)
  }, [live, billing.apiKey, userId, productKey]);

  async function buy(productId: string, kind: StorePurchaseKind) {
    if (!live || founder || buying || !billing.apiKey || !userId) return;
    setBuying(productId);
    try {
      if (!(await ensureStorePurchases(billing.apiKey, userId))) {
        toast.error(STORE_PURCHASE_COPY.unavailable);
        return;
      }
      const outcome = await buyStoreProduct(productId, kind);
      if (outcome === "cancelled") {
        toast(STORE_PURCHASE_COPY.cancelled);
        return;
      }
      if (outcome !== "purchased") {
        toast.error(outcome === "unavailable" ? STORE_PURCHASE_COPY.unavailable : STORE_PURCHASE_COPY.failed);
        return;
      }
      toast(STORE_PURCHASE_COPY.processing);
      if (kind === "consumable") {
        // Ek Kredi: mağaza bildirimi gelince cüzdan güncellenir; gösterge kendini yeniler.
        await wait(ACTIVATION_POLL_MS);
        await refreshCredits({ force: true });
        toast.success(STORE_PURCHASE_COPY.creditsDone);
        router.refresh();
        return;
      }
      for (let attempt = 0; attempt < ACTIVATION_TRIES; attempt += 1) {
        await wait(ACTIVATION_POLL_MS);
        const status = await restoreAccountPurchases();
        if (status.kind === "active") {
          toast.success(trial && trial.productId === productId ? STORE_PURCHASE_COPY.trialDone : STORE_PURCHASE_COPY.subscriptionDone);
          await refreshCredits({ force: true });
          router.refresh();
          return;
        }
      }
      toast(STORE_PURCHASE_COPY.pending);
    } finally {
      setBuying(null);
    }
  }

  function restore() {
    startRestore(async () => {
      // Mağaza açıksa önce mağazadaki satın alımlar RevenueCat'e yeniden bildirilir; sonucu sunucu okur.
      if (live && billing.apiKey && userId && (await ensureStorePurchases(billing.apiKey, userId))) {
        await restoreStorePurchases();
      }
      const outcome = await restoreAccountPurchases();
      const message = restoreMessage(outcome);
      if (outcome.kind === "failed") toast.error(message);
      else toast.success(message);
      router.refresh();
    });
  }

  return (
    <section className="cx-store" aria-labelledby="cx-store-title">
      <header className="cx-store-head">
        <h1 id="cx-store-title">Abonelik</h1>
        <p className="cx-store-current" data-testid="store-current-plan">
          {founder
            ? "Kurucu hesabında bütün özellikler açık; ödeme gerekmez."
            : currentPlan
              ? `Şu anki planın: ${currentPlan}`
              : "Şu anki planın: Ücretsiz"}
        </p>
      </header>

      {offers.length ? (
        <div className="cx-store-plans" role="radiogroup" aria-label="Abonelik planları">
          {offers.map((offer) => {
            const active = offer.slug === selected;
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
                  <span className="cx-store-plan-name">{offer.label}</span>
                  <span className="cx-store-plan-period">
                    {planCreditsLine(offer.slug)}
                    {offer.periodDays} gün · {storePeriodWord(offer.period)} otomatik yenilenir
                  </span>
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
                  <span className="cx-store-plan-unit"> / {storePeriodUnit(offer.period)}</span>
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
          disabled={!live || !chosen || founder || buying !== null}
          aria-busy={buying === chosen?.productId || undefined}
          aria-describedby={live ? undefined : "cx-store-closed"}
          onClick={() => chosen && void buy(chosen.productId, "subscription")}
        >
          {buying && buying === chosen?.productId
            ? "Mağaza açılıyor…"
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
        <button type="button" className="cx-store-restore" onClick={restore} disabled={restoring}>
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
                  disabled={!live || founder || buying !== null}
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
