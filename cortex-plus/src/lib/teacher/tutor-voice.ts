"use client";

import { readTeacherCharacterMirror } from "@/lib/teacher/character-client";
import { splitForFastStart } from "@/lib/speech/tutor-speech-lines";

/*
  Öğretmen sohbetinin sesi, tarayıcı tarafı (öğretmen v3, 21 Kasım 2026, ürün sahibi: "robot ses yok, doğal Türkçe
  öğretmen sesi"). Yanıt metni sunucuya gider (`POST /api/tutor/tts`); sunucu akademik simgeleri Türkçe okunuşa çevirip
  öğretmen üslubunda seslendirir. Tarayıcının kendi sesi (speechSynthesis) bu yolda hiç kullanılmaz.

  - Hızlı başlangıç: ilk cümleler ayrı istenir, ses ilk parça gelir gelmez başlar; kalanı aynı anda istenir.
  - Yeniden dinleme: aynı metnin ses parçaları bu sayfada bellekte durur, ikinci basışta istek atılmadan çalar (sunucuda
    da önbellek var: aynı cümle ücretlenmez).
  - Tek ses öğesi paylaşılır: yenisi başlayınca eskisi durur. iOS Safari'de ses ancak bir dokunuşla "açılmış" öğeden
    çalar; anahtara ve gönderime dokunuşta `primeTutorVoice` öğeyi sessizce açar.
*/

export type TutorVoiceProblem = "premium_required" | "insufficient_credits" | "unavailable";
type Part = { url: string; durationMs: number };

const ENDPOINT = "/api/tutor/tts";
/** 44 baytlık boş WAV: öğeyi bir dokunuşta açmak için. */
let silentUrl: string | null = null;
const EMPTY_WAV_BASE64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
const MEMORY_LIMIT = 24;

// Sunucu imzalı bağlantıları 60 dakika geçerli. Uzun açık kalan derste süre dolmadan yenile.
const CACHE_MS = 50 * 60 * 1000;
const memory = new Map<string, { parts: Part[]; expires: number }>();
let element: HTMLAudioElement | null = null;
let active: AbortController | null = null;

function audioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!element) {
    element = new Audio();
    element.preload = "auto";
  }
  return element;
}

/** Dokunuş anında çağrılır: paylaşılan ses öğesini sessizce açar (iOS'ta kendiliğinden okuma için). */
export function primeTutorVoice(): void {
  const audio = audioElement();
  if (active || !audio || !audio.paused) return;
  try {
    // media-src allows local blobs. Keep one URL for the shared player and
    // start synchronously while this tap still authorizes playback on iOS.
    if (!silentUrl) {
      const bytes = Uint8Array.from(atob(EMPTY_WAV_BASE64), (char) => char.charCodeAt(0));
      silentUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    }
    audio.src = silentUrl;
    void audio.play().catch(() => undefined);
  } catch {
    // Açılamazsa ilk ses dokunuşla çalar.
  }
}

/** Çalan sesi durdurur (yeni mesaj, sayfadan çıkış, ikinci 🔊). */
export function stopTutorVoice(): void {
  active?.abort();
  active = null;
  if (element) {
    element.onended = null;
    element.onerror = null;
    element.pause();
  }
}

function remember(text: string, parts: Part[]) {
  if (memory.size >= MEMORY_LIMIT) memory.delete(memory.keys().next().value as string);
  memory.set(text, { parts, expires: Date.now() + CACHE_MS });
}

async function fetchParts(text: string, signal: AbortSignal): Promise<Part[] | TutorVoiceProblem> {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = (await response.json().catch(() => null)) as { parts?: Part[]; code?: string } | null;
    if (response.ok && Array.isArray(data?.parts) && data.parts.length &&
        data.parts.every((part) => typeof part?.url === "string" && part.url.trim())) return data.parts;
    const code = data?.code;
    // Merkezi Kredi (3 Aralık 2026): 402 = kredi yetmiyor (INSUFFICIENT_CREDITS); sesin Plus kilidi yok.
    if (response.status === 402 && (code === "INSUFFICIENT_CREDITS" || code === "insufficient_credits")) return "insufficient_credits";
    if (response.status === 402) return "premium_required";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Okuma yarım kaldığında başarı bildirme. Önceki oynatıcının geç gelen olaylarını yok say. */
export function playTutorVoice(
  text: string,
  handlers: { onStart?: () => void; onEnd: () => void; onProblem: (problem: TutorVoiceProblem) => void; singleRequest?: boolean },
): () => void {
  stopTutorVoice();
  const audio = audioElement();
  const clean = text.trim();
  if (!audio || !clean) {
    handlers.onProblem("unavailable");
    return () => undefined;
  }

  const controller = new AbortController();
  active = controller;
  const current = () => active === controller;
  const key = readTeacherCharacterMirror() + "|" + clean;
  const queue: Part[] = [];
  let playing = false;
  let started = false;
  let tailDone = false;
  let tailProblem: TutorVoiceProblem | undefined;

  const finish = (problem?: TutorVoiceProblem) => {
    if (!current()) return;
    stopTutorVoice();
    if (problem) {
      memory.delete(key);
      handlers.onProblem(problem);
    } else {
      handlers.onEnd();
    }
  };

  const playNext = () => {
    if (!current() || playing) return;
    const next = queue.shift();
    if (!next) {
      if (tailDone) finish(tailProblem);
      return;
    }
    playing = true;
    if (!started) {
      started = true;
      handlers.onStart?.();
      if (!current()) return;
    }
    // Aynı parça hem error/ended hem Promise sonucu üretebilir. Yalnız ilk bildirim geçerli.
    let settled = false;
    const settle = (failed: boolean) => {
      if (settled || !current()) return;
      settled = true;
      playing = false;
      if (failed) finish("unavailable");
      else playNext();
    };
    audio.onended = () => settle(false);
    audio.onerror = () => settle(true);
    try {
      audio.src = next.url;
      void audio.play().catch(() => settle(true));
    } catch {
      settle(true);
    }
  };

  const cached = memory.get(key);
  if (cached && cached.expires > Date.now()) {
    tailDone = true;
    queue.push(...cached.parts);
    playNext();
  } else {
    const [head, tail] = handlers.singleRequest ? [clean, ""] : splitForFastStart(clean);
    const firstRequest = fetchParts(head || clean, controller.signal);
    const tailRequest = tail ? fetchParts(tail, controller.signal) : Promise.resolve([] as Part[]);
    void firstRequest.then(async (first) => {
      if (!current()) return;
      if (typeof first === "string") return finish(first);
      queue.push(...first);
      playNext();
      const rest = await tailRequest;
      if (!current()) return;
      tailDone = true;
      if (typeof rest === "string") {
        // Başlangıç oynasın, sonrasında eksik kalan yanıt için uyarı ver.
        tailProblem = rest;
      } else {
        queue.push(...rest);
        remember(key, [...first, ...rest]);
      }
      playNext();
    });
  }

  return () => finish();
}

/** Test kancası: bellekteki parçaları ve oturumu sıfırlar. */
export function resetTutorVoiceForTests(): void {
  memory.clear();
  stopTutorVoice();
  element = null;
  if (silentUrl) URL.revokeObjectURL(silentUrl);
  silentUrl = null;
}
