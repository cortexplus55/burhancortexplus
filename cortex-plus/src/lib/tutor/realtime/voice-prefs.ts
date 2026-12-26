import {
  REALTIME_DEFAULT_SPEED,
  REALTIME_SPEED_VALUES,
  REALTIME_VOICE,
  REALTIME_VOICE_IDS,
  type RealtimeVoiceId,
} from "@/lib/tutor/realtime/config";

/*
  Canlı sesli öğretmenin ses ayarları (4 Aralık 2026, Burhan): öğretmenin sesi (Kadın Hoca / Erkek Hoca), konuşma hızı
  (Yavaş / Normal / Hızlı) ve Bas-Konuş. Bu tarayıcıda saklanır (profil sütunu yok, göç yok); depolama kapalıysa
  varsayılanlar. Ses yalnız yeni görüşmede değişir (Realtime kuralı), hız ve bas-konuş görüşme sürerken de.
*/

export const VOICE_PREFS_KEY = "cp:sesli-ogretmen:ayarlar";

export type VoicePrefs = { voice: RealtimeVoiceId; speed: number; pushToTalk: boolean };

export const DEFAULT_VOICE_PREFS: VoicePrefs = { voice: REALTIME_VOICE, speed: REALTIME_DEFAULT_SPEED, pushToTalk: true };

/** Turun konuşma hızı: yalnız seçeneklerden biri (0.9 / 1 / 1.15) TTS isteğine birebir gider; değilse normal. */
export function normalizeTurnSpeed(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return REALTIME_SPEED_VALUES.find((option) => Math.abs(option - number) < 0.001) ?? REALTIME_DEFAULT_SPEED;
}

/** Saklanan metin → ayar; bozuk ya da bilinmeyen değer varsayılana düşer. */
export function parseVoicePrefs(raw: string | null | undefined): VoicePrefs {
  if (!raw) return { ...DEFAULT_VOICE_PREFS };
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof VoicePrefs | "micMode", unknown>> | null;
    if (!value || typeof value !== "object") return { ...DEFAULT_VOICE_PREFS };
    const voice = REALTIME_VOICE_IDS.find((id) => id === value.voice) ?? DEFAULT_VOICE_PREFS.voice;
    const speed =
      typeof value.speed === "number" && REALTIME_SPEED_VALUES.includes(value.speed) ? value.speed : DEFAULT_VOICE_PREFS.speed;
    // Eski sürüm, öğrenci sadece sesi değiştirse bile pushToTalk:false yazıyordu.
    // O değer sürekli dinleme izni sayılmaz. Yalnız yeni, açık tercih mikrofonu serbest bırakır.
    const handsFree = value.micMode === "hands-free" && value.pushToTalk === false;
    return { voice, speed, pushToTalk: !handsFree };
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

export function readVoicePrefs(): VoicePrefs {
  try {
    return parseVoicePrefs(window.localStorage.getItem(VOICE_PREFS_KEY));
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

export function writeVoicePrefs(prefs: VoicePrefs): void {
  try {
    window.localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify({ ...prefs, micMode: prefs.pushToTalk ? "press" : "hands-free" }));
  } catch {
    // depolama kapalı: ayar bu görüşmede geçerli kalır
  }
}
