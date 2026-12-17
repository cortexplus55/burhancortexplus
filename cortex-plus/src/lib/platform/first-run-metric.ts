import { FIRST_RUN_METRIC_STEPS, type FirstRunMetricStep } from "@/lib/platform/first-run";
import { getNativePlatform, isNativeApp } from "@/lib/platform/native";
import { nativeAppVersion } from "@/lib/platform/mobile-config-client";

/**
 * İlk açılış hunisinin istemcisi (10 Aralık 2026, L-1). Yalnız uygulamada; her adıma bu açılışta ilk girişte bir kez
 * gönderilir. Beklemez, atmaz, hiçbir şey saklamaz (çerez, cihaz deposu, kimlik yok): tekrar gönderimi yalnız bu sayfa
 * ömrünce bellekteki küme önler.
 */

export const FIRST_RUN_METRIC_URL = "/api/app/first-run-metric";

const sent = new Set<FirstRunMetricStep>();

export function reportFirstRunStep(step: FirstRunMetricStep): void {
  if (!isNativeApp() || sent.has(step) || !FIRST_RUN_METRIC_STEPS.includes(step)) return;
  sent.add(step);
  const platform = getNativePlatform();
  if (platform === "web") return;
  void (async () => {
    try {
      const appVersion = await nativeAppVersion();
      await fetch(FIRST_RUN_METRIC_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ step, platform, appVersion }),
        credentials: "omit",
        keepalive: true,
        cache: "no-store",
      });
    } catch {
      // Ölçüm düşerse akış etkilenmez.
    }
  })();
}

const webSent = new Set<"welcome" | "save">();

/**
 * U1 (17 Aralık 2026): web kayıt sihirbazının huni adımı (açıldı = "welcome", hesap adımı = "save"). Yalnız tarayıcıda
 * (uygulamada ilk açılış akışı sayar); L-1 kuralı aynen: çerez ve cihaz deposu yok, tekrar yalnız bellekteki kümeyle
 * önlenir. Sunucu web sayımını genel `ui.v2.ilkdeneyim` bayrağı açıkken yazar.
 */
export function reportWebSignupStep(step: "welcome" | "save"): void {
  if (typeof window === "undefined" || isNativeApp() || webSent.has(step)) return;
  webSent.add(step);
  void fetch(FIRST_RUN_METRIC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ step, platform: "web" }),
    credentials: "omit",
    keepalive: true,
    cache: "no-store",
  }).catch(() => undefined);
}

/** Yalnız testler: bellekteki kümeyi boşaltır. */
export function resetFirstRunMetricForTests(): void {
  sent.clear();
  webSent.clear();
}
