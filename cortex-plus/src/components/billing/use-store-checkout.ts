"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { restoreAccountPurchases, restoreMessage, type RestoreOutcome } from "@/lib/billing/store-billing";
import { isNativeApp } from "@/lib/platform/native";
import {
  attemptClosed, claimAttempt, closeAttempt, finishStoreIntent, loadStoreIntent, loadStoreReturn,
  pendingAttempt, saveStoreIntent, storeReturnPath,
} from "@/lib/billing/pending-store";
import { GO_PASS } from "@/lib/billing/store-products";
import { refreshCredits } from "@/lib/credits/wallet-store";
import {
  buyStoreProduct, ensureStorePurchases, recoverStoreTransaction, restoreStorePurchases, STORE_PURCHASE_COPY,
  type StorePurchaseKind,
} from "@/lib/platform/native-purchases";

type Order = { attemptId?: string; startedAt?: number; userId: string; productId: string; kind: StorePurchaseKind; transactionId: string | null; returnTo: string | null };
type Confirmation = "pass" | "credits" | "subscription" | "trial" | "refunded" | "pending";
const POLL_MS = 2500;
const TRIES = 8;

// Bildirim gecikirse bakiye ya da önceki abonelik yeni siparişi doğrulayamaz.
async function confirm(order: Order, signal: AbortSignal, attempts = TRIES): Promise<Confirmation> {
  const { productId, transactionId, kind } = order;
  if (!transactionId) return "pending";
  for (let attempt = 0; attempt < attempts; attempt++) {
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
      if (kind === "pass" && state === "pass") return state;
      if (kind === "consumable" && state === "credits") return state;
      if (kind === "subscription" && (state === "trial" || state === "subscription")) return state;
    } catch {
      // Geçici bir ağ hatası yeni bir satın alma başlatmaz.
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
    if (attempt + 1 < attempts && !signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, Math.max(0, POLL_MS - (Date.now() - started))));
    }
  }
  return "pending";
}

async function restorePlan(apiKey: string | null, userId: string | null, signal: AbortSignal): Promise<RestoreOutcome> {
  if (apiKey && userId) {
    if (!(await ensureStorePurchases(apiKey, userId))) return { kind: "failed" };
    const restored = await restoreStorePurchases();
    if (restored === "empty") return { kind: "none" };
    if (!restored || signal.aborted) return { kind: "failed" };
    if (typeof restored === "object") {
      const state = await confirm({
        productId: GO_PASS.productId, kind: "pass", transactionId: restored.passTransaction, userId, returnTo: null,
      }, signal, 1);
      if (state === "pass") return { kind: "active", plan: "Go" };
      return state === "refunded" ? { kind: "none" } : { kind: "failed" };
    }
  }
  // Satış kapalıyken yalnızca hesabın mevcut durumunu bildir.
  return restoreAccountPurchases();
}

// Deneme teklifi ve mağaza aynı kullanıcı için tek işlem paylaşır. Ekran değişse de
// işlem bu sayfanın belleğinde kalır. Fişi cihaza yazma, sunucuda oturumlar arasında paylaşma.
type Checkout = { buying: string | null; restoring: boolean; pending: Order | null };
const idle: Checkout = { buying: null, restoring: false, pending: null };
const sessions = new Map<string | null, Checkout>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function current(userId: string | null) {
  if (!userId || typeof window === "undefined") return idle;
  const active = sessions.get(userId);
  if (active) return active;
  const intent = loadStoreIntent(userId);
  if (!intent) return idle;
  const resumed = { ...idle, pending: { ...intent, userId, transactionId: null } };
  sessions.set(userId, resumed);
  return resumed;
}

function update(userId: string | null, checkout: Checkout) {
  if (checkout.buying || checkout.restoring || checkout.pending) sessions.set(userId, checkout);
  else sessions.delete(userId);
  for (const notify of listeners) notify();
}

export function useStoreCheckout(apiKey: string | null, userId: string | null, returnTo: string | null = null) {
  const router = useRouter();
  const lock = useRef<AbortController | null>(null);
  const checkout = useSyncExternalStore(subscribe, () => current(userId), () => idle);
  const { buying, restoring, pending } = checkout;
  const [readUser, setReadUser] = useState<string | null>(null);
  const checking = useSyncExternalStore(subscribe, () =>
    !!apiKey && !!userId && readUser !== userId && (!pending || !!pending.attemptId && !pending.transactionId) && !buying &&
    typeof indexedDB !== "undefined" && isNativeApp(), () => false);
  const savedReturn = useSyncExternalStore(subscribe, () => userId ? loadStoreReturn(userId) : null, () => null);
  function clearReturn() {
    if (userId && savedReturn && loadStoreReturn(userId) === savedReturn) {
      saveStoreIntent(userId, null);
      for (const notify of listeners) notify();
    }
  }
  // Eski bir "Tekrar kontrol et" olayı, başka ekranda sonuçlanan işlemden sonra satın alma başlatamaz.
  function occupied() {
    return checking || checkout !== current(userId) || !!buying || restoring;
  }
  useEffect(() => () => {
    lock.current?.abort();
    lock.current = null;
  }, [userId]);

  useEffect(() => {
    if (!userId || !checking) return;
    let disposed = false;
    void pendingAttempt(userId).then(async intent => {
      if (disposed || current(userId) !== checkout) return;
      if (!intent) {
        if (pending?.attemptId && await attemptClosed(userId, pending.attemptId) &&
            !disposed && current(userId) === checkout) {
          saveStoreIntent(userId, null);
          update(userId, idle);
        }
        return;
      }
      if (pending?.attemptId === intent.attemptId) return;
      saveStoreIntent(userId, intent);
      update(userId, { ...idle, pending: { ...intent, userId, transactionId: null } });
    }).catch(() => { /* Alım öncesinde aynı kontrol zorunlu. */ })
      .finally(() => { if (!disposed) setReadUser(userId); });
    return () => { disposed = true; };
  }, [userId, checking, checkout, pending]);

  async function buy(productId: string, kind: StorePurchaseKind): Promise<boolean> {
    if (!apiKey || !userId || occupied()) return false;
    if (pending && (pending.productId !== productId || pending.kind !== kind || (!pending.transactionId && !pending.startedAt))) return false;
    const task = new AbortController();
    lock.current = task;
    update(userId, { ...checkout, buying: productId });
    let order = pending;
    let confirmedReturn: string | null = null;
    let attemptId = pending?.attemptId;
    try {
      if (!order && isNativeApp()) {
        try {
          const claim = await claimAttempt(userId, { productId, kind, returnTo, startedAt: Date.now() });
          attemptId = claim.intent.attemptId;
          if (!claim.created) {
            // Başka sekme veya ani kapanış. İlk dokunuş da ikinci bir alım açamaz.
            order = { ...claim.intent, userId, transactionId: null };
          }
          if (saveStoreIntent(userId, claim.intent) === false) throw new Error("Depolama kapalı.");
          if (order && (order.productId !== productId || order.kind !== kind)) return false;
        } catch {
          toast.error("Siparişi güvenle kaydedemedik. Ödeme başlatılmadı. Cihazın depolama iznini kontrol et.");
          return false;
        }
      }
      if (task.signal.aborted) return false;
      if (!order) {
        const ready = await ensureStorePurchases(apiKey, userId);
        if (task.signal.aborted) return false;
        // Mağaza çağrısındaki beklenmedik kesilmeyi kesin ret sayıp kaydı silme.
        const outcome = ready ? await buyStoreProduct(productId, kind).catch(() => ({ transactionId: null })) : "unavailable";
        if (typeof outcome === "string") {
          if (task.signal.aborted) return false;
          if (outcome === "cancelled" || outcome === "owned") toast(STORE_PURCHASE_COPY[outcome]);
          else toast.error(STORE_PURCHASE_COPY[outcome]);
          return false;
        }
        // Kapanmış ekranın mesajını bastır ama mağazanın sonradan döndürdüğü işlemi koru.
        order = { productId, kind, userId, attemptId, transactionId: outcome.transactionId, returnTo: storeReturnPath(returnTo),
          startedAt: loadStoreIntent(userId)?.startedAt };
        if (task.signal.aborted) return false;
      } else if (!order.transactionId && order.startedAt) {
        const ready = await ensureStorePurchases(apiKey, userId);
        if (!ready || task.signal.aborted) return false;
        const transactionId = await recoverStoreTransaction(userId, productId, kind, order.startedAt);
        if (task.signal.aborted) return false;
        if (!transactionId) {
          toast("Mağazada doğrulanabilir bir işlem henüz bulunamadı. Ödemeyi tekrarlama.");
          return false;
        }
        order = { ...order, transactionId };
      }
      toast(STORE_PURCHASE_COPY.processing);
      const state = await confirm(order, task.signal);
      if (task.signal.aborted) return false;
      if (state === "pending") {
        toast(order.transactionId ? STORE_PURCHASE_COPY.pending : "Mağaza işlem numarası alınamadı.");
        return false;
      }
      if (state !== "refunded") confirmedReturn = order.returnTo;
      order = null;
      if (state === "refunded") {
        toast("Bu işlem iade edilmiş.");
        return false;
      }
      toast.success(state === "pass" ? STORE_PURCHASE_COPY.passDone : state === "credits" ? STORE_PURCHASE_COPY.creditsDone :
        state === "trial" ? STORE_PURCHASE_COPY.trialDone : STORE_PURCHASE_COPY.subscriptionDone);
      void refreshCredits({ force: true });
      router.refresh();
      return true;
    } finally {
      if (lock.current === task) lock.current = null;
      if (!order && (!attemptId || await closeAttempt(userId, attemptId).catch(() => false))) {
        finishStoreIntent(userId, confirmedReturn);
      }
      update(userId, { ...idle, pending: order });
    }
  }

  async function restore(): Promise<boolean> {
    if (occupied()) return false;
    const task = new AbortController();
    lock.current = task;
    update(userId, { ...checkout, restoring: true });
    try {
      const result = await restorePlan(apiKey, userId, task.signal);
      if (task.signal.aborted) return false;
      const message = restoreMessage(result);
      if (result.kind === "failed") toast.error(message);
      else if (result.kind === "active" && pending) toast(message + " Bekleyen siparişin henüz doğrulanmadı.");
      else if (result.kind === "active") toast.success(message);
      else toast(message);
      if (result.kind === "active") {
        void refreshCredits({ force: true });
        router.refresh();
        return !pending;
      }
      return false;
    } finally {
      if (lock.current === task) lock.current = null;
      update(userId, checkout);
    }
  }
  return { buy, restore, buying, restoring: restoring || checking, pending, savedReturn, clearReturn };
}
