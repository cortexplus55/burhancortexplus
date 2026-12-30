"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Ses ve titreşim tercihi (5 Aralık 2026, ürün sahibinin kararı: oyunlaştırma). Ses ve titreşim varsayılan AÇIK;
 * Ayarlar → "Ses ve titreşim"den kapatılır (kütüphane, sessiz ortam). Tercih yalnız bu cihazda (`localStorage`);
 * okunamazsa varsayılan. Değişiklik aynı sekmedeki bütün bileşenlere ve öbür sekmelere hemen yansır.
 *
 * Faz 4A'nın `components/arena/feedback-prefs.ts`i (varsayılan kapalı) yalnız geliştirici galerisinde; ürün bunu okur.
 */

export const FEEDBACK_PREFS_KEY = "cp:ses-titresim";
const CHANGE_EVENT = "cp:ses-titresim-degisti";

export type FeedbackPrefs = { sound: boolean; haptics: boolean; celebrations?: boolean };
export const DEFAULT_FEEDBACK_PREFS: FeedbackPrefs = { sound: true, haptics: true };

let cached: { raw: string | null; value: FeedbackPrefs } | null = null;

function parse(raw: string | null): FeedbackPrefs {
  if (!raw) return DEFAULT_FEEDBACK_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<FeedbackPrefs>;
    return {
      ...(parsed.celebrations === false ? { celebrations: false } : {}),
      sound: typeof parsed.sound === "boolean" ? parsed.sound : DEFAULT_FEEDBACK_PREFS.sound,
      haptics: typeof parsed.haptics === "boolean" ? parsed.haptics : DEFAULT_FEEDBACK_PREFS.haptics,
    };
  } catch {
    return DEFAULT_FEEDBACK_PREFS;
  }
}

/** Geçerli tercih. Sunucuda ve depolama kapalıysa varsayılan. Aynı kayıt için aynı nesne (useSyncExternalStore). */
export function readFeedbackPrefs(): FeedbackPrefs {
  if (typeof window === "undefined") return DEFAULT_FEEDBACK_PREFS;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(FEEDBACK_PREFS_KEY);
  } catch {
    raw = null;
  }
  if (cached && cached.raw === raw) return cached.value;
  cached = { raw, value: parse(raw) };
  return cached.value;
}

export function writeFeedbackPrefs(next: Partial<FeedbackPrefs>): FeedbackPrefs {
  const value = { ...readFeedbackPrefs(), ...next };
  const raw = JSON.stringify(value);
  try {
    window.localStorage.setItem(FEEDBACK_PREFS_KEY, raw);
    cached = { raw, value };
  } catch {
    // Depolama kapalı: tercih bu sayfa açıkken bellekte kalır.
    cached = { raw: null, value };
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return value;
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === FEEDBACK_PREFS_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const serverSnapshot = () => DEFAULT_FEEDBACK_PREFS;

/** Ayarlar satırı ve sesi çalan yerler için: tercih + güncelleyici. */
export function useFeedbackPrefs(): [FeedbackPrefs, (next: Partial<FeedbackPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, readFeedbackPrefs, serverSnapshot);
  const update = useCallback((next: Partial<FeedbackPrefs>) => {
    writeFeedbackPrefs(next);
  }, []);
  return [prefs, update];
}
