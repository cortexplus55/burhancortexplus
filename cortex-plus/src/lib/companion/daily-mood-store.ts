import { istanbulDay } from "@/lib/istanbul-day";
import { parseDailyMood, readDailyMoodCache, type DailyMood } from "@/lib/companion/daily-mood";

/*
  Profil panelindeki "Bugünkü ruh hali" satırının anlık değeri (30 Kasım 2026, canlı doğrulama). Panel açılınca satır
  ilk karede "Seçilmedi · Seç" yazıp sunucu cevabıyla "Stresli · Değiştir"e dönüyordu (yanıp sönme). Değer artık
  çizimden ÖNCE bilinir:
  - bu sekmede bugün öğrenilen değer (sunucudan ya da seçimden; panel tekrar açılınca istek beklenmez),
  - yoksa bu tarayıcının günlük kaydı (`cp:gunluk-ruh-hali`; baloncuk ve satır yazar),
  - ikisi de yoksa "unknown": satır sessiz bir yer tutucu çizer, "Seçilmedi" yazmaz; sunucu cevabı gelince yerleşir.
  Sunucuda ve hidrasyonda "unknown" (uyuşmazlık yok). Saf; tarayıcı API'si yalnız çağrılınca okunur.
*/
export type DailyMoodView = DailyMood | "none" | "unknown";

let known: { day: string; view: DailyMood | "none" } | null = null;
const listeners = new Set<() => void>();

function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function dailyMoodSnapshot(now = new Date()): DailyMoodView {
  if (known && known.day === istanbulDay(now)) return known.view;
  const cache = readDailyMoodCache(localStore(), now);
  if (cache && cache.mood !== "skip") return cache.mood;
  return "unknown";
}

export function dailyMoodServerSnapshot(): DailyMoodView {
  return "unknown";
}

export function subscribeDailyMood(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = () => listener();
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** Bugünün değeri öğrenildi (seçim, baloncuk ya da sunucu cevabı): bütün satırlar hemen günceller. */
export function rememberDailyMood(view: DailyMood | "none", now = new Date()): void {
  known = { day: istanbulDay(now), view };
  for (const listener of [...listeners]) listener();
}

/**
 * Sunucunun cevabı: kayıt varsa o; yoksa bu tarayıcı bugün bir seçim yazmışsa (istek düşmüş olabilir) o kalır,
 * değilse "none" (bugün seçilmedi).
 */
export function settleDailyMoodFromServer(value: unknown, now = new Date()): DailyMood | "none" {
  const server = parseDailyMood(value);
  if (server) return server;
  const cache = readDailyMoodCache(localStore(), now);
  return cache && cache.mood !== "skip" ? cache.mood : "none";
}

/** Testler için: sekme belleğini boşaltır. */
export function resetDailyMoodMemory(): void {
  known = null;
}
