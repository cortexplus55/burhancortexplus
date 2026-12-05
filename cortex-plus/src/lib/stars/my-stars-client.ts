"use client";

import { toMyStars, type MyStars } from "@/lib/stars/view";

/**
 * Öğrencinin yıldızları (`/api/stars?only=me`), tarayıcıda tek istekte. Üst çubuktaki yıldız düğmesi ve kutlama
 * katmanı aynı anda isteyince (kazanç olayı ikisini birden uyandırır) tek istek gider; 1,5 sn içindeki ikinci çağrı
 * aynı cevabı alır. Düşerse null: düğme sayısız, kutlama sessiz kalır.
 */

const REUSE_MS = 1_500;
let inflight: { at: number; promise: Promise<MyStars | null> } | null = null;

export function fetchMyStars(): Promise<MyStars | null> {
  const now = Date.now();
  if (inflight && now - inflight.at < REUSE_MS) return inflight.promise;
  const promise = (async () => {
    try {
      const res = await fetch("/api/stars?only=me", { cache: "no-store" });
      if (!res.ok) return null;
      const body = (await res.json()) as { me: unknown };
      return toMyStars(body.me);
    } catch {
      return null;
    }
  })();
  inflight = { at: now, promise };
  return promise;
}

/** Testler için. */
export function resetMyStarsCacheForTests(): void {
  inflight = null;
}
