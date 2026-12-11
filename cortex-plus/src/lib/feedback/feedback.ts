"use client";

import { isNativeApp, triggerHaptic, type HapticKind } from "@/lib/platform/native";
import { readFeedbackPrefs } from "@/lib/feedback/prefs";

/**
 * Oyunlaştırmanın ses ve titreşimi (5 Aralık 2026). Tek giriş: `feedback(kind)`.
 *
 * Abartısız: sesler tarayıcıda üretilen kısa, yumuşak tonlardır (dosya yok, ağ isteği yok), düşük ses düzeyinde ve
 * yumuşatıcı süzgeçten geçer; en uzunu (seviye atlama) ~0,9 sn. Yanlış cevap tek, alçak ve kısa bir notadır; azar gibi
 * sesler yok. Titreşim uygulamada telefonun dokunsal motorundan, web'de destekleyen tarayıcıda (Android) çok kısa.
 *
 * Kapılar: Ayarlar → "Ses ve titreşim" (varsayılan açık), sekme görünür değilse hiçbir şey, aynı tür 200 ms içinde
 * ikinci kez çalmaz. Asla atmaz: ses ya da titreşim düşerse akış sürer.
 */

export type FeedbackKind = "correct" | "wrong" | "complete" | "goal" | "levelUp" | "thinking";

type Note = { at: number; freq: number; dur: number; gain?: number; type?: OscillatorType };

/** Notalar (sn, Hz). Pentatonik, orta-yüksek pes; hiçbiri sert değil. */
export const FEEDBACK_TONES: Record<FeedbackKind, Note[]> = {
  correct: [
    { at: 0, freq: 659.25, dur: 0.11 },
    { at: 0.08, freq: 880, dur: 0.16 },
  ],
  wrong: [{ at: 0, freq: 233.08, dur: 0.14, gain: 0.6, type: "triangle" }],
  /**
   * Canlı sesli öğretmen (11 Aralık 2026, T-3): öğrencinin sözü bitti, öğretmen düşünüyor. Tek, çok kısa ve yumuşak
   * nota (söz gibi algılanmasın diye kısık; mikrofon yakalayıcısı bu anda sesi yok sayar).
   */
  thinking: [{ at: 0, freq: 587.33, dur: 0.07, gain: 0.35 }],
  complete: [
    { at: 0, freq: 523.25, dur: 0.12 },
    { at: 0.08, freq: 659.25, dur: 0.12 },
    { at: 0.16, freq: 783.99, dur: 0.26 },
  ],
  goal: [
    { at: 0, freq: 523.25, dur: 0.12 },
    { at: 0.08, freq: 659.25, dur: 0.12 },
    { at: 0.16, freq: 783.99, dur: 0.12 },
    { at: 0.24, freq: 1046.5, dur: 0.32 },
  ],
  levelUp: [
    { at: 0, freq: 392, dur: 0.14 },
    { at: 0.1, freq: 523.25, dur: 0.14 },
    { at: 0.2, freq: 659.25, dur: 0.14 },
    { at: 0.3, freq: 783.99, dur: 0.16 },
    { at: 0.42, freq: 1046.5, dur: 0.42 },
    { at: 0.42, freq: 1318.5, dur: 0.42, gain: 0.35 },
  ],
};

const HAPTIC: Record<FeedbackKind, { native: HapticKind; web: number | number[] }> = {
  // Uygulamadaki eski davranış korunur (26 Kasım 2026): doğruda kısa onay, yanlışta uyarı.
  correct: { native: "success", web: 10 },
  wrong: { native: "warning", web: [8, 50, 8] },
  complete: { native: "success", web: 14 },
  goal: { native: "success", web: [12, 60, 12] },
  levelUp: { native: "success", web: [12, 60, 12, 60, 18] },
  // Düşünme anı titreştirmez (yalnız ton); dokunuşla kesmenin titreşimi `triggerHaptic` ile ayrı.
  thinking: { native: "selection", web: 0 },
};

/** Ana ses düzeyi: konuşma sesinin altında kalsın. */
const MASTER_GAIN = 0.07;
const REPEAT_GAP_MS = 200;

let context: AudioContext | null = null;
let master: GainNode | null = null;
const lastAt = new Map<FeedbackKind, number>();

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!context || context.state === "closed") {
    context = new Ctor();
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 3200;
    master = context.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(filter);
    filter.connect(context.destination);
  }
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  return master ? { ctx: context, out: master } : null;
}

function playTone(kind: FeedbackKind): void {
  const sink = audio();
  if (!sink) return;
  const { ctx, out } = sink;
  const start = ctx.currentTime + 0.01;
  for (const note of FEEDBACK_TONES[kind]) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = note.type ?? "sine";
    osc.frequency.value = note.freq;
    const t0 = start + note.at;
    const peak = note.gain ?? 1;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
    osc.connect(amp);
    amp.connect(out);
    osc.start(t0);
    osc.stop(t0 + note.dur + 0.02);
  }
}

function vibrate(kind: FeedbackKind): void {
  if (isNativeApp()) {
    void triggerHaptic(HAPTIC[kind].native);
    return;
  }
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(HAPTIC[kind].web);
  } catch {
    // Titreşim bir süs.
  }
}

/** Sesi ve titreşimi tercihlere göre çalar. Hiçbir zaman atmaz. */
export function feedback(kind: FeedbackKind): void {
  try {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const now = Date.now();
    const last = lastAt.get(kind) ?? 0;
    if (now - last < REPEAT_GAP_MS) return;
    lastAt.set(kind, now);
    const prefs = readFeedbackPrefs();
    if (prefs.sound) playTone(kind);
    if (prefs.haptics && kind !== "thinking") vibrate(kind);
  } catch {
    // Geri bildirim akışı asla durdurmaz.
  }
}

/** Ayarlar'daki "Dene" düğmesi: tercih kapalı olsa da yalnız sesi bir kez çalar. */
export function previewFeedbackSound(): void {
  try {
    playTone("complete");
  } catch {
    // ses yok
  }
}

/** Testler için: zamanlayıcı ve ses bağlamı sıfırlanır. */
export function resetFeedbackForTests(): void {
  lastAt.clear();
  context = null;
  master = null;
}
