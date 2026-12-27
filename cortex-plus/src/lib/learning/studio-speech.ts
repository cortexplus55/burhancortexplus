import { readLearningPrefs } from "@/lib/client/learning-prefs-store";
import type { TutorVoice } from "@/lib/student/learning-prefs";

type StudioSpeechRec = {
  lang: string;
  maxAlternatives?: number;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }>> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

const MALE_HINT = /tolga|kerem|ahmet|cem|erkek|\bmale\b|\bman\b/i;
const FEMALE_HINT = /seda|emel|yelda|filiz|zeynep|elif|kad[ıi]n|female|woman|google t[üu]rk/i;

/**
 * Türkçe seslerden öğrencinin seçtiği cinsiyete uyanı (Ayarlar > Öğretmen
 * sesi, 1 Ekim 2026). Cihaz ses adından anlaşılıyor; uyan yoksa ilk Türkçe ses.
 */
export function pickVoiceFor(
  voices: Pick<SpeechSynthesisVoice, "lang" | "name">[],
  gender: TutorVoice,
): number {
  const turkish = voices
    .map((voice, index) => ({ voice, index }))
    .filter(({ voice }) => voice.lang.toLowerCase().startsWith("tr") || voice.lang.toLowerCase().includes("tr"));
  if (!turkish.length) return -1;
  const hint = gender === "male" ? MALE_HINT : FEMALE_HINT;
  return (turkish.find(({ voice }) => hint.test(voice.name)) ?? turkish[0]).index;
}

export function pickTurkishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  const index = pickVoiceFor(voices, readLearningPrefs().voice);
  return index >= 0 ? voices[index] : null;
}

/**
 * Tarayıcının ses listesi ilk çağrıda boş gelebiliyor.
 *
 * Chrome sesleri sonradan yüklüyor ve `voiceschanged` olayıyla haber veriyor.
 * Beklemezsek Türkçe ses bulunamıyor ve konuşma "dil yok" diye düşüyor.
 * Bazı tarayıcılarda o olay hiç gelmediği için bir üst sınır koyuyoruz.
 */
const localTurkish = (v: SpeechSynthesisVoice) => v.localService && /^tr(?:[-_]|$)/i.test(v.lang);

async function voicesReady(waitForLocal: boolean): Promise<void> {
  const synth = window.speechSynthesis;
  function ready() {
    const voices = synth.getVoices();
    return waitForLocal ? voices.some(localTurkish) : voices.length > 0;
  }
  if (ready() || !synth.addEventListener) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      synth.removeEventListener("voiceschanged", changed);
      resolve();
    };
    function changed() {
      try { if (ready()) finish(); } catch { finish(); }
    }
    // Bazı WebView'lar önce uzak sesleri, sonra yerel sesleri bildirir.
    const timer = window.setTimeout(finish, 1200);
    synth.addEventListener("voiceschanged", changed);
  });
}

// Bazı WebView'ler cancel() çağrısında hiçbir olay göndermiyor, bazısı geç
// bir onend gönderiyor. O anki cümleyi önce geçersiz kıl. Eski olaylar yeni
// oynatıcıyı kapatamaz veya sonraki cümleyi başlatamaz.
const currentSpeech = new WeakMap<SpeechSynthesis, () => void>();
const waitingSpeech = new WeakMap<SpeechSynthesis, symbol>();

/**
 * Metni Türkçe seslendirir.
 *
 * `onEnd` yalnızca konuşma **gerçekten bittiğinde**, `onError` ise
 * seslendirme yapılamadığında çalışıyor. İkisini ayırmak zorundayız:
 * eskiden hata da "bitti" sayılıyordu ve bunun bedeli podcast stüdyosunda
 * ağırdı — öğrenci Oynat'a bastığında beş bölüm arka arkaya "bitti" diye
 * zincirleniyor, ekran hiç ses çıkmadan "Yayın bitti." yazısına atlıyordu.
 * Arıza, başarı gibi görünüyordu.
 */
export function speakTurkish(
  text: string,
  handlers?: {
    localOnly?: boolean;
    /** Aynı okumanın cümlelerinde yalnız ilk seçilen cihaz sesini kullan. */
    localVoice?: { current: SpeechSynthesisVoice | null };
    onQueued?: () => void;
    onInterrupted?: () => void;
    onEnd?: () => void;
    onError?: (reason: string) => void;
    /** Ses listesi gecikirse bitmiş sınav yeniden konuşmasın. */
    cancelled?: () => boolean;
  },
): void {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    handlers?.onError?.("unsupported");
    return;
  }

  const clean = text.replace(/\s+/g, " ").trim().slice(0, 4000);
  if (!clean) {
    if (!handlers?.cancelled?.()) handlers?.onEnd?.();
    return;
  }

  const synth = window.speechSynthesis;
  const request = Symbol();
  waitingSpeech.set(synth, request);
  void voicesReady(!!handlers?.localOnly && !handlers.localVoice?.current).then(() => {
    if (waitingSpeech.get(synth) !== request || window.speechSynthesis !== synth) {
      if (!handlers?.cancelled?.()) handlers?.onInterrupted?.();
      return;
    }
    waitingSpeech.delete(synth);
    if (handlers?.cancelled?.()) return;
    // Android ses listesini cümleler arasında yeniden sıralayabilir ve
    // aynı ses için yeni bir nesne döndürebilir. Kaybolan sesin yerine başka birini seçme.
    const pinned = handlers?.localVoice?.current;
    const voice = handlers?.localOnly
      ? window.speechSynthesis.getVoices().find(v => localTurkish(v) &&
        (!pinned || (v.voiceURI === pinned.voiceURI && v.name === pinned.name && v.lang === pinned.lang)))
      : pickTurkishVoice();
    if (handlers?.localOnly && !voice) {
      handlers.onError?.("no-local-turkish");
      return;
    }
    if (handlers?.localOnly && handlers.localVoice) {
      // Dinle, geç gelen ses listesinden sonra başka bir oynatıcıyı kesmesin.
      // Cümle sonunda WebView "speaking" değerini bir süre daha tutabilir.
      if (currentSpeech.has(synth) || synth.paused || synth.pending || (!pinned && synth.speaking)) {
        handlers.onInterrupted?.();
        return;
      }
    } else stopSpeech();
    if (handlers?.cancelled?.()) return;
    if (handlers?.localOnly && handlers.localVoice && voice) handlers.localVoice.current = voice;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "tr-TR";
    if (voice) utterance.voice = voice;
    utterance.rate = 1;
    function settle() {
      if (currentSpeech.get(synth) !== interrupt) return false;
      currentSpeech.delete(synth);
      return !handlers?.cancelled?.();
    }
    function interrupt() {
      if (settle()) handlers?.onInterrupted?.();
    }
    utterance.onend = () => {
      if (settle()) handlers?.onEnd?.();
    };
    utterance.onerror = (event) => {
      if (event.error === "interrupted" || event.error === "canceled") return interrupt();
      if (settle()) handlers?.onError?.(event.error || "failed");
    };
    currentSpeech.set(synth, interrupt);
    try {
      handlers?.onQueued?.();
      if (currentSpeech.get(synth) === interrupt) synth.speak(utterance);
    } catch {
      if (settle()) handlers?.onError?.("failed");
    }
  }).catch(() => {
    if (!handlers?.cancelled?.()) handlers?.onError?.("failed");
  });
}

export function stopSpeech() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const synth = window.speechSynthesis;
  waitingSpeech.delete(synth);
  try { currentSpeech.get(synth)?.(); } finally { synth.cancel(); }
}

export function createRecognizer(): StudioSpeechRec | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    SpeechRecognition?: new () => StudioSpeechRec;
    webkitSpeechRecognition?: new () => StudioSpeechRec;
  };
  const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = "tr-TR";
  rec.interimResults = true;
  rec.continuous = false;
  return rec;
}
