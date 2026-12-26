import { REALTIME_PTT_MIN_MS, VOICE_PTT_TAIL_MS } from "@/lib/tutor/realtime/config";
import { ECHO_MIN_SPEECH_MS, EnergyVad, encodeWav, hasSpeechEdge, rmsOf, VAD_MIN_RMS, VAD_PREFIX_MS } from "@/lib/tutor/realtime/voice-vad";

/*
  Mikrofondan söz yakalama (4 Aralık 2026, yazı tabanlı ses motoru). Mikrofon her zaman yankı giderme, gürültü
  bastırma ve otomatik kazançla açılır (`MIC_CONSTRAINTS`).

  Serbest konuşma ("vad"): söz algılanınca önceki 450 ms de kayda girer. Sınırda hece varsa bu pay en çok 1 saniyedir.
  Sessizlikte söz tamamlanır ve sonundaki sessizlik kırpılarak 16 kHz WAV oluşturulur. Öğretmen konuşurken
  (`setEcho(true)`) eşik yükselir: hoparlör sesi sözü tetiklemez; gerçek söz tetikler ve öğretmen susturulur.

  Bas-Konuş ("ptt"): tuşa basılı değilken HİÇBİR kare saklanmaz (halka arabelleği de yok; çağıran mikrofon izini de
  kapatır). Basınca kayıt başlar, bırakınca VOICE_PTT_TAIL_MS (150) daha sürer ve hemen verilir. REALTIME_PTT_MIN_MS'ten
  kısa basış işlenmez.

  Çekirdek (`CaptureCore`) saf: kare ve saat dışarıdan; tarayıcı bağdaştırıcısı Web Audio'dan kare besler.
*/

export type CapturedSegment = {
  wav: Uint8Array;
  /** Sözün başladığı an (baş payı hariç) ve son sesli an. */
  startedAt: number;
  endedAt: number;
  durationMs: number;
  source: "vad" | "ptt";
};

export type CaptureCallbacks = {
  onSpeechStart: (at: number) => void;
  onSpeechAudio?: (pcm: Uint8Array, quietMs: number) => void;
  onSegment: (segment: CapturedSegment) => void;
  /** Bas-konuş kısa, sessiz veya iptal edildi. */
  onDiscard?: () => void;
};

type Frame = { samples: Float32Array; start: number; end: number; echo: boolean };

/** Bir söz en çok bu kadar sürer (uzun konuşma parça parça gönderilir). */
export const CAPTURE_MAX_SEGMENT_MS = 45_000;
/** Sondaki sessizlikten kayda kalan pay. */
const TRAILING_KEEP_MS = 300;
const MAX_LEAD_MS = 1_000;
const RING_MS = MAX_LEAD_MS + ECHO_MIN_SPEECH_MS + 100;

function captureStart(ring: Frame[], start: number): number {
  const normal = start - VAD_PREFIX_MS;
  // Sınırdaki ilk heceye de aynı baş payını tanı. Önceki sözün,
  // öğretmen sesinin veya kapalı mikrofonun gerisine geçme.
  let from = normal;
  for (let i = ring.length - 1; i >= 0; i--) {
    const frame = ring[i]!;
    if (frame.echo) return Math.max(from, Math.min(normal, frame.end));
    if (frame.end < start - MAX_LEAD_MS) break;
    if (frame.start > normal + 250 || frame.end < normal - 350) continue;
    if (hasSpeechEdge(frame.samples, rmsOf(frame.samples), frame.end - frame.start)) {
      from = Math.max(start - MAX_LEAD_MS, Math.min(from, frame.start - VAD_PREFIX_MS));
    }
  }
  return from;
}

const MAX_MIC_GAIN = 8;

export class CaptureCore {
  mode: "vad" | "ptt" = "vad";
  private echo = false;
  private muted = false;
  private ring: Frame[] = [];
  private segment: Frame[] | null = null;
  private segmentStart = 0;
  private held = false;
  private tailUntil: number | null = null;
  private pttStart = 0;
  private pttAudibleMs = 0;
  private readonly vad = new EnergyVad();
  private liveGain = MAX_MIC_GAIN;
  private level = 0;
  private frameTime: number | null = null;

  /** Askıda kalan ses kaynağını belirlemek için. Kapalı mikrofonda ses örneği saklanmaz. */
  get lastFrameAt(): number | null {
    return this.frameTime;
  }

  constructor(
    private readonly sampleRate: number,
    private readonly callbacks: CaptureCallbacks,
  ) {}

  /** Son karenin düzeyi (0-1, küre için). */
  get inputLevel(): number {
    return this.level;
  }

  /** Şu an söz kaydediliyor mu (serbest konuşmada VAD, bas-konuşta basılı ya da son hece payı). */
  get speaking(): boolean {
    return this.mode === "ptt" ? this.held || this.tailUntil !== null : this.segment !== null;
  }

  setMode(mode: "vad" | "ptt"): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.level = 0;
    // Kip değişince yarım söz ve arabellek atılır (bas-konuşta basmadan önceki ses kayda girmez).
    this.ring = [];
    this.segment = null;
    this.held = false;
    this.tailUntil = null;
    this.vad.reset();
  }

  setEcho(active: boolean): void {
    this.echo = active;
  }

  /** Öğretmen boşuna bekletildi (yankı / gürültü): öğretmen konuşurkenki eşik yükselir. */
  raiseEchoGuard(): number {
    return this.vad.raiseEchoGuard();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.level = 0;
      this.held = false;
      this.tailUntil = null;
      this.segment = null;
      this.ring = [];
      this.vad.reset();
    }
  }

  /** Bas-konuş: basıldı. Kayıt bu kareden başlar (öncesi yok). */
  pressStart(now: number): void {
    if (this.mode !== "ptt" || this.muted || this.held) return;
    this.finishPress(now);
    this.pttAudibleMs = 0;
    this.held = true;
    this.tailUntil = null;
    this.pttStart = now;
    this.segment = [];
    this.segmentStart = now;
    this.callbacks.onSpeechStart(now);
  }

  /** Bas-konuş: bırakıldı. Kayıt VOICE_PTT_TAIL_MS daha sürer. */
  pressEnd(now: number): void {
    if (this.mode !== "ptt" || !this.held) return;
    this.held = false;
    this.tailUntil = now + VOICE_PTT_TAIL_MS;
  }

  process(samples: Float32Array, now: number): void {
    this.frameTime = now;
    if (this.muted || !samples.length) return;
    if (this.mode === "ptt" && !this.speaking) return;
    // 16 kHz bir aygıtta 2048 örnek 128 ms tutar. Tek tık tüm bir hece sayılmasın.
    // Alt kareleri eşit bölerek sonda çok kısa ve gürültülü bir örnek bırakma.
    const parts = Math.ceil(samples.length / (this.sampleRate * 0.048));
    if (parts <= 1) return this.processFrame(samples, now);
    let start = 0;
    for (let i = 1; i <= parts; i += 1) {
      const end = Math.round((samples.length * i) / parts);
      this.processFrame(samples.subarray(start, end), now - ((samples.length - end) * 1000) / this.sampleRate);
      start = end;
    }
  }

  private processFrame(samples: Float32Array, now: number): void {
    if (this.muted) return;
    const durationMs = (samples.length / this.sampleRate) * 1000;
    if (this.mode === "ptt") {
      if (!this.speaking) return;
      // Bir sistem karesi basıştan önce ya da son hece payından sonra ses içerebilir.
      // Yalnız izinli aralık yerel kayda girer. Bırakılana kadar sunucuya ses akmaz.
      const start = Math.max(now - durationMs, this.pttStart);
      const end = Math.min(now, this.tailUntil ?? now);
      if (end > start) {
        const first = Math.max(0, samples.length - Math.round((now - start) * this.sampleRate / 1000));
        const last = samples.length - Math.round((now - end) * this.sampleRate / 1000);
        const block = first === 0 && last === samples.length ? samples : samples.slice(first, last);
        const level = rmsOf(block);
        this.level = Math.min(1, Math.sqrt(level * 4));
        if (level >= VAD_MIN_RMS / 2) this.pttAudibleMs += end - start;
        this.segment?.push({ samples: block, start, end, echo: this.echo });
      }
      if (this.tailUntil !== null && now >= this.tailUntil) this.finishPress(now);
      return;
    }
    const frame: Frame = { samples, start: now - durationMs, end: now, echo: this.echo };
    const rms = rmsOf(samples);
    this.level = Math.min(1, Math.sqrt(rms * 4));
    this.ring.push(frame);
    while (this.ring.length && this.ring[0]!.end < now - RING_MS) this.ring.shift();
    const event = this.vad.frame(rms, durationMs, now, { echo: this.echo, samples });
    if (this.segment) this.segment.push(frame);
    if (event?.type === "start") {
      // Araya girerken hoparlörden gelen sesi fazladan alma.
      const from = this.echo ? event.at - VAD_PREFIX_MS : captureStart(this.ring, event.at);
      this.segment = this.ring.filter((entry) => entry.end > from);
      this.segmentStart = event.at;
      this.liveGain = MAX_MIC_GAIN;
      this.callbacks.onSpeechStart(event.at);
      this.sendLive(this.segment, 0);
      return;
    }
    if (this.segment && !event) this.sendLive([frame], this.vad.pauseMs);
    if (event?.type === "end" && this.segment) {
      let keepUntil = event.lastVoiceAt + TRAILING_KEEP_MS;
      // Canlı akışa ulaşan zayıf son heceyi dosya yedeğinden kırpma.
      // Sadece zaten alınan ses incelenir, ek bekleme yok.
      for (let i = this.segment.length - 1; i >= 0; i--) {
        const tail = this.segment[i]!;
        if (tail.start <= keepUntil - 150 || tail.echo) break;
        if (hasSpeechEdge(tail.samples, rmsOf(tail.samples), tail.end - tail.start)) {
          keepUntil = tail.end + TRAILING_KEEP_MS;
          break;
        }
      }
      const frames = this.segment.filter((entry) => entry.start <= keepUntil);
      this.segment = null;
      this.ring = [];
      this.emit(frames, this.segmentStart, event.lastVoiceAt, "vad");
      return;
    }
    if (this.segment && now - this.segmentStart > CAPTURE_MAX_SEGMENT_MS) {
      const frames = this.segment;
      this.segment = null;
      // Gönderilen son hece, sonraki parçanın başına tekrar eklenmesin.
      this.ring = [];
      this.vad.reset();
      this.emit(frames, this.segmentStart, now, "vad");
    }
  }

  private sendLive(frames: Frame[], pauseMs: number): void {
    if (!this.callbacks.onSpeechAudio) return;
    const pcm = encodeWav(frames.map(entry => entry.samples), this.sampleRate, 24_000);
    // Akış da son WAV gibi kısık sözü yükseltir. Kazanç söz boyunca yalnız
    // azalabilir, hece aralarında gürültüyü tekrar yükseltmez. VAD ham sesi ölçer.
    this.liveGain = liftQuietWav(pcm, this.liveGain);
    this.callbacks.onSpeechAudio(pcm.subarray(44), pauseMs);
  }

  /** Son heceyi beklerken ses kareleri durursa zamanlayıcı da kaydı tamamlayabilir. */
  finishPress(now: number): void {
    if (this.tailUntil === null) return;
    const frames = this.segment ?? [];
    const pressed = this.tailUntil - VOICE_PTT_TAIL_MS - this.pttStart;
    const end = Math.min(now, this.tailUntil);
    this.segment = null;
    this.tailUntil = null;
    this.level = 0;
    // Tek bir karedeki düğme sesi yanlışlıkla söz sayılmasın.
    if (pressed < REALTIME_PTT_MIN_MS || !frames.length || this.pttAudibleMs < 50) {
      this.callbacks.onDiscard?.();
      return;
    }
    this.emit(frames, this.segmentStart, end, "ptt");
  }

  private emit(frames: Frame[], startedAt: number, endedAt: number, source: "vad" | "ptt"): void {
    if (!frames.length) return;
    const wav = encodeWav(frames.map((entry) => entry.samples), this.sampleRate);
    liftQuietWav(wav);
    this.callbacks.onSegment({ wav, startedAt, endedAt, durationMs: Math.max(0, endedAt - startedAt), source });
  }
}

/** Yalnız gönderilecek PCM verisini yükselt. Tüm paket için tek, tepeyle sınırlı kazanç. */
function liftQuietWav(wav: Uint8Array, maxGain = MAX_MIC_GAIN): number {
  if (maxGain <= 1) return 1;
  const pcm = new DataView(wav.buffer, wav.byteOffset + 44, wav.byteLength - 44);
  let peak = 0;
  for (let i = 0; i < pcm.byteLength; i += 2) {
    peak = Math.max(peak, Math.abs(pcm.getInt16(i, true)));
    if (peak >= 14_000) return 1;
  }
  if (!peak) return maxGain;
  const gain = Math.min(maxGain, 14_000 / peak);
  for (let i = 0; i < pcm.byteLength; i += 2) {
    pcm.setInt16(i, Math.round(pcm.getInt16(i, true) * gain), true);
  }
  return gain;
}

export type VoiceCapture = {
  core: CaptureCore;
  /** Mevcut izinli akışı aynı çekirdeğe yeniden bağlar. */
  reconnect?: () => void;
  close: () => void;
};

/** Tarayıcı bağdaştırıcısı: Web Audio'dan kare (ScriptProcessor, 2048 örnek ≈ 43 ms) besler. */
export function createBrowserCapture(
  context: AudioContext,
  stream: MediaStream,
  callbacks: CaptureCallbacks,
  now: () => number,
): VoiceCapture {
  const core = new CaptureCore(context.sampleRate, callbacks);
  function connect() {
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(2048, 1, 1);
    const silent = context.createGain();
    silent.gain.value = 0;
    let active = true;
    const disconnect = () => {
      active = false;
      processor.onaudioprocess = null;
      for (const node of [source, processor, silent]) {
        try { node.disconnect(); } catch { /* zaten kapalı */ }
      }
    };
    processor.onaudioprocess = (event) => {
      if (active) core.process(new Float32Array(event.inputBuffer.getChannelData(0)), now());
    };
    try {
      source.connect(processor);
      processor.connect(silent);
      silent.connect(context.destination);
      return disconnect;
    } catch (error) {
      disconnect();
      throw error;
    }
  }
  let disconnect: (() => void) | null = connect();
  return {
    core,
    reconnect: () => {
      if (!disconnect) return;
      // Yeni yol kurulamazsa kendiliğinden düzelebilecek eski yolu koparma.
      const next = connect();
      disconnect();
      disconnect = next;
    },
    close: () => {
      disconnect?.();
      disconnect = null;
    },
  };
}
