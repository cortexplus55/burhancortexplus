"use client";

import { useEffect, useState } from "react";
import { ACTIVATION_REQUEST_TIMEOUT_MS } from "@/lib/payments/activation";

type Query = { scope: "link"; token: string } | { scope: "order"; token: string; siparis: string };
type Result = "paid" | "unverified" | "slow";

/** Veli siparişini, öğrenci paylaştığı bağlantıyı izler. Eski isteğin sonucu yeni ekrana taşınmaz. */
export function useParentPaymentStatus(query: Query | null, intervalMs: number, windowMs?: number) {
  const body = query && JSON.stringify(query);
  const [result, setResult] = useState<{ body: string; state: Result } | null>(null);

  useEffect(() => {
    if (!body) return;
    let stopped = false;
    let controller: AbortController | undefined;
    let next: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      stopped = true;
      clearTimeout(deadline);
      clearTimeout(next);
      clearTimeout(timeout);
      controller?.abort();
    };
    const finish = (state: Result) => {
      if (stopped) return;
      stop();
      setResult({ body, state });
    };
    const deadline = windowMs ? setTimeout(() => finish("slow"), windowMs) : undefined;

    async function tick() {
      if (stopped) return;
      controller = new AbortController();
      timeout = setTimeout(() => controller?.abort(), ACTIVATION_REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch("/api/billing/parent-link/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          referrerPolicy: "no-referrer",
          body,
          signal: controller.signal,
        });
        if (res.status === 400 || res.status === 404 || res.status === 410) return finish("unverified");
        if (res.ok && (await res.json())?.paid === true && !controller.signal.aborted) return finish("paid");
      } catch {
        // Geçici bağlantı sorununda sıradaki yoklama dener.
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) next = setTimeout(() => void tick(), intervalMs);
    }
    void tick();
    return stop;
  }, [body, intervalMs, windowMs]);

  if (!body) return "unverified";
  return result?.body === body ? result.state : "waiting";
}
