import "server-only";
import * as Sentry from "@sentry/nextjs";

/*
  Paylaşımlı sayaç (Upstash Redis) yokken uyarı (G9, 17 Aralık 2026). Hız sınırı canlıda bellek yedeğine düşünce her
  sunucu örneği ayrı sayar ve sınır fiilen gevşer; pahalı uç reddedildiğinde ya da kesici açıldığında Sentry'ye uyarı
  düşer. Aynı tür uyarı süreç başına 5 dakikada bir (Sentry kotası dolmasın).
*/

const lastSent = new Map<string, number>();
export const RATE_LIMIT_ALERT_INTERVAL_MS = 5 * 60_000;

export function reportRateLimitDegraded(kind: "expensive_rejected" | "memory_fallback", scope: string | null, now = Date.now()): boolean {
  const key = `${kind}:${scope ?? ""}`;
  const previous = lastSent.get(key);
  if (previous !== undefined && now - previous < RATE_LIMIT_ALERT_INTERVAL_MS) return false;
  lastSent.set(key, now);
  console.warn("rate_limit_degraded", { kind, scope });
  try {
    Sentry.captureMessage("rate_limit_degraded", { level: "warning", tags: { area: "rate_limit", kind, ...(scope ? { scope } : {}) } });
  } catch {
    /* uyarı isteği durdurmaz */
  }
  return true;
}

export function resetRateLimitAlertsForTest(): void {
  lastSent.clear();
}
