"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { restoreAccountPurchases, restoreMessage } from "@/lib/billing/store-billing";
import { offersStoreTrial, trialOfferPathAllowed, trialOfferSeenKey } from "@/lib/billing/store-trial";
import {
  closeTrialOffer,
  openTrialOffer,
  setTrialOfferInfo,
  useTrialOffer,
  type TrialOfferInfo,
} from "@/lib/billing/trial-offer-store";
import { refreshCredits, useCreditWallet } from "@/lib/credits/wallet-store";
import {
  STORE_PURCHASE_COPY,
  buyStoreProduct,
  ensureStorePurchases,
  restoreStorePurchases,
  storeTrialDays,
} from "@/lib/platform/native-purchases";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { useAutoLayer } from "@/lib/ui/use-auto-layer";
import type { TrialOfferScreen as TrialOfferScreenType } from "@/components/billing/trial-offer-screen";

/**
 * Deneme teklifinin kabuktaki tek ev sahibi (11 Aralık 2026, L-2). Yalnız uygulamada çalışır:
 *  1. Sunucuya sorar (`/api/app/trial-offer`: satın alma açık mı, hesap uygun mu, fiyat).
 *  2. Mağazaya sorar (`storeTrialDays`): deneme bu hesaba gerçekten sunuluyor ve süresi bizim yazdığımızla aynı mı.
 *  3. İkisi de evetse teklif "var" olur ("Yetersiz Kredi" penceresi düğme gösterir). Hesap yeniyse ve bu cihazda daha önce
 *     gösterilmediyse, ana sekmelerden birinde, açık bir pencere yokken bir kez kendiliğinden açılır; gösterilince işaret
 *     yazılır (reddedene bir daha kendiliğinden çıkmaz).
 * Ekran ilk açılışta düz `import()` ile yüklenir (Suspense yok); web paketine yük bindirmez.
 */

const ACTIVATION_POLL_MS = 2500;
const ACTIVATION_TRIES = 8;
const ONBOARDING_DONE_KEY = "cp.native.onboarding.done";

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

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
  const router = useRouter();
  const offer = useTrialOffer();
  const wallet = useCreditWallet();
  const autoRef = useRef(false);
  const autoShownRef = useRef(false);
  const [Screen, setScreen] = useState<ComponentType<Parameters<typeof TrialOfferScreenType>[0]> | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/app/trial-offer", { cache: "no-store" }).catch(() => null);
      const body = (response?.ok ? await response.json().catch(() => null) : null) as OfferBody | null;
      const base = body?.offer;
      if (cancelled || !base || !body?.apiKey || !body.userId) return;
      if (!(await ensureStorePurchases(body.apiKey, body.userId))) return;
      const days = await storeTrialDays(base.productId);
      if (cancelled || !offersStoreTrial(days)) return;
      const info: TrialOfferInfo = { ...base, apiKey: body.apiKey, userId: body.userId };
      autoRef.current = body.auto === true;
      setTrialOfferInfo(info);
    })();
    return () => {
      cancelled = true;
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

  async function start(info: TrialOfferInfo) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await ensureStorePurchases(info.apiKey, info.userId))) {
        toast.error(STORE_PURCHASE_COPY.unavailable);
        return;
      }
      const outcome = await buyStoreProduct(info.productId, "subscription");
      if (outcome === "cancelled") {
        toast(STORE_PURCHASE_COPY.cancelled);
        return;
      }
      if (outcome !== "purchased") {
        toast.error(outcome === "unavailable" ? STORE_PURCHASE_COPY.unavailable : STORE_PURCHASE_COPY.failed);
        return;
      }
      toast(STORE_PURCHASE_COPY.processing);
      for (let attempt = 0; attempt < ACTIVATION_TRIES; attempt += 1) {
        await wait(ACTIVATION_POLL_MS);
        const status = await restoreAccountPurchases();
        if (status.kind === "active") {
          toast.success(STORE_PURCHASE_COPY.trialDone);
          await refreshCredits({ force: true });
          setTrialOfferInfo(null);
          closeTrialOffer();
          router.refresh();
          return;
        }
      }
      toast(STORE_PURCHASE_COPY.pending);
      closeTrialOffer();
    } finally {
      setBusy(false);
    }
  }

  async function restore(info: TrialOfferInfo) {
    if (restoring) return;
    setRestoring(true);
    try {
      if (await ensureStorePurchases(info.apiKey, info.userId)) await restoreStorePurchases();
      const outcome = await restoreAccountPurchases();
      if (outcome.kind === "failed") toast.error(restoreMessage(outcome));
      else toast.success(restoreMessage(outcome));
      if (outcome.kind === "active") {
        setTrialOfferInfo(null);
        closeTrialOffer();
        router.refresh();
      }
    } finally {
      setRestoring(false);
    }
  }

  const info = offer.info;
  if (!native || !offer.open || !info || !Screen) return null;
  return (
    <Screen
      priceKurus={info.priceKurus}
      days={info.days}
      start={new Date()}
      balance={wallet.summary?.totalCredits ?? null}
      busy={busy}
      restoring={restoring}
      onStart={() => void start(info)}
      onContinue={closeTrialOffer}
      onRestore={() => void restore(info)}
      onClose={closeTrialOffer}
    />
  );
}
