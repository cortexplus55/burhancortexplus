import { getNativePlatform, isNativeApp } from "@/lib/platform/native";
import type { MobileConfig } from "@/lib/platform/mobile-config";

/**
 * `/api/mobile/config`'in uygulamadaki okuyucusu (4 Aralık 2026). Açılışta bir kez sorulur, sonuç sayfa ömrünce
 * paylaşılır (güncelleme kapısı, giriş düğmeleri, abonelik ekranı aynı cevabı okur); `force` yeniden sorar.
 * Web'de ve sunucu cevap vermezse `null`: o zaman her şey bugünkü varsayılanda kalır.
 */

let pending: Promise<MobileConfig | null> | null = null;

/** Uygulamanın sürümü ("1.0.3"); okunamazsa null. */
export async function nativeAppVersion(): Promise<string | null> {
  try {
    const { App } = await import("@capacitor/app");
    return (await App.getInfo()).version;
  } catch {
    return null;
  }
}

async function fetchConfig(): Promise<MobileConfig | null> {
  const platform = getNativePlatform();
  if (platform === "web") return null;
  const version = await nativeAppVersion();
  const query = new URLSearchParams({ platform });
  if (version) query.set("version", version);
  try {
    const response = await fetch(`/api/mobile/config?${query.toString()}`, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as MobileConfig;
  } catch {
    return null;
  }
}

export function loadMobileConfig(force = false): Promise<MobileConfig | null> {
  if (!isNativeApp()) return Promise.resolve(null);
  if (!pending || force) {
    pending = fetchConfig().then((config) => {
      // Okunamadıysa bir sonraki çağıran yeniden denesin.
      if (!config) pending = null;
      return config;
    });
  }
  return pending;
}

/** Yalnız testler için. */
export function resetMobileConfigForTests(): void {
  pending = null;
}
