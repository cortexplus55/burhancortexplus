import { EnergyVad, rmsOf } from "@/lib/tutor/realtime/voice-vad";

/**
 * Sözlü sınav için mikrofon kaydı.
 *
 * Sunucu tarafı çözümlemeye geçtik: tarayıcının kendi tanıma API'si pratikte
 * yalnız Chrome'da çalışıyordu ve Safari/telefon kullanan öğrenci sözlü
 * sınavı hiç yapamıyordu. MediaRecorder her yerde var.
 *
 * Kayıt sessizlikle kendiliğinden bitiyor; öğrenci "bitirdim" düğmesine
 * basmak zorunda kalmasın diye — akış eskisi gibi eller serbest kalıyor.
 */

export type Recorder = {
  /** Kaydı bitirir ve sesi döndürür; hiç ses yakalanmadıysa null. */
  stop: () => Promise<Blob | null>;
  cancel: () => void;
};

export type RecorderOptions = {
  /** Bu kadar sürekli sessizlikten sonra kayıt kendiliğinden biter. */
  silenceMs?: number;
  /** Sessizlik sayılan eşik (0-1 arası RMS). */
  threshold?: number;
  /** Sessizlik beklemeden önce en az bu kadar konuşma geçmeli. */
  minSpeechMs?: number;
  /** Güvenlik sınırı: kayıt hiçbir durumda bunu aşmaz. */
  maxMs?: number;
  onAutoStop?: () => void;
  onLevel?: (level: number) => void;
};

export function isRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.MediaRecorder !== "undefined"
  );
}

/** Tarayıcının desteklediği ilk biçim; sunucu tarafı bunların hepsini kabul ediyor. */
export function pickMimeType(): string | undefined {
  if (typeof window === "undefined" || !window.MediaRecorder?.isTypeSupported) {
    return undefined;
  }
  const candidates = ["audio/webm", "audio/mp4", "audio/ogg"];
  return candidates.find((type) => window.MediaRecorder.isTypeSupported(type));
}

export async function startRecording(
  options: RecorderOptions = {},
): Promise<Recorder | null> {
  if (!isRecordingSupported()) return null;

  const {
    silenceMs = 1600,
    threshold = 0.015,
    minSpeechMs = 700,
    maxMs = 60_000,
    onAutoStop,
    onLevel,
  } = options;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch {
    return null;
  }

  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  let audioContext: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let analyser: AnalyserNode;
  try {
    const mimeType = pickMimeType();
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    audioContext = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    // Bazı mobil tarayıcılarda izin penceresi sırasında ses bağlamı askıya alınır.
    if (audioContext.state === "suspended") void audioContext.resume().catch(() => undefined);
    source = audioContext.createMediaStreamSource(stream);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    recorder.start(250);
  } catch {
    for (const track of stream.getTracks()) track.stop();
    void audioContext?.close().catch(() => undefined);
    return null;
  }
  const mimeType = recorder.mimeType || pickMimeType();
  const buffer = new Float32Array(analyser.fftSize);

  // Özel sabit eşik kullanan çağrılar eski davranışını korur. Otomatik kayıtlarda
  // sesli öğretmenin gürültüye uyarlanan başlangıç ve bitiş kararını paylaş.
  const detector = onAutoStop && options.threshold === undefined && options.minSpeechMs === undefined
    ? new EnergyVad({ silenceMs: options.silenceMs })
    : null;
  let previous = performance.now();
  let speechAt = 0;
  let quietSince = 0;
  let frame = 0;
  let finished = false;

  // Arka planda animasyon kareleri durabilir. Kayıt sınırı ekrana bağlı kalmasın.
  const endInput = () => {
    if (finished) return;
    finished = true;
    onAutoStop?.();
    if (recorder.state !== "inactive") cleanup();
  };
  const limit = window.setTimeout(endInput, maxMs);
  // Kulaklık çıkarıldığında veya mikrofon izni kaldırıldığında 60 saniye bekleme.
  const tracks = stream.getTracks();
  for (const track of tracks) track.addEventListener?.("ended", endInput);

  let cleaned = false;

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    for (const track of tracks) track.removeEventListener?.("ended", endInput);
    window.clearTimeout(limit);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    try {
      source?.disconnect();
      void audioContext?.close().catch(() => undefined);
    } catch {
      // Kapatma hatası kaydı etkilemiyor.
    }
    for (const track of stream.getTracks()) track.stop();
  }

  function tick() {
    if (finished) return;
    analyser.getFloatTimeDomainData(buffer);
    const level = rmsOf(buffer);
    onLevel?.(level);

    const now = performance.now();
    // Uzun bir arayüz duraklaması tek kareyi konuşma ya da sessizlik saymasın.
    const duration = Math.min(50, Math.max(1, now - previous));
    previous = now;
    if (!onAutoStop) {
      // Elle bitirilen sözlü cevapta sessizlik olunca ölçer çalışmaya devam eder.
      frame = requestAnimationFrame(tick);
      return;
    }
    if (detector) {
      if (detector.frame(level, duration, now)?.type === "end") {
        finished = true;
        onAutoStop();
        return;
      }
    } else if (level > threshold) {
      if (!speechAt) speechAt = now;
      quietSince = 0;
    } else if (speechAt && now - speechAt > minSpeechMs) {
      if (!quietSince) quietSince = now;
      else if (now - quietSince > silenceMs && !finished) {
        finished = true;
        onAutoStop?.();
        return;
      }
    }

    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  return {
    stop: () =>
      new Promise<Blob | null>((resolve) => {
        finished = true;
        if (recorder.state === "inactive") {
          cleanup();
          resolve(chunks.length ? new Blob(chunks, { type: mimeType }) : null);
          return;
        }
        let settled = false;
        const finish = (valid: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          cleanup();
          resolve(valid && chunks.length ? new Blob(chunks, { type: mimeType }) : null);
        };
        const timeout = window.setTimeout(() => finish(false), 3000);
        recorder.onstop = () => finish(true);
        recorder.onerror = () => finish(false);
        try { recorder.stop(); } catch { finish(false); }
      }),
    cancel: () => {
      finished = true;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // Zaten durmuş.
      }
      cleanup();
    },
  };
}

/**
 * Sunucuda üretilmiş sesi sırayla oynatır. Sunucu sesi gelmezse null döner
 * ve çağıran taraf tarayıcı sesine düşer — ders sessiz kalmasın.
 */
export async function speakFromServer(
  text: string,
  speaker: "ada" | "kerem",
  onEnd: () => void,
  signal?: AbortSignal,
  onPlaybackError?: () => void,
  cacheOnly = false,
): Promise<{ stop: () => void } | null> {
  if (signal?.aborted) return null;
  let parts: { url: string }[];
  try {
    const res = await fetch("/api/learning/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, speaker, ...(cacheOnly ? { cacheOnly: true } : {}) }),
      signal,
    });
    if (signal?.aborted || !res.ok) return null;
    const data = (await res.json()) as { parts?: { url: string }[] };
    if (signal?.aborted || !data.parts?.length) return null;
    parts = data.parts;
  } catch {
    return null;
  }

  const element = new Audio();
  let index = 0;
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener("abort", stop);
    element.onended = null;
    element.onerror = null;
    element.pause();
    element.removeAttribute("src");
  }

  function failed() {
    if (stopped) return;
    stop();
    // Öğrenci soruyu duymadı. Dinlemeye otomatik geçiş yapılmamalı.
    onPlaybackError?.();
  }

  function next() {
    if (stopped) return;
    const part = parts[index++];
    if (!part) {
      stop();
      onEnd();
      return;
    }
    try {
      element.src = part.url;
      void element.play().catch(failed);
    } catch {
      failed();
    }
  }

  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) {
    stop();
    return null;
  }
  element.onerror = failed;
  element.onended = next;
  next();

  return { stop };
}

/**
 * Söyleneni yazılana ekler.
 *
 * Değiştirmek yerine eklemek bilinçli: mikrofon yazı alanının içinde duruyor ve
 * yanlışlıkla dokunmak öğrencinin yarım kalmış cümlesini silmemeli.
 */
export function mergeTranscript(existing: string, spoken: string): string {
  const next = spoken.trim();
  if (!next) return existing;
  const prev = existing.trim();
  return prev ? `${prev} ${next}` : next;
}

export async function transcribe(blob: Blob, signal?: AbortSignal, onUncertain?: (words: string[]) => void): Promise<string | null> {
  const form = new FormData();
  const ext = blob.type.includes("mp4")
    ? "m4a"
    : blob.type.includes("ogg")
      ? "ogg"
      : "webm";
  form.append("audio", blob, `answer.${ext}`);
  try {
    const res = await fetch("/api/learning/oral/transcribe", {
      method: "POST",
      body: form,
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string; uncertain?: string[] };
    if (Array.isArray(data.uncertain)) onUncertain?.(data.uncertain.filter(word => typeof word === "string"));
    return data.text?.trim() || null;
  } catch {
    return null;
  }
}
