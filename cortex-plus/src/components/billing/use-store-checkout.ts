"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { restoreAccountPurchases, restoreMessage, type RestoreOutcome } from "@/lib/billing/store-billing";
import { refreshCredits } from "@/lib/credits/wallet-store";
import {
  buyStoreProduct, ensureStorePurchases, restoreStorePurchases, STORE_PURCHASE_COPY,
  type StorePurchaseKind,
} from "@/lib/platform/native-purchases";

type Order = { userId: string; productId: string; kind: StorePurchaseKind; transactionId: string | null };
type Confirmation = "credits" | "subscription" | "trial" | "refunded" | "pending";
const POLL_MS = 2500;
const TRIES = 8;

// Bildirim gecikirse bakiye ya da önceki abonelik yeni siparişi doğrulayamaz.
async function confirm(order: Order, signal: AbortSignal): Promise<Confirmation> {
  const { productId, transactionId, kind } = order;
  if (!transactionId) return "pending";
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (signal.aborted) break;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const started = Date.now();
    const timeout = setTimeout(abort, POLL_MS);
    try {
      const response = await fetch("/api/payments/store-status", {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, transactionId }),
      });
      if ([400, 401, 403, 404, 429].includes(response.status)) break;
      const state = response.ok ? (await response.json())?.state : null;
      if (state === "refunded") return state;
      if (kind === "consumable" ? state === "credits" : state === "trial" || state === "subscription") return state;
    } catch {
      // Geçici bir ağ hatası yeni bir satın alma başlatmaz.
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
    if (attempt + 1 < TRIES && !signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, Math.max(0, POLL_MS - (Date.now() - started))));
    }
  }
  return "pending";
}

async function restorePlan(apiKey: string | null, userId: string | null): Promise<RestoreOutcome> {
  if (apiKey && userId) {
    if (!(await ensureStorePurchases(apiKey, userId))) return { kind: "failed" };
    const restored = await restoreStorePurchases();
    if (restored === "empty") return { kind: "none" };
    if (!restored) return { kind: "failed" };
  }
  // Satış kapalıyken yalnızca hesabın mevcut durumunu bildir.
  return restoreAccountPurchases();
}

// Abonelik, deneme ve Ek Kredi aynı denetimi kullanır. İşlem kimliği ekrandan ayrılınca silinir.
export function useStoreCheckout(apiKey: string | null, userId: string | null) {
  const router = useRouter();
  const lock = useRef<AbortController | null>(null);
  const [active, setActive] = useState<{ userId: string | null; productId: string | null } | null>(null);
  const buying = active?.userId === userId ? active.productId : null;
  const restoring = active?.userId === userId && active.productId === null;
  const [waiting, setWaiting] = useState<Order | null>(null);
  const pending = waiting?.userId === userId ? waiting : null;
  useEffect(() => () => {
    lock.current?.abort();
    lock.current = null;
  }, [userId]);

  async function buy(productId: string, kind: StorePurchaseKind): Promise<boolean> {
    if (!apiKey || !userId || lock.current || (pending && pending.productId !== productId)) return false;
    const task = new AbortController();
    lock.current = task;
    setActive({ userId, productId });
    try {
      let order = pending;
      if (!order) {
        const ready = await ensureStorePurchases(apiKey, userId);
        if (task.signal.aborted) return false;
        const outcome = ready ? await buyStoreProduct(productId, kind) : "unavailable";
        if (task.signal.aborted) return false;
        if (typeof outcome === "string") {
          if (outcome === "cancelled") toast(STORE_PURCHASE_COPY.cancelled);
          else toast.error(outcome === "unavailable" ? STORE_PURCHASE_COPY.unavailable : STORE_PURCHASE_COPY.failed);
          return false;
        }
        order = { productId, kind, userId, transactionId: outcome.transactionId };
      }
      toast(STORE_PURCHASE_COPY.processing);
      const state = await confirm(order, task.signal);
      if (task.signal.aborted) return false;
      setWaiting(state === "pending" ? order : null);
      if (state === "pending") {
        toast(order.transactionId ? STORE_PURCHASE_COPY.pending : "Mağaza işlem numarası alınamadı.");
        return false;
      }
      if (state === "refunded") {
        toast("Bu işlem iade edilmiş.");
        return false;
      }
      toast.success(state === "credits" ? STORE_PURCHASE_COPY.creditsDone :
        state === "trial" ? STORE_PURCHASE_COPY.trialDone : STORE_PURCHASE_COPY.subscriptionDone);
      void refreshCredits({ force: true });
      router.refresh();
      return true;
    } finally {
      if (lock.current === task) {
        lock.current = null;
        setActive(null);
      }
    }
  }

  async function restore(): Promise<boolean> {
    if (lock.current) return false;
    const task = new AbortController();
    lock.current = task;
    setActive({ userId, productId: null });
    try {
      const result = await restorePlan(apiKey, userId);
      if (task.signal.aborted) return false;
      const message = restoreMessage(result);
      if (result.kind === "failed") toast.error(message);
      else if (result.kind === "active") toast.success(message);
      else toast(message);
      if (result.kind === "active") {
        void refreshCredits({ force: true });
        router.refresh();
        return true;
      }
      return false;
    } finally {
      if (lock.current === task) {
        lock.current = null;
        setActive(null);
      }
    }
  }
  return { buy, restore, buying, restoring, pending };
}
