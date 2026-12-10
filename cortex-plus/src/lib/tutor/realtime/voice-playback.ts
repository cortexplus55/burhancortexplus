/*
  Cümle cümle ses kuyruğu (4 Aralık 2026, yazı tabanlı ses motoru). Sunucu cümlelerin sesini paralel üretir, sırasız
  gelebilir; kuyruk sırayı korur (0, 1, 2 …): sıradaki cümlenin sesi gelmeden sonrakini çalmaz. Sesi üç denemede
  üretilemeyen cümle atlanır (`onSkip`: metni sessiz görünür). Bekleme cümlesi ("Bir bakayım.") sıraya girmez, boşta
  hemen çalar.

  `clear()` (araya girme, Durdur): çalan ses o an kesilir, bekleyenler atılır; eski seslerin geç gelen olayları yok
  sayılır (dönem sayacı). Saf: çalma işi `PlaybackSink`'e verilir (tarayıcıda tek HTMLAudioElement, testte sahte).
*/

export type AudioClip = { data: Uint8Array; mime: string };

export type PlaybackHandlers = {
  /** Çalmaya başladı; süre biliniyorsa (ms, hız dahil). */
  onStart: (durationMs: number | null) => void;
  onEnd: () => void;
  onError: () => void;
};

export type PlaybackSink = {
  play: (clip: AudioClip, rate: number, handlers: PlaybackHandlers) => () => void;
  /** Çalan sesi olduğu yerde bekletir / sürdürür (yoksa kuyruk yalnız yeni cümle başlatmaz). */
  pause?: () => void;
  resume?: () => void;
};

export type QueueEvents = {
  onStart: (key: string, durationMs: number | null) => void;
  onEnd: (key: string) => void;
  /** Sesi olmayan cümle sırası geldi: metni beklemeden gösterilir. */
  onSkip: (key: string) => void;
  /** Çalacak bir şey kalmadı (sıradaki cümle henüz gelmedi ya da cevap bitti). */
  onIdle: () => void;
};

type Entry = { key: string; clip: AudioClip | null };

export const FILLER_KEY = "filler";

export class SentenceAudioQueue {
  private entries = new Map<number, Entry>();
  private next = 0;
  private filler: AudioClip | null = null;
  private stop: (() => void) | null = null;
  private current: string | null = null;
  private epoch = 0;
  private rate = 1;
  private held = false;

  constructor(
    private readonly sink: PlaybackSink,
    private readonly events: QueueEvents,
  ) {}

  get playing(): boolean {
    return this.current !== null;
  }

  get playingKey(): string | null {
    return this.current;
  }

  /** Yeni cevap: sıra 0'dan başlar (önceki cevabın sesi zaten bitti ya da kesildi). */
  begin(rate = 1): void {
    this.clear();
    this.rate = rate;
  }

  pushFiller(clip: AudioClip): void {
    if (this.current !== null || this.next > 0 || this.entries.size) return;
    this.filler = clip;
    this.pump();
  }

  /** Cümlenin sesi (ya da `null`: üretilemedi, atlanacak). */
  push(index: number, key: string, clip: AudioClip | null): void {
    if (index < this.next || this.entries.has(index)) return;
    this.entries.set(index, { key, clip });
    this.pump();
  }

  /** Bekletiliyor mu (öğrenci konuşmaya başladı, karar bekleniyor). */
  get onHold(): boolean {
    return this.held;
  }

  /**
   * Bekletme (10 Aralık 2026): çalan ses olduğu yerde durur, gelen cümleler sırada birikir, hiçbir şey atılmaz.
   * `release` ile kaldığı yerden sürer; `clear` bekletmeyi de bitirir.
   */
  hold(): void {
    if (this.held) return;
    this.held = true;
    if (this.current !== null) this.sink.pause?.();
  }

  release(): void {
    if (!this.held) return;
    this.held = false;
    if (this.current !== null) this.sink.resume?.();
    else this.pump();
  }

  /** Çalanı keser, bekleyenleri atar. */
  clear(): void {
    this.held = false;
    this.epoch += 1;
    const stop = this.stop;
    this.stop = null;
    this.current = null;
    this.entries.clear();
    this.filler = null;
    this.next = 0;
    stop?.();
  }

  private pump(): void {
    if (this.current !== null || this.held) return;
    if (this.filler && !this.entries.has(this.next)) {
      const clip = this.filler;
      this.filler = null;
      this.start(FILLER_KEY, clip, false);
      return;
    }
    this.filler = null;
    for (;;) {
      const entry = this.entries.get(this.next);
      if (!entry) {
        this.events.onIdle();
        return;
      }
      if (entry.clip) {
        this.start(entry.key, entry.clip, true);
        return;
      }
      this.entries.delete(this.next);
      this.next += 1;
      this.events.onSkip(entry.key);
    }
  }

  private start(key: string, clip: AudioClip, ordered: boolean): void {
    const epoch = this.epoch;
    this.current = key;
    let settled = false;
    const done = (failed: boolean) => {
      if (settled || epoch !== this.epoch) return;
      settled = true;
      this.current = null;
      this.stop = null;
      if (ordered) {
        this.entries.delete(this.next);
        this.next += 1;
      }
      if (key !== FILLER_KEY) {
        if (failed) this.events.onSkip(key);
        else this.events.onEnd(key);
      }
      this.pump();
    };
    this.stop = this.sink.play(clip, this.rate, {
      onStart: (durationMs) => {
        if (epoch !== this.epoch || settled) return;
        if (key !== FILLER_KEY) this.events.onStart(key, durationMs);
      },
      onEnd: () => done(false),
      onError: () => done(true),
    });
  }
}

/** base64 → bayt dizisi (tarayıcı ve Node). */
export function decodeBase64(value: string): Uint8Array {
  if (typeof atob === "function") {
    const binary = atob(value);
    const out = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
    return out;
  }
  return new Uint8Array(Buffer.from(value, "base64"));
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Tarayıcı: tek ses öğesi (iOS'ta dokunuşla açılır) ve mikrofon işleme için paylaşılan AudioContext                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * 44 baytlık boş WAV: öğeyi bir dokunuşta açmak için. `data:` adresi değil nesne adresi (`blob:`): CSP `media-src`
 * yalnız 'self', blob: ve depoya izin verir; data: adresi sessizce engellenir ve öğe hiç açılmaz.
 */
const SILENT_WAV_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20, 0x10, 0, 0, 0, 1, 0, 1, 0, 0x44,
  0xac, 0, 0, 0x88, 0x58, 1, 0, 2, 0, 0x10, 0, 0x64, 0x61, 0x74, 0x61, 0, 0, 0, 0,
]);

let element: HTMLAudioElement | null = null;
let context: AudioContext | null = null;
let silentUrl: string | null = null;
/** Çalan cümle bekletiliyor: öğe duraklatılmış olsa da üstüne sessiz ses yazılmaz. */
let heldClip = false;

function silentWavUrl(): string {
  if (!silentUrl) silentUrl = URL.createObjectURL(new Blob([SILENT_WAV_BYTES as BlobPart], { type: "audio/wav" }));
  return silentUrl;
}

function audioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!element) {
    element = new Audio();
    element.preload = "auto";
  }
  return element;
}

/** Mikrofon işleme için paylaşılan AudioContext (yoksa oluşturur, askıdaysa uyandırmayı dener). */
export function sharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context || context.state === "closed") {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    try {
      context = Ctor ? new Ctor() : null;
    } catch {
      context = null;
    }
  }
  if (context?.state === "suspended") void context.resume().catch(() => undefined);
  return context;
}

/**
 * Dokunuş anında çağrılır ("Konuş", "Yeniden başla", bas-konuş): ses öğesini sessizce açar ve AudioContext'i uyandırır
 * (iOS Safari ikisini de yalnız dokunuşla başlatır).
 */
export function primeVoiceEngine(): void {
  sharedAudioContext();
  const audio = audioElement();
  if (!audio || !audio.paused || heldClip) return;
  try {
    audio.src = silentWavUrl();
    void audio.play().catch(() => undefined);
  } catch {
    // açılamazsa ilk ses dokunuşla çalar
  }
}

/** Tarayıcının çalıcısı: paylaşılan tek ses öğesi, her cümle bir nesne adresi. */
export function elementSink(): PlaybackSink {
  return {
    pause: () => {
      heldClip = true;
      try {
        audioElement()?.pause();
      } catch {
        // öğe yok ya da çalmıyor
      }
    },
    resume: () => {
      heldClip = false;
      const audio = audioElement();
      if (audio && audio.paused && audio.src) void audio.play().catch(() => undefined);
    },
    play: (clip, rate, handlers) => {
      const audio = audioElement();
      if (!audio) {
        handlers.onError();
        return () => undefined;
      }
      const url = URL.createObjectURL(new Blob([clip.data as BlobPart], { type: clip.mime }));
      let stopped = false;
      let started = false;
      const cleanup = () => {
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
      };
      audio.onplaying = () => {
        if (stopped || started) return;
        started = true;
        const seconds = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
        handlers.onStart(seconds ? (seconds * 1000) / (rate || 1) : null);
      };
      audio.onended = () => {
        if (stopped) return;
        cleanup();
        handlers.onEnd();
      };
      audio.onerror = () => {
        if (stopped) return;
        cleanup();
        handlers.onError();
      };
      audio.src = url;
      audio.playbackRate = rate || 1;
      void audio.play().catch(() => {
        if (stopped) return;
        cleanup();
        handlers.onError();
      });
      return () => {
        stopped = true;
        heldClip = false;
        try {
          audio.pause();
        } catch {
          // durmuş
        }
        cleanup();
      };
    },
  };
}
