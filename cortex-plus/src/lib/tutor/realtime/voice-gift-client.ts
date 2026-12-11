"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
  "İlk 2 dakika hediye" rozetinin istemci tarafı (11 Aralık 2026, T-3): hak duruyor mu, sayfa başına bir kez sorulur
  (`GET /api/tutor/voice-gift`, yalnız okur). Cevap gelene kadar ve uç düşerse rozet yok. Hediye görüşmesi bitince
  (`markVoiceGiftUsed`) rozet hemen kalkar.
*/

export const VOICE_GIFT_ENDPOINT = "/api/tutor/voice-gift";

let eligible: boolean | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hakkı sorar (sayfa başına bir kez; düşerse bir sonraki istekte yeniden). */
export function loadVoiceGiftEligibility(fetcher: typeof fetch = (...args) => globalThis.fetch(...args)): Promise<void> {
  if (eligible !== null) return Promise.resolve();
  pending ??= fetcher(VOICE_GIFT_ENDPOINT, { cache: "no-store" })
    .then(async (response) => {
      const data = response.ok ? ((await response.json().catch(() => null)) as { eligible?: unknown } | null) : null;
      eligible = data?.eligible === true;
      emit();
    })
    .catch(() => {
      pending = null;
    });
  return pending;
}

/** Hediye görüşmesi yapıldı: rozet kalkar. */
export function markVoiceGiftUsed(): void {
  eligible = false;
  emit();
}

/** Testler için. */
export function resetVoiceGiftClientForTests(): void {
  eligible = null;
  pending = null;
  emit();
}

/** Hak duruyor mu (bilinmiyorsa false). `enabled` false iken hiç sorulmaz. */
export function useVoiceGiftEligible(enabled: boolean): boolean {
  useEffect(() => {
    if (enabled) void loadVoiceGiftEligibility();
  }, [enabled]);
  return useSyncExternalStore(
    subscribe,
    () => enabled && eligible === true,
    () => false,
  );
}
