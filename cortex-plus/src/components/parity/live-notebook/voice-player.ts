import { readLearningPrefs } from "@/lib/client/learning-prefs-store";
import { pickVoiceFor } from "@/lib/learning/studio-speech";

/** Offset, motora aynen verilen metindeki UTF-16 konumudur. */
export type VoiceChunk = { text: string; cues: { offset: number; unit: number }[] };
export type VoiceRate = 1 | 1.25 | 1.5 | 0.75;
type VoiceEvents = {
  onPhrase: (index: number) => void;
  onWord: (unit: number) => void;
  onPhraseEnd: () => void;
  onEnd: () => void;
  onError: (reason: string) => void;
};

// Bazı Android motorları yerel ayarı tr_TR, bazıları tr-TR olarak bildirir.
export function isLocalTurkishVoice(voice: SpeechSynthesisVoice) {
  return voice.localService && /^tr(?:[-_]|$)/i.test(voice.lang);
}

/**
 * Yalnız yerel Türkçe ses. Tek saat cihazın konuşma olaylarıdır. Kelime olayı
 * vermeyen cihazda cümle izlenir. Süre sınırları yalnız arızayı bildirir.
 */
export function createVoicePlayer(chunks: VoiceChunk[], events: VoiceEvents) {
  let state: "idle" | "running" | "paused" | "done" = "idle";
  let synth: SpeechSynthesis;
  let voice: SpeechSynthesisVoice | undefined;
  let rate: VoiceRate = 1;
  let index = 0;
  let offset = 0;
  let current: SpeechSynthesisUtterance | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: (() => void) | undefined;
  let releasedAt = -Infinity;

  function clearWait() {
    clearTimeout(timer);
    if (waiting) synth.removeEventListener("voiceschanged", waiting);
    waiting = undefined;
  }

  function release(cancel: boolean) {
    clearWait();
    const own = current;
    current = null;
    if (!own) return;
    releasedAt = Date.now();
    own.onstart = own.onboundary = own.onend = own.onerror = null;
    // cancel() tüm sekmenin kuyruğunu etkiler. Yalnız kendi isteğimiz sürerken kullan.
    if (cancel) {
      try { synth.cancel(); } catch { /* Geciken olaylar artık geçersiz. */ }
    }
  }

  function fail(reason: string, cancel = false) {
    if (state !== "running") return;
    state = "done";
    release(cancel);
    events.onError(reason);
  }

  function speak(retry = 0) {
    if (state !== "running" || !voice) return;
    const chunk = chunks[index];
    const base = offset;
    if (!chunk?.text.slice(base).trim()) return fail("empty");
    try {
      // WebView, end veya cancel sonrasında speaking değerini geç sıfırlayabilir.
      // Yalnız kendi son sesimizin hemen ardından bekle. Başka sesi iptal etme.
      if (synth.speaking && !synth.pending && !synth.paused &&
        retry < 9 && Date.now() - releasedAt < 250) {
        timer = setTimeout(() => speak(retry + 1), retry ? 32 : 0);
        return;
      }
      if (synth.speaking || synth.pending || synth.paused) return fail("busy");
      const utterance = new SpeechSynthesisUtterance(chunk.text.slice(base));
      utterance.voice = voice;
      utterance.lang = voice.lang.replace(/_/g, "-");
      utterance.rate = rate;
      let started = false;
      let last = -1;
      let cue = -1;
      let lastUnit = -1;
      current = utterance;
      utterance.onstart = () => {
        if (current !== utterance || started) return;
        started = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (current === utterance) fail("stalled", true);
        }, 90_000);
        events.onPhrase(index);
      };
      utterance.onboundary = ({ name, charIndex }) => {
        if (current !== utterance || !started || name !== "word") return;
        if (!Number.isInteger(charIndex) || charIndex <= last || charIndex >= utterance.text.length) return;
        const at = base + charIndex;
        if (/\s/u.test(chunk.text[at])) return;
        // Bir formül birden fazla sözcük olarak okunabilir. Kalem aynı atomda kalır.
        while (cue + 1 < chunk.cues.length && chunk.cues[cue + 1].offset <= at) cue++;
        if (cue < 0) return;
        last = charIndex;
        // Bazı cihazlar sözcüğün ortasından bir indeks yollar. Yeniden
        // başlatırken vurguyu veya formülü ortadan bölme.
        offset = chunk.cues[cue].offset;
        const unit = chunk.cues[cue].unit;
        if (unit === lastUnit) return;
        lastUnit = unit;
        events.onWord(unit);
      };
      utterance.onerror = (event) => {
        if (current === utterance) fail(event.error || "failed");
      };
      utterance.onend = () => {
        if (current !== utterance) return;
        if (!started) return fail("no-start");
        release(false);
        offset = 0;
        index++;
        if (index < chunks.length) {
          events.onPhraseEnd();
          return speak();
        }
        state = "done";
        events.onEnd();
      };
      timer = setTimeout(() => {
        if (current === utterance && !started) fail("no-start", true);
      }, 8_000);
      synth.speak(utterance);
    } catch {
      fail("failed");
    }
  }

  function begin() {
    state = "running";
    if (typeof window === "undefined" || typeof SpeechSynthesisUtterance === "undefined") return fail("unsupported");
    try {
      synth = window.speechSynthesis;
      if (!synth) return fail("unsupported");
      if (voice) return speak();
      const select = () => {
        const local = synth.getVoices().filter(isLocalTurkishVoice);
        voice = local[pickVoiceFor(local, readLearningPrefs().voice)];
      };
      select();
      if (voice) return speak();
      // Bazı cihazlarda önce yalnız uzak sesler döner.
      const ready = () => {
        if (waiting !== ready) return;
        try {
          select();
          if (!voice) return;
          clearWait();
          speak();
        } catch { fail("failed"); }
      };
      waiting = ready;
      synth.addEventListener("voiceschanged", ready);
      timer = setTimeout(() => {
        ready();
        if (waiting === ready) fail("no-local-turkish");
      }, 1_200);
    } catch { fail("failed"); }
  }

  return {
    start() { if (state === "idle") begin(); },
    pause() {
      if (state !== "running") return;
      state = "paused";
      // pause()/resume() desteği değişken. Tamamlanmamış sözcüğü yeniden oku.
      release(true);
    },
    resume() { if (state === "paused") begin(); },
    setRate(next: VoiceRate) { rate = next; },
    stop() {
      state = "done";
      release(true);
    },
  };
}
