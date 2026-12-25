"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { useStoreCheckout } from "./use-store-checkout";
import { offersStoreTrial, trialOfferPathAllowed, trialOfferSeenKey } from "@/lib/billing/store-trial";
import {
  closeTrialOffer,
  getTrialOfferState,
  openTrialOffer,
  setTrialOfferInfo,
  useTrialOffer,
  type TrialOfferInfo,
} from "@/lib/billing/trial-offer-store";
import { useCreditWallet } from "@/lib/credits/wallet-store";
import {
  ensureStorePurchases,
  storeTrialQuote,
} from "@/lib/platform/native-purchases";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { useAutoLayer } from "@/lib/ui/use-auto-layer";
import type { TrialOfferScreen as TrialOfferScreenType } from "@/components/billing/trial-offer-screen";

/**
 * Deneme teklifinin kabuktaki tek ev sahibi (11 Aralık 2026, L-2). Yalnız uygulamada çalışır:
 *  1. Sunucuya sorar (`/api/app/trial-offer`: satın alma açık mı, hesap uygun mu, fiyat).
 *  2. Mağazaya sorar (`storeTrialQuote`): deneme bu hesaba gerçekten sunuluyor ve süresi bizim yazdığımızla aynı mı.
 *  3. İkisi de evetse teklif "var" olur ("Yetersiz Kredi" penceresi düğme gösterir). Hesap yeniyse ve bu cihazda daha önce
 *     gösterilmediyse, ana sekmelerden birinde, açık bir pencere yokken bir kez kendiliğinden açılır; gösterilince işaret
 *     yazılır (reddedene bir daha kendiliğinden çıkmaz).
 * Ekran ilk açılışta düz `import()` ile yüklenir (Suspense yok); web paketine yük bindirmez.
 */

const ONBOARDING_DONE_KEY = "cp.native.onboarding.done";

type OfferBody = {
  offer?: { productId: string; priceKurus: number; days: number; credits: number } | null;
  apiKey?: string;
  userId?: string;
  auto?: boolean;
};

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* depolama kapalı: teklif bu oturumda bir kez açılır */
  }
}

export function TrialOfferHost() {
  const native = useNativeApp();
  const pathname = usePathname();
  const offer = useTrialOffer();
  const { buy, restore, buying, restoring, pending } = useStoreCheckout(offer.info?.apiKey ?? null, offer.info?.userId ?? null);
  const wallet = useCreditWallet();
  const autoRef = useRef(false);
  const autoShownRef = useRef(false);
  const [Screen, setScreen] = useState<ComponentType<Parameters<typeof TrialOfferScreenType>[0]> | null>(null);
  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    let owned: TrialOfferInfo | null = null;
    void (async () => {
      const response = await fetch("/api/app/trial-offer", { cache: "no-store" }).catch(() => null);
      const body = (response?.ok ? await response.json().catch(() => null) : null) as OfferBody | null;
      const base = body?.offer;
      if (cancelled || !base || !body?.apiKey || !body.userId) return;
      if (!(await ensureStorePurchases(body.apiKey, body.userId)) || cancelled) return;
      const quote = await storeTrialQuote(base.productId, body.userId);
      if (cancelled || !quote || !offersStoreTrial(quote.days) || base.days !== quote.days) return;
      owned = { ...base, storePrice: quote.priceString, apiKey: body.apiKey, userId: body.userId };
      autoRef.current = body.auto === true;
      setTrialOfferInfo(owned);
    })();
    return () => {
      cancelled = true;
      if (owned && getTrialOfferState().info === owned) setTrialOfferInfo(null);
    };
  }, [native]);

  // Kayıttan sonra bir kez, ana sekmelerden birinde. Kendiliğinden açılan katmanların tek sırasından (P1): ilk ekranda
  // açılmaz, oturumda başka bir katman açıldıysa açılmaz, sesli görüşme sürerken açılmaz.
  const offerInfo = offer.info;
  const autoWanted = Boolean(
    native &&
      offerInfo &&
      !offer.open &&
      autoRef.current &&
      !autoShownRef.current &&
      trialOfferPathAllowed(pathname) &&
      readFlag(ONBOARDING_DONE_KEY) &&
      !readFlag(trialOfferSeenKey(offerInfo.userId)) &&
      !(typeof document !== "undefined" && document.documentElement.classList.contains("cx-call-open")),
  );
  const autoLayer = useAutoLayer("trial_offer", autoWanted, closeTrialOffer);
  useEffect(() => {
    if (!autoLayer.granted || !offerInfo || autoShownRef.current) return;
    autoShownRef.current = true;
    writeFlag(trialOfferSeenKey(offerInfo.userId));
    openTrialOffer("signup");
  }, [autoLayer.granted, offerInfo]);
  const releaseAutoLayer = autoLayer.release;
  useEffect(() => {
    if (autoShownRef.current && !offer.open) releaseAutoLayer();
  }, [offer.open, releaseAutoLayer]);

  useEffect(() => {
    if (!offer.open || Screen) return;
    let cancelled = false;
    void import("@/components/billing/trial-offer-screen").then((module) => {
      if (!cancelled) setScreen(() => module.TrialOfferScreen);
    });
    return () => {
      cancelled = true;
    };
  }, [offer.open, Screen]);

  async function finish(operation: Promise<boolean>) {
    if (await operation) {
      setTrialOfferInfo(null);
      closeTrialOffer();
    }
  }

  const info = offer.info;
  if (!native || !offer.open || !info || !Screen) return null;
  return (
    <Screen
      priceKurus={info.priceKurus}
      storePrice={info.storePrice}
      days={info.days}
      start={new Date()}
      balance={wallet.summary?.totalCredits ?? null}
      busy={!!buying}
      pending={pending ? (pending.transactionId && pending.productId === info.productId &&
        pending.kind === "subscription" ? "retry" : "unknown") : undefined}
      restoring={restoring}
      onStart={() => void finish(buy(info.productId, "subscription", { priceString: info.storePrice, trial: true }))}
      onContinue={closeTrialOffer}
      onRestore={() => void finish(restore())}
      onClose={closeTrialOffer}
    />
  );
}
