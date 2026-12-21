"use client";

import { cortexDevice, nativePluginHasMethod } from "@/lib/platform/native-device";
import { isNativeApp } from "@/lib/platform/native";
import { normalizeWidgetPayload } from "@/lib/mobile/widget";

/**
 * Ana ekran widget'ının verisi (L-6, 11 Aralık 2026). Uygulama açılışta, öne gelince ve bir etkinlik bitince
 * `/api/app/widget`'tan okur ve yerel tarafa yazar; widget ağa çıkmaz. Oturum yoksa (401) ve çıkışta yerel veri
 * silinir, widget "Cortex Plus'ı aç" der. Eklentiyi taşımayan eski uygulama sürümünde çağrı sessizce atlanır.
 * Hiçbir zaman atmaz.
 */

/** Aynı veri art arda istenmesin (öne gelişler sık): zorlanmayan eşitleme en çok dakikada bir. */
export const WIDGET_SYNC_MIN_GAP_MS = 60_000;

let lastSyncAt = 0;
let session = 0;
let inFlight: Promise<void> | null = null;
/** Eşitleme sürerken zorlanan istek gelirse (etkinlik o an bitti) bittikten sonra bir kez daha okunur. */
let rerun = false;

async function widgetDevice() {
  if (!isNativeApp() || !nativePluginHasMethod("setWidgetData")) return null;
  const device = await cortexDevice();
  return device?.setWidgetData && device.clearWidgetData ? device : null;
}

/** Widget'ın yerel verisini siler (çıkış, oturum düşmesi). */
export async function clearWidget(): Promise<void> {
  session += 1;
  rerun = false;
  try {
    const device = await widgetDevice();
    await device?.clearWidgetData?.();
  } catch {
    /* widget süs: düşerse uygulama etkilenmez */
  }
  lastSyncAt = 0;
}

/** Widget'ı tazeler. `force` (açılış, etkinlik sonu) dakika aralığını beklemez. */
export function syncWidget(options: { force?: boolean; now?: number } = {}): Promise<void> {
  const now = options.now ?? Date.now();
  if (inFlight) {
    if (options.force) rerun = true;
    return inFlight;
  }
  if (!options.force && now - lastSyncAt < WIDGET_SYNC_MIN_GAP_MS) return Promise.resolve();
  const startedIn = session;
  inFlight = (async () => {
    try {
      const device = await widgetDevice();
      if (!device || session !== startedIn) return;
      lastSyncAt = now;
      const response = await fetch("/api/app/widget", { cache: "no-store", credentials: "same-origin" });
      if (session !== startedIn) return;
      if (response.status === 401) {
        await device.clearWidgetData?.();
        return;
      }
      if (!response.ok) return;
      const payload = normalizeWidgetPayload(await response.json());
      if (session === startedIn && payload) await device.setWidgetData?.(payload);
    } catch {
      /* ağ yoksa widget son veriyle kalır */
    } finally {
      inFlight = null;
      if (rerun) {
        rerun = false;
        void syncWidget({ force: true });
      }
    }
  })();
  return inFlight;
}

/** Testler için. */
export function resetWidgetSyncForTests(): void {
  lastSyncAt = 0;
  inFlight = null;
  rerun = false;
}
