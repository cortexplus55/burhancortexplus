/*
  Cümle cümle ses kuyruğu (4 Aralık 2026, yazı tabanlı ses motoru). Sunucu cümlelerin sesini paralel üretir, sırasız
  gelebilir; kuyruk sırayı korur (0, 1, 2 …): sıradaki cümlenin sesi gelmeden sonrakini çalmaz. Sesi üç denemede
  üretilemeyen cümle atlanır (`onSkip`: metni sessiz görünür). Bekleme cümlesi ("Bir bakayım.") sıraya girmez, boşta
  hemen çalar.

  `clear()` (araya girme, Durdur): çalan ses o an kesilir, bekleyenler atılır; eski seslerin geç gelen olayları yok
  sayılır (dönem sayacı). Saf: çalma işi `PlaybackSink`'e verilir (tarayıcıda tek HTMLAudioElement, testte sahte).
*/

import { VoiceOutputLevel } from "./voice-level";
import { encodeWav } from "./voice-vad";

export type AudioClip = { data: Uint8Array; mime: string };

/** Akışlı sesin örnek hızı (sunucu Realtime'ın ham PCM'ini olduğu gibi gönderir). */
export const STREAM_PCM_RATE = 24_000;

/**
 * Akışlı cümle sesi (11 Aralık 2026, T-3): parçalar geldikçe eklenir, sunucunun bitiş işaretiyle kapanır. Çalıcı
 * parçaları alır (`take`) ve değişikliği dinler (`listen`).
 */
export class PcmStream {
  constructor(readonly sampleRate: number = STREAM_PCM_RATE) {}
  private parts: Int16Array[] = [];
  // Yalnızca şu anki öğretmen cümlesi. İkinci kopya veya kalıcı ses kaydı yok.
  private played: Int16Array[] | null = null;
  private listener: (() => void) | null = null;
  ended = false;
  failed = false;
  /** Gelen toplam örnek sayısı (ölçüm ve süre için). */
  samples = 0;

  push(part: Int16Array): void {
    if (this.ended || !part.length) return;
    this.parts.push(part);
    this.samples += part.length;
    if (this.samples > this.sampleRate * 30) this.played = null;
    this.listener?.();
  }

  end(failed = false): void {
    if (this.ended) return;
    this.failed = failed;
    this.ended = true;
    this.listener?.();
  }

  retainForReplay(): void {
    if (this.samples <= this.sampleRate * 30) this.played = [];
  }

  forgetReplay(): void {
    this.played = null;
  }

  get replayable(): boolean {
    return !this.failed && this.samples > 0 && this.played !== null;
  }

  /** Aynı akışı geri sar. İndirme sürüyorsa sonraki paketler de aynı kuyruğa gelmeli. */
  rewind(): void {
    if (!this.played) return;
    this.parts = this.played.concat(this.parts);
    this.played = null;
  }

  take(): Int16Array[] {
    const out = this.parts;
    if (this.played) for (const part of out) this.played.push(part);
    this.parts = [];
    return out;
  }

  /** İlk ses kaynağı başlatılamazsa WAV yedeği aynı örnekleri kullanır. */
  pending(): readonly Int16Array[] {
    return this.parts;
  }

  listen(listener: (() => void) | null): void {
    this.listener = listener;
  }
}

/** base64 ham PCM (16 bit, küçük uçlu) → örnekler. */
export function pcm16FromBase64(value: string): Int16Array {
  const bytes = decodeBase64(value);
  const count = Math.floor(bytes.length / 2);
  const out = new Int16Array(count);
  for (let index = 0; index < count; index += 1) {
    const low = bytes[index * 2]!;
    const high = bytes[index * 2 + 1]!;
    const value16 = (high << 8) | low;
    out[index] = value16 >= 0x8000 ? value16 - 0x10000 : value16;
  }
  return out;
}

export type PlaybackHandlers = {
  onBuffering?: (waiting: boolean) => void;
  /** Çalmaya başladı; süre biliniyorsa (ms, hız dahil). */
  onStart: (durationMs: number | null) => void;
  onEnd: () => void;
  onError: () => void;
};

export type PlaybackSink = {
  play: (clip: AudioClip, rate: number, handlers: PlaybackHandlers) => () => void;
  /**
   * Akışlı cümle sesi (11 Aralık 2026): ilk parça gelince çalmaya başlar, akış bitip son parça çalınınca `onEnd`.
   * Olmayan çalıcıda (testler, Web Audio'suz ortam) akış istenmez.
   */
  playStream?: (stream: PcmStream, handlers: PlaybackHandlers, rate?: number) => () => void;
  /** Çalan sesi olduğu yerde bekletir / sürdürür (yoksa kuyruk yalnız yeni cümle başlatmaz). */
  pause?: () => void;
  resume?: () => void;
};

export type QueueEvents = {
  onBuffering?: () => void;
  onStart: (key: string, durationMs: number | null) => void;
  onEnd: (key: string) => void;
  /** Sesi olmayan cümle sırası geldi: metni beklemeden gösterilir. */
  onSkip: (key: string) => void;
  /** Çalacak bir şey kalmadı (sıradaki cümle henüz gelmedi ya da cevap bitti). */
  onIdle: () => void;
};

type Entry = { key: string; clip: AudioClip | null; stream?: PcmStream };

export const FILLER_KEY = "filler";

export class SentenceAudioQueue {
  private entries = new Map<number, Entry>();
  private next = 0;
  private filler: AudioClip | null = null;
  private stop: (() => void) | null = null;
  private current: string | null = null;
  private repeating = false;
  private waiting = false;
  private epoch = 0;
  private rate = 1;
  private held = false;
  private last: { key: string; clip: AudioClip | PcmStream; ordered: boolean } | null = null;

  constructor(
    private readonly sink: PlaybackSink,
    private readonly events: QueueEvents,
  ) {}

  get playing(): boolean {
    return this.current !== null;
  }

  get replaying(): boolean {
    return this.repeating;
  }

  get buffering(): boolean {
    return this.waiting;
  }

  get playingKey(): string | null {
    return this.current;
  }

  /** Yeni cevap: sıra 0'dan başlar (önceki cevabın sesi zaten bitti ya da kesildi). */
  begin(rate = 1, keepLast = false): void {
    const last = !this.playing && keepLast ? this.last : null;
    if (last) this.last = null;
    this.clear();
    this.rate = rate;
    this.last = last;
  }

  get canReplay(): boolean {
    if (!this.last || (this.current && this.current !== this.last.key)) return false;
    const { clip } = this.last;
    return clip instanceof PcmStream ? clip.replayable && (clip.ended || this.current === this.last.key) : clip.data.length > 0;
  }

  setRate(rate: number): void {
    this.rate = rate;
  }

  /** Çalan cümleyi baştan al, sonrakilerin sırasını ve sesini koru.
   * Bitmiş cümlenin tekrarı sıradaki cümlenin numarasını tüketmez. */
  replay(): boolean {
    if (!this.canReplay || !this.last) return false;
    const { key, clip, ordered } = this.last;
    const replace = this.current === key && ordered;
    this.epoch++;
    this.stop?.();
    this.stop = null;
    this.held = false;
    if (clip instanceof PcmStream) clip.rewind();
    this.start(key, clip, replace, true);
    return true;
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

  /** Akışlı cümle: ilk parçası geldi; sırası gelince parçalar geldikçe çalar. */
  pushStream(index: number, key: string, stream: PcmStream): void {
    if (index < this.next || this.entries.has(index)) return;
    this.entries.set(index, { key, clip: null, stream });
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

  private forgetLast(): void {
    if (this.last?.clip instanceof PcmStream) this.last.clip.forgetReplay();
    this.last = null;
  }

  /** Çalanı keser, bekleyenleri atar. */
  clear(): void {
    this.forgetLast();
    this.held = false;
    this.epoch += 1;
    const stop = this.stop;
    this.stop = null;
    this.current = null;
    this.repeating = false;
    this.waiting = false;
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
      if (entry.stream && this.sink.playStream) {
        this.start(entry.key, entry.stream, true);
        return;
      }
      if (entry.clip) {
        this.start(entry.key, entry.clip, true);
        return;
      }
      this.entries.delete(this.next);
      this.next += 1;
      this.forgetLast();
      this.events.onSkip(entry.key);
    }
  }

  private start(key: string, clip: AudioClip | PcmStream, ordered: boolean, replay = false): void {
    const epoch = this.epoch;
    this.waiting = false;
    this.repeating = replay;
    this.current = key;
    this.forgetLast();
    if (clip instanceof PcmStream) clip.retainForReplay();
    this.last = key !== FILLER_KEY && (clip instanceof PcmStream || clip.data.byteLength <= 3_000_000)
      ? { key, clip, ordered } : null;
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
      if (failed) this.forgetLast();
      if (key !== FILLER_KEY) {
        if (failed) this.events.onSkip(key);
        else this.events.onEnd(key);
      }
      // End handlers wake the clock synchronously. Keep the replay free until
      // the queue has advanced to the next sentence or settled back to idle.
      this.pump();
      if (this.current === null) this.repeating = false;
    };
    const handlers: PlaybackHandlers = {
      onBuffering: waiting => {
        if (epoch !== this.epoch || settled || this.waiting === waiting) return;
        this.waiting = waiting;
        this.events.onBuffering?.();
      },
      onStart: (durationMs) => {
        if (epoch !== this.epoch || settled) return;
        if (key !== FILLER_KEY) this.events.onStart(key, durationMs);
      },
      onEnd: () => done(false),
      onError: () => done(true),
    };
    // Eşzamanlı hata sırasında bir sonraki cümle başlamış olabilir.
    const stop = clip instanceof PcmStream ? this.sink.playStream!(clip, handlers, this.rate) : this.sink.play(clip, this.rate, handlers);
    if (settled) return;
    if (epoch === this.epoch) this.stop = stop;
    else stop();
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

let element: HTMLAudioElement | null = null;
let context: AudioContext | null = null;
let silentUrl: string | null = null;
/** Çalan cümle bekletiliyor: öğe duraklatılmış olsa da üstüne sessiz ses yazılmaz. */
let heldClip = false;

function silentWavUrl(): string {
  if (!silentUrl) {
    // Boş WAV başlığını bazı telefonlar oynatamaz. İlk dokunuşta 40 ms
    // sessizlik çal. CSP ses için blob: adreslerine izin veriyor.
    const silence = encodeWav([new Float32Array(640)], 16_000);
    silentUrl = URL.createObjectURL(new Blob([silence as BlobPart], { type: "audio/wav" }));
  }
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
  // Akışlı sesin bağlamı da dokunuşla uyanır (iOS).
  if (streamPlaybackSupported()) {
    const stream = streamContext();
    if (stream && stream.state !== "running" && !streamHeld) void stream.resume().catch(() => undefined);
  }
  const audio = audioElement();
  // A call can pause the element without a user hold. Keep its source and position.
  if (!audio || !audio.paused || heldClip || audio.onplaying) return;
  try {
    audio.src = silentWavUrl();
    void audio.play().catch(() => undefined);
  } catch {
    // açılamazsa ilk ses dokunuşla çalar
  }
}

let playbackContext: AudioContext | null = null;

/**
 * Akışlı sesin çalındığı ayrı AudioContext: mikrofonun bağlamından ayrı, çünkü bekletmede (öğrenci konuşmaya başladı)
 * çalan ses `suspend` ile durur ve mikrofon işleme sürmeli.
 */
function streamContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!playbackContext || playbackContext.state === "closed") {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    try {
      playbackContext = Ctor ? new Ctor() : null;
    } catch {
      playbackContext = null;
    }
  }
  return playbackContext;
}

/**
 * Akışlı ses bu tarayıcıda çalınabilir mi: Web Audio (AudioContext, AudioBuffer kaynağı). iOS WKWebView ve Safari
 * Web Audio'yu destekler; bağlam ilk dokunuşta (`primeVoiceEngine`) uyandırılır. Yoksa bugünkü yol (bütün cümle sesi).
 */
export function streamPlaybackSupported(): boolean {
  if (typeof window === "undefined") return false;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return typeof Ctor === "function";
}

/** Akış çalınırken bekletme: bağlam askıya alınır (yalnız bu sesin bağlamı). */
let streamHeld = false;

type Controls = Pick<PlaybackSink, "pause" | "resume">;

// Bazı WebView'lar mikrofon bağlamını açar, ikinci bağlamı reddeder. Mikrofonu
// duraklatmadan, eldeki cümleyi tek WAV olarak çal. Sunucudan tekrar ses isteme.
function bufferedPlayback(stream: PcmStream, handlers: PlaybackHandlers, controls: Controls, media: PlaybackSink, rate = 1): () => void {
  if (!audioElement()) {
    handlers.onError();
    return () => undefined;
  }
  let held = false;
  let stop: (() => void) | undefined;
  const detach = () => {
    stream.listen(null);
    controls.pause = controls.resume = undefined;
  };
  const flush = () => {
    if (!stream.ended || held) return;
    detach();
    if (stream.failed || !stream.samples) return handlers.onError();
    const level = new VoiceOutputLevel(stream.sampleRate);
    const parts = stream.take().map(part => {
      const samples = new Float32Array(part.length);
      level.write(part, samples);
      return samples;
    });
    const data = encodeWav(parts, stream.sampleRate, stream.sampleRate);
    stop = media.play({ data, mime: "audio/wav" }, rate, handlers);
  };
  controls.pause = () => { held = true; };
  controls.resume = () => { held = false; flush(); };
  stream.listen(flush);
  flush();
  return () => { if (stop) stop(); else detach(); };
}

function playPcmStream(stream: PcmStream, handlers: PlaybackHandlers, controls: Controls, media: PlaybackSink): () => void {
  const context = streamContext();
  if (!context || !context.createBuffer || !context.createBufferSource) {
    return bufferedPlayback(stream, handlers, controls, media);
  }
  let stopBackup: (() => void) | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const sources = new Set<AudioBufferSourceNode>();
  const level = new VoiceOutputLevel(stream.sampleRate);
  let next = 0;
  let started = false;
  let stopped = false;
  let finished = false;
  let active = false;
  const detach = () => {
    clearTimeout(deadline);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", recover);
    context.removeEventListener?.("statechange", recover);
    stream.listen(null);
    controls.pause = controls.resume = undefined;
    if (streamHeld) {
      streamHeld = false;
      void context.resume().catch(() => undefined);
    }
  };
  const finish = () => {
    if (finished || stopped || !active || !stream.ended || sources.size) return;
    finished = true;
    detach();
    if (stream.failed || !started) handlers.onError();
    else handlers.onEnd();
  };
  const schedule = () => {
    if (stopped || finished || !active) return;
    for (const part of stream.pending()) {
      const buffer = context.createBuffer(1, part.length, stream.sampleRate);
      level.write(part, buffer.getChannelData(0));
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      // Parça bir öncekinin bittiği anda başlar; ağ gecikmesinde kısa bir payla (boşluk tıklamasın).
      const at = Math.max(context.currentTime + 0.02, next);
      source.start(at);
      next = at + buffer.duration;
      sources.add(source);
      source.onended = () => {
        sources.delete(source);
        if (!stopped && !finished && !sources.size && !stream.ended) handlers.onBuffering?.(true);
        finish();
      };
      if (!started) {
        started = true;
        handlers.onStart(stream.ended ? 1000 * stream.samples / stream.sampleRate : null);
        if (stopped) return;
      }
    }
    stream.take();
    if (sources.size) handlers.onBuffering?.(false);
    finish();
  };
  const stop = () => {
    if (stopped || finished) return;
    stopped = true;
    for (const source of sources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // bitmiş
      }
    }
    sources.clear();
    detach();
  };
  const fail = () => {
    if (stopped || finished) return;
    stop();
    handlers.onError();
  };
  const fallback = () => {
    if (stopped || finished) return;
    // Başlamış bir cümleyi baştan çalmak öğrencinin aynı sözü iki kez duymasına yol açar.
    if (started) return fail();
    stop();
    stopBackup = bufferedPlayback(stream, handlers, controls, media);
  };
  const play = (): void => {
    if (context.state !== "running") return recover();
    // Web Audio "running" olsa bile ilk buffer veya source.start reddedilebilir.
    try { schedule(); } catch { fallback(); }
  };
  // Tarayıcı sesi engellediyse altyazı ilerlemesin ve sonraki cümle kilitlenmesin.
  const begin = (resume: boolean) => {
    const current = ++attempt;
    const blocked = () => {
      if (current === attempt) fallback();
    };
    const ready = () => {
      if (stopped || finished || current !== attempt) return;
      if (context.state !== "running") return blocked();
      clearTimeout(deadline);
      active = true;
      stream.listen(play);
      play();
    };
    if (!resume && context.state === "running") return ready();
    deadline = setTimeout(blocked, 2500);
    try { void context.resume().then(ready, blocked); } catch { blocked(); }
  };
  // Mikrofon bağlamı çalışsa bile telefon görüşmesi veya uygulama değişimi
  // çıkışı durdurabilir. Bekleyen örnekleri koru, başlamış sesi tekrarlama.
  const recover = (): void => {
    if (!active || stopped || finished || streamHeld) return;
    if (context.state !== "running" && started) handlers.onBuffering?.(true);
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    // Bazı WebView'lar görünürlük olayından önce çıkışı kendisi uyandırır.
    if (context.state === "running") return play();
    active = false;
    stream.listen(null);
    begin(true);
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", recover);
  context.addEventListener?.("statechange", recover);
  controls.pause = () => {
    streamHeld = true;
    active = false;
    attempt++;
    clearTimeout(deadline);
    stream.listen(null);
    const current = attempt;
    const failed = () => { if (current === attempt) fail(); };
    try { void context.suspend().catch(failed); } catch { failed(); }
  };
  controls.resume = () => {
    if (!streamHeld) return;
    streamHeld = false;
    if (started) handlers.onBuffering?.(true);
    begin(true);
  };
  begin(false);
  return () => { if (stopBackup) stopBackup(); else stop(); };
}

/** Only the exact mono PCM16 envelope emitted by wavFromPcm16.
 * Keep these sentences on the same output as the streaming first sentence,
 * at the original sample rate, with the same level correction. Other files use the media element.
 */
export function storedWavStream({ data, mime }: AudioClip) {
  if (mime !== "audio/wav" || data.byteLength <= 44 || data.byteLength % 2) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const word = (offset: number) => view.getUint32(offset, true);
  const rate = word(24);
  if (view.getUint32(0) !== 0x52494646 || word(4) !== data.byteLength - 8 ||
      view.getUint32(8) !== 0x57415645 || view.getUint32(12) !== 0x666d7420 || word(16) !== 16 ||
      view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || (rate !== 16_000 && rate !== STREAM_PCM_RATE) ||
      word(28) !== rate * 2 || view.getUint16(32, true) !== 2 || view.getUint16(34, true) !== 16 ||
      view.getUint32(36) !== 0x64617461 || word(40) !== data.byteLength - 44) return null;
  const samples = new Int16Array((data.byteLength - 44) / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(44 + 2 * i, true);
  const stream = new PcmStream(rate);
  stream.push(samples);
  stream.end();
  return stream;
}

export function elementSink(): PlaybackSink {
  const controls: Controls = {};
  const media = mediaSink(controls);
  // Hazır cümleyi yavaşlatırken Web Audio ile perdeyi düşürme.
  // Medya öğesi sesin tınısını korur ve gerçek süreyi hızla birlikte bildirir.
  const playStream = (stream: PcmStream, handlers: PlaybackHandlers, rate = 1) =>
    rate === 1 ? playPcmStream(stream, handlers, controls, media) : bufferedPlayback(stream, handlers, controls, media, rate);
  return {
    ...media,
    ...(streamPlaybackSupported() ? { playStream } : {}),
    play: (clip, rate, handlers) => {
      const stream = storedWavStream(clip);
      if (!stream) return media.play(clip, rate, handlers);
      return playbackContext?.state === "running"
        ? playStream(stream, handlers, rate)
        : bufferedPlayback(stream, handlers, controls, media, rate);
    },
  };
}

function mediaSink(controls: Controls): PlaybackSink {
  return {
    pause: () => controls.pause?.(),
    resume: () => controls.resume?.(),
    play: (clip, rate, handlers) => {
      const audio = audioElement();
      if (!audio) {
        handlers.onError();
        return () => undefined;
      }
      const url = URL.createObjectURL(new Blob([clip.data as BlobPart], { type: clip.mime }));
      let stopped = false;
      let started = false;
      let attempt = 0;
      const cleanup = () => {
        stopped = true;
        heldClip = false;
        controls.pause = controls.resume = undefined;
        audio.onplaying = null;
        audio.onwaiting = null;
        audio.onpause = null;
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", recover);
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
      };
      audio.onpause = () => {
        // An OS interruption can fire pause without waiting. A late pause from
        // the previous source must not stop the clock for a playing sentence.
        if (audio.paused && !audio.ended && started && !stopped && !heldClip) handlers.onBuffering?.(true);
      };
      audio.onwaiting = () => {
        if (started && !stopped && !heldClip) handlers.onBuffering?.(true);
      };
      audio.onplaying = () => {
        if (stopped || heldClip) return;
        if (started) return handlers.onBuffering?.(false);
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
      const play = () => {
        const current = ++attempt;
        const rejected = () => {
          // "playing" öncesi duraklatma, eski play() çağrısını geç reddedebilir.
          if (stopped || heldClip || current !== attempt) return;
          cleanup();
          handlers.onError();
        };
        try { void audio.play().catch(rejected); } catch { rejected(); }
      };
      const recover = () => {
        if (document.visibilityState === "visible" && started && !stopped && !heldClip && audio.paused && !audio.ended) play();
      };
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", recover);
      controls.pause = () => {
        heldClip = true;
        try { audio.pause(); } catch {
          cleanup();
          handlers.onError();
        }
      };
      controls.resume = () => {
        if (!heldClip) return;
        heldClip = false;
        if (started) handlers.onBuffering?.(true);
        play();
      };
      play();
      return () => {
        if (stopped) return;
        stopped = true;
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
