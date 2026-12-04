"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { encodeImage } from "@/lib/upload/compress-image";
import {
  REALTIME_DEFAULT_SPEED,
  REALTIME_IDLE_END_SECONDS,
  REALTIME_IDLE_ENDED,
  REALTIME_IDLE_WARN_SECONDS,
  REALTIME_IMAGE_MAX,
  REALTIME_PTT_MIN_MS,
  REALTIME_RECONNECT_BASE_MS,
  REALTIME_RECONNECT_TRIES,
  REALTIME_RESUME_TURNS,
  REALTIME_RESUME_TURN_CHARS,
  REALTIME_SPEED_VALUES,
  REALTIME_TURN_DETECTION,
  REALTIME_WARN_SECONDS,
  REFUSAL_MESSAGE,
  type BoardCard,
  type RealtimeAccess,
  type RealtimeConnectedResponse,
  type RealtimeCreateResponse,
  type RealtimeEndReason,
  type RealtimeEndResponse,
  type RealtimeFailureCode,
  type RealtimeTickResponse,
  type RealtimeVoiceId,
} from "@/lib/tutor/realtime/config";
import { IMAGE_TURN_TEXT, RealtimeEngine, type EngineEffect, type TranscriptUpdate } from "@/lib/tutor/realtime/engine";
import { SpeechPacer } from "@/lib/tutor/realtime/speech-pacer";
import { setCreditTotal } from "@/lib/credits/wallet-store";

/*
  Canlı sesli öğretmenin istemci kancası (21 Kasım 2026). WebRTC bağlantısını kurar (mikrofon → RTCPeerConnection →
  "oai-events" veri kanalı → teklif SDP'si BİZİM ucumuza), olayları `RealtimeEngine`'e verir, bağlantı kurulunca
  sunucuya bildirir (/connected: ilk dakika o an düşer), her dakika başında /tick ister, bitişte konuşmayı ve kullanımı
  /end ile gönderir. OpenAI'ye istemciden istek gitmez; medya ve veri kanalı WebRTC bağlantısının içinden akar.

  Merkezi Kredi (3 Aralık 2026): paket kilidi yok, dakika 15 Kredi. Mikrofon izni verilmezse ya da bağlantı kurulmazsa
  0 Kredi. Bakiye bir sonraki dakikaya yetmiyorsa dakikanın son 15 saniyesinde nazik uyarı (`lowCredit`), dakika
  bitince görüşme temizce kapanır (konuşma sohbete kaydedilir).

  Hâller: idle → connecting ("Eğitmene bağlanılıyor...") → listening / thinking / speaking → ended | error.

  Pro kalite (4 Aralık 2026, Burhan):
  - Yeniden bağlanma: bağlantı koparsa (Wi-Fi / mobil veri geçişi) mikrofon açık kalır, en çok 3 deneme (1, 2, 4 sn)
    aynı oturuma yeni bağlantı kurulur (`resumeSessionId`); dakikalar saymayı sürdürür, ek dakika ya da kredi düşmez,
    konuşmanın son satırları yeni bağlantıya aktarılır. Ekranda yalnız "Yeniden bağlanılıyor...".
  - Sessizlik: ne öğrenci ne öğretmen konuşmadan 45 sn → uyarı ve "Devam et"; 60 sn → görüşme temizce kapanır.
  - Konuşma hızı görüşme sürerken değişir (iki cevap arasında `session.update`); ses seçimi sonraki görüşmede geçerli.
  - Bas-konuş: sunucunun ses algılaması kapanır, öğrenci basılı tutarken konuşur, bırakınca cevap gelir.
  - Görüşmede en çok REALTIME_IMAGE_MAX fotoğraf (dakika ücretine dahil).

  Sesle eşzamanlı söz (3 Aralık 2026): öğretmenin yazıya dökümü sesten önce gelir; `onTranscript`'e doğrudan değil
  `SpeechPacer` üzerinden, ses gerçekten çaldıkça kelime kelime gider (her karede, `requestFrame`). Öğrenci araya girince
  ya da görüşme kapanınca söz o an görünen kelimede donar; sohbete de yalnız duyulan kısım kaydedilir.
*/

export type RealtimeTutorStatus = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "ended" | "error";

export type RealtimeTutorProblem =
  /** Mikrofon izni reddedildi. */
  | "mic_denied"
  /** Mikrofon yok ya da tarayıcı desteklemiyor. */
  | "mic_missing"
  /** Bakiye bir dakikaya (15 Kredi) yetmiyor ya da sonraki dakikaya yetmedi: kredi daveti. */
  | "credits"
  /** Bağlantı koptu. */
  | "network"
  /** Oturum tavanı (30 dk). */
  | "max_duration"
  | "failed";

export type RealtimeEndResult = { conversationId: string | null; seconds: number; reason: string };

export type RealtimeClientDeps = {
  fetch: typeof fetch;
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createPeerConnection: () => RTCPeerConnection;
  createAudio: () => HTMLAudioElement;
  createAudioContext: () => AudioContext | null;
  now: () => number;
  /** Bir sonraki karede çağırır (tarayıcıda requestAnimationFrame; yoksa ~16 ms zamanlayıcı). */
  requestFrame: (callback: () => void) => number;
  cancelFrame: (handle: number) => void;
};

export type UseRealtimeTutorOptions = {
  conversationId?: string | null;
  prepId?: string | null;
  /** Uçların kökü (fikstürde başka bir uç). */
  endpoint?: string;
  onTranscript?: (turn: TranscriptUpdate) => void;
  onBoardCard?: (card: BoardCard) => void;
  onEnded?: (result: RealtimeEndResult) => void;
  deps?: Partial<RealtimeClientDeps>;
  /** Öğretmenin sesi (yeni görüşmede; görüşme sürerken değişmez). */
  voice?: RealtimeVoiceId;
  /** Başlangıç konuşma hızı (0.9 / 1 / 1.15). */
  speed?: number;
  /** Bas-konuş açık başlasın. */
  pushToTalk?: boolean;
};

/** Görselin gönderim sonucu: gönderildi, görüşmenin fotoğraf sınırı doldu ya da gönderilemedi. */
export type RealtimeImageResult = "sent" | "limit" | "failed";

export type RealtimeTutorController = {
  status: RealtimeTutorStatus;
  problem: RealtimeTutorProblem | null;
  /** Sunucunun ya da kancanın öğrenciye görünen açıklaması. */
  message: string | null;
  access: RealtimeAccess | null;
  muted: boolean;
  /** Bağlantıdan bu yana geçen süre (sn). */
  elapsed: number;
  /** Bakiye bir sonraki dakikaya yetmiyor ve dakikanın son 15 saniyesi: nazik uyarı gösterilir. */
  lowCredit: boolean;
  /** Sunucunun son bildirdiği bakiye (ödenen dakikadan sonra); bağlanmadan ve kurucuda null. */
  credits: number | null;
  /** Ödenmiş dakika sayısı (0: bağlantı henüz bildirilmedi). */
  paidMinutes: number;
  /** Dakikanın süresi (sn). */
  minuteSeconds: number;
  cards: BoardCard[];
  /** Bağlantı koptu, aynı oturuma yeniden bağlanılıyor (ek kredi yok). */
  reconnecting: boolean;
  /** 45 sn sessizlik: "Hâlâ orada mısın?" uyarısı görünür. */
  idleWarning: boolean;
  /** Konuşma hızı (görüşme sürerken değişir). */
  speed: number;
  /** Bas-konuş açık mı; açıkken öğrenci basılı tutarken konuşur. */
  pushToTalk: boolean;
  /** Bas-konuş tuşu şu an basılı. */
  talkHeld: boolean;
  /** Bu görüşmede kalan fotoğraf hakkı. */
  imagesLeft: number;
  start: () => Promise<void>;
  stop: () => void;
  toggleMute: () => void;
  sendImage: (file: File) => Promise<RealtimeImageResult>;
  /** Sessizlik uyarısında "Devam et": sayaç sıfırlanır. */
  keepAlive: () => void;
  setSpeed: (speed: number) => void;
  setPushToTalk: (on: boolean) => void;
  /** Bas-konuş: bas / bırak. */
  holdToTalk: () => void;
  releaseTalk: () => void;
  /** Anlık ses düzeyleri (0-1): mikrofon ve öğretmen. Küre her karede okur. */
  readLevels: () => { input: number; output: number };
};

export const DEFAULT_REALTIME_ENDPOINT = "/api/tutor/realtime-session";

/**
 * Mikrofon ayarları (zorunlu): yankı giderme öğretmenin hoparlörden gelen sesinin "öğrenci konuştu" sanılıp sözü
 * kesmesini önler; gürültü bastırma ve otomatik kazanç kısa Türkçe kelimelerin ("bir", "üç", "yedi") ilk hecesinin
 * kaybolmasını azaltır. Tek kanal: konuşma tanıma için yeterli, bant genişliği az.
 */
export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
};

/** Görselin veri kanalına sığması için denenecek boylar (uzun kenar, kalite). */
const IMAGE_STEPS: readonly [number, number][] = [
  [1280, 0.8],
  [1024, 0.72],
  [800, 0.66],
  [640, 0.6],
  [512, 0.55],
];
/** SCTP üst sınırı bilinmiyorsa RFC 8841 varsayılanı. */
const DEFAULT_MAX_MESSAGE = 65_536;
/** ICE "disconnected" kendiliğinden düzelebilir: bu kadar bekleyip yeniden bağlanmaya geçilir. */
const DISCONNECT_GRACE_MS = 4_000;
/** Yeniden bağlanmada yeni veri kanalının açılması için en çok bekleme. */
const RESUME_OPEN_TIMEOUT_MS = 10_000;
const TICK_RETRY_MS = 3_000;
const KEEPALIVE_LIMIT = 60_000;
/** Bağlantı bildirimi düşerse yeniden deneme (sunucu bekçisi 15 sn içinde bildirim görmezse çağrıyı kapatır). */
const CONNECTED_RETRY_MS = 1_500;
const CONNECTED_TRIES = 4;

function browserDeps(): RealtimeClientDeps {
  return {
    fetch: (...args) => globalThis.fetch(...args),
    getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    createPeerConnection: () => new RTCPeerConnection(),
    createAudio: () => {
      const audio = new Audio();
      audio.autoplay = true;
      return audio;
    },
    createAudioContext: () => {
      const Ctor =
        typeof window !== "undefined"
          ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
          : undefined;
      try {
        return Ctor ? new Ctor() : null;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    requestFrame: (callback) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(() => callback())
        : (setTimeout(callback, 16) as unknown as number),
    cancelFrame: (handle) => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
      clearTimeout(handle);
    },
  };
}

/** Kredi yetmedi (açılışta, bağlantıda ya da sonraki dakikada). "quota" eski sekmelerin koduyla uyumlu. */
function creditCode(code: string | undefined): boolean {
  return code === "INSUFFICIENT_CREDITS" || code === "quota";
}

function problemFor(code: RealtimeFailureCode | string | undefined): RealtimeTutorProblem {
  if (creditCode(code)) return "credits";
  if (code === "max_duration") return "max_duration";
  return "failed";
}

/** Oturumun bitiş sebebi → ekrandaki hâl. */
export function problemForEnd(reason: RealtimeEndReason): RealtimeTutorProblem {
  if (reason === "quota") return "credits";
  if (reason === "max_duration") return "max_duration";
  if (reason === "disconnected" || reason === "watchdog") return "network";
  return "failed";
}

function endMessageCode(reason: RealtimeEndReason, code: string | undefined): RealtimeFailureCode {
  if (reason === "quota" || creditCode(code)) return "quota";
  if (code === "max_duration" || reason === "max_duration") return "max_duration";
  return "failed";
}

function mediaProblem(error: unknown): RealtimeTutorProblem {
  const name = (error as { name?: unknown })?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "mic_denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") return "mic_missing";
  return "failed";
}

export const MIC_DENIED_MESSAGE =
  "Mikrofon izni verilmedi. Adres çubuğundaki kilit simgesinden mikrofona izin ver, sonra yeniden dene.";
export const MIC_MISSING_MESSAGE = "Mikrofon bulunamadı ya da başka bir uygulama kullanıyor. Kontrol edip yeniden dene.";
export const NETWORK_MESSAGE = "Bağlantı koptu. Konuşulanlar sohbete kaydedildi; yeniden başlayabilirsin.";

/** Düzey ölçer: zaman alanındaki RMS, 0-1'e sıkıştırılmış. */
function meter(analyser: AnalyserNode | null, buffer: Uint8Array | null): number {
  if (!analyser || !buffer) return 0;
  analyser.getByteTimeDomainData(buffer as Uint8Array<ArrayBuffer>);
  let sum = 0;
  for (let index = 0; index < buffer.length; index += 1) {
    const sample = (buffer[index]! - 128) / 128;
    sum += sample * sample;
  }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 3.2);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Konuşma hızı yalnız seçeneklerden biri (0.9 / 1 / 1.15); değilse normal. */
export function normalizeSpeed(value: unknown): number {
  return typeof value === "number" && REALTIME_SPEED_VALUES.includes(value) ? value : REALTIME_DEFAULT_SPEED;
}

/** Yeniden bağlanmada konuşmaya geri yüklenen satırlar: son REALTIME_RESUME_TURNS satır, kısaltılmış; görsel notla. */
export function resumeHistory(turns: readonly { role: "user" | "assistant"; text: string }[]): {
  role: "user" | "assistant";
  text: string;
}[] {
  return turns
    .map((turn) => ({
      role: turn.role,
      text: turn.text.trim() === IMAGE_TURN_TEXT ? "(Öğrenci bu noktada bir fotoğraf paylaştı.)" : turn.text.trim(),
    }))
    .filter((turn) => turn.text)
    .slice(-REALTIME_RESUME_TURNS)
    .map((turn) => ({
      role: turn.role,
      text: turn.text.length > REALTIME_RESUME_TURN_CHARS ? `${turn.text.slice(0, REALTIME_RESUME_TURN_CHARS - 1).trimEnd()}…` : turn.text,
    }));
}

/**
 * Sessizlik kararı (saf): ne öğrenci ne öğretmen konuşmadan geçen saniye. 45 sn'de uyarı, 60 sn'de kapanış.
 */
export function idleDecision(quietSeconds: number): "ok" | "warn" | "end" {
  if (quietSeconds >= REALTIME_IDLE_END_SECONDS) return "end";
  if (quietSeconds >= REALTIME_IDLE_WARN_SECONDS) return "warn";
  return "ok";
}

export function useRealtimeTutor(options: UseRealtimeTutorOptions): RealtimeTutorController {
  const endpoint = options.endpoint ?? DEFAULT_REALTIME_ENDPOINT;
  const [status, setStatus] = useState<RealtimeTutorStatus>("idle");
  const [problem, setProblem] = useState<RealtimeTutorProblem | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [access, setAccess] = useState<RealtimeAccess | null>(null);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [lowCredit, setLowCredit] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const [paidMinutes, setPaidMinutes] = useState(0);
  const [minuteSeconds, setMinuteSeconds] = useState(60);
  const [cards, setCards] = useState<BoardCard[]>([]);
  const [reconnecting, setReconnecting] = useState(false);
  const [idleWarning, setIdleWarning] = useState(false);
  const [speed, setSpeedState] = useState(() => normalizeSpeed(options.speed));
  const [pushToTalk, setPushToTalkState] = useState(Boolean(options.pushToTalk));
  const [talkHeld, setTalkHeld] = useState(false);
  const [imagesLeft, setImagesLeft] = useState(REALTIME_IMAGE_MAX);
  const speedRef = useRef(normalizeSpeed(options.speed));
  /** Hız değişikliği bir cevap sürerken istendiyse cevap bitince gönderilir (Realtime kuralı). */
  const pendingSpeedRef = useRef(false);
  const pttRef = useRef(Boolean(options.pushToTalk));
  const pttHoldRef = useRef(false);
  const pttStartedAt = useRef(0);
  const mutedRef = useRef(false);
  const reconnectingRef = useRef(false);
  const lastActivityRef = useRef(0);
  const imagesSentRef = useRef(0);

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const depsRef = useRef<RealtimeClientDeps | null>(null);
  const deps = () => {
    if (!depsRef.current) depsRef.current = { ...browserDeps(), ...(optionsRef.current.deps ?? {}) };
    return depsRef.current;
  };

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const inputMeter = useRef<{ analyser: AnalyserNode; buffer: Uint8Array } | null>(null);
  const outputMeter = useRef<{ analyser: AnalyserNode; buffer: Uint8Array } | null>(null);
  const engineRef = useRef<RealtimeEngine | null>(null);
  const pacerRef = useRef<SpeechPacer | null>(null);
  const frameRef = useRef<number | null>(null);
  const sessionRef = useRef<{
    id: string;
    /** Bağlantının sunucuya bildirildiği an (saat ve dakikalar buradan sayılır); bildirilmeden null. */
    connectedAt: number | null;
    minuteSeconds: number;
    tickLead: number;
    maxSeconds: number;
    warnSeconds: number;
    paidMinutes: number;
    /** Bakiye bir sonraki dakikaya yetiyor mu (sunucunun son cevabı). */
    nextAffordable: boolean;
  } | null>(null);
  const connectedRef = useRef(false);
  /** Bağlantı bildirimi bir kez gönderilir. */
  const reportedRef = useRef(false);
  const warnRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishingRef = useRef(false);
  const activeRef = useRef(false);
  /** Başlatma sırası: React geliştirme modunda bileşen kurulup söküp yeniden kurulur; eski başlatmanın bekleyen adımları yeninin yerine geçmesin. */
  const runRef = useRef(0);
  const pendingSends = useRef<string[]>([]);
  const clockRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishRef = useRef<(reason: RealtimeEndReason, opts?: { serverClosed?: boolean; code?: string }) => Promise<void>>(
    async () => undefined,
  );

  const clearTimers = () => {
    if (frameRef.current !== null) deps().cancelFrame(frameRef.current);
    frameRef.current = null;
    if (clockRef.current) clearInterval(clockRef.current);
    if (tickRef.current) clearTimeout(tickRef.current);
    if (dropRef.current) clearTimeout(dropRef.current);
    if (warnRef.current) clearTimeout(warnRef.current);
    clockRef.current = null;
    tickRef.current = null;
    dropRef.current = null;
    warnRef.current = null;
  };

  /** Yalnız bağlantıyı kapatır (yeniden bağlanmada mikrofon, ses öğesi ve ölçer kalır). */
  const teardownPeer = () => {
    const channel = dcRef.current;
    const pc = pcRef.current;
    dcRef.current = null;
    pcRef.current = null;
    try {
      channel?.close();
    } catch {
      // kapanmış
    }
    try {
      pc?.close();
    } catch {
      // kapanmış
    }
    outputMeter.current = null;
    pendingSends.current = [];
  };

  const teardownMedia = () => {
    try {
      dcRef.current?.close();
    } catch {
      // kapanmış
    }
    try {
      pcRef.current?.close();
    } catch {
      // kapanmış
    }
    micRef.current?.getTracks().forEach((track) => track.stop());
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
    }
    void ctxRef.current?.close().catch(() => undefined);
    dcRef.current = null;
    pcRef.current = null;
    micRef.current = null;
    audioRef.current = null;
    ctxRef.current = null;
    inputMeter.current = null;
    outputMeter.current = null;
    pendingSends.current = [];
  };

  const send = (event: Record<string, unknown>) => {
    const payload = JSON.stringify(event);
    const channel = dcRef.current;
    if (channel && channel.readyState === "open") channel.send(payload);
    else pendingSends.current.push(payload);
  };

  /** Öğretmenin sesle açılan sözünü ekrana iletir; açılmayı bekleyen söz varsa bir sonraki karede yeniden bakar. */
  const pump = () => {
    const pacer = pacerRef.current;
    if (!pacer) return;
    for (const update of pacer.drain(deps().now())) optionsRef.current.onTranscript?.(update);
    if (pacer.active && activeRef.current && !finishingRef.current) {
      if (frameRef.current === null) {
        frameRef.current = deps().requestFrame(() => {
          frameRef.current = null;
          pump();
        });
      }
    }
  };

  /** Ses kesildi: çalan ve sırada bekleyen sözler o an görünen kelimede donar; makine de yalnız duyulanı saklar. */
  const freezeSpeech = () => {
    const pacer = pacerRef.current;
    const engine = engineRef.current;
    if (!pacer) return;
    for (const id of pacer.interrupt(deps().now())) engine?.truncate(id, pacer.frozenText(id) ?? "");
  };

  /** Konuşma hızı: iki cevap arasında `session.update` (cevap sürerken istendiyse cevap bitince). */
  const flushSpeed = () => {
    if (!pendingSpeedRef.current) return;
    const channel = dcRef.current;
    if (!channel || channel.readyState !== "open" || engineRef.current?.responding) return;
    pendingSpeedRef.current = false;
    send({ type: "session.update", session: { type: "realtime", audio: { output: { speed: speedRef.current } } } });
  };

  /** Yeni veri kanalı açılınca oturumun ayarı: bas-konuşta sunucu ses algılaması kapalı; konuşma hızı. */
  const sendSessionSettings = () => {
    send({
      type: "session.update",
      session: {
        type: "realtime",
        audio: {
          input: { turn_detection: pttRef.current ? null : { ...REALTIME_TURN_DETECTION } },
          output: { speed: speedRef.current },
        },
      },
    });
    pendingSpeedRef.current = false;
  };

  /** Mikrofon izi: bas-konuşta yalnız basılıyken açık; değilse sessize alma düğmesine göre. */
  const applyMic = () => {
    const track = micRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = pttRef.current ? pttHoldRef.current : !mutedRef.current;
  };

  const touchActivity = () => {
    lastActivityRef.current = deps().now();
  };

  const apply = (effects: EngineEffect[]) => {
    const now = deps().now();
    for (const effect of effects) {
      if (effect.type !== "status" && effect.type !== "send") lastActivityRef.current = now;
      if (effect.type === "send") send(effect.event);
      else if (effect.type === "transcript") {
        // Öğrencinin sözü geldiği gibi; öğretmeninki sesle eşzamanlı (hız ayarlayıcı üzerinden).
        if (effect.turn.role === "assistant" && pacerRef.current) pacerRef.current.text(effect.turn, now);
        else optionsRef.current.onTranscript?.(effect.turn);
      } else if (effect.type === "audio") {
        if (effect.state === "started") pacerRef.current?.audioStarted(now);
        else if (effect.state === "stopped") pacerRef.current?.audioStopped(now);
        else freezeSpeech();
      } else if (effect.type === "card") {
        setCards((current) => [...current, effect.card]);
        optionsRef.current.onBoardCard?.(effect.card);
      } else if (effect.type === "status" && activeRef.current && !finishingRef.current) {
        setStatus(effect.status);
      }
    }
    pump();
    flushSpeed();
  };

  /** Sunucunun bildirdiği bakiye: kalan süre buradan; kredi göstergesi de aynı değere çekilir. */
  const noteBalance = (balance: number | null | undefined) => {
    if (typeof balance !== "number" || !Number.isFinite(balance)) return;
    setCredits(balance);
    setCreditTotal(balance);
  };

  const attachMeter = (stream: MediaStream, target: typeof inputMeter) => {
    const context = ctxRef.current;
    if (!context) return;
    try {
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      target.current = { analyser, buffer: new Uint8Array(analyser.fftSize) };
    } catch {
      target.current = null;
    }
  };

  /** Sonraki dakika başında /tick; bakiye yetmiyorsa dakikanın son 15 saniyesinde uyarı. */
  const scheduleTick = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.connectedAt === null) return;
    const minute = session.paidMinutes + 1;
    const dueAt = session.connectedAt + ((minute - 1) * session.minuteSeconds - session.tickLead) * 1000;
    const now = deps().now();
    if (tickRef.current) clearTimeout(tickRef.current);
    tickRef.current = setTimeout(() => void runTick(minute), Math.max(0, dueAt - now));
    if (warnRef.current) clearTimeout(warnRef.current);
    warnRef.current = null;
    if (session.nextAffordable) {
      setLowCredit(false);
      return;
    }
    const warnAt = session.connectedAt + (session.paidMinutes * session.minuteSeconds - session.warnSeconds) * 1000;
    warnRef.current = setTimeout(() => {
      if (activeRef.current && !finishingRef.current) setLowCredit(true);
    }, Math.max(0, warnAt - now));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runTick = async (minute: number) => {
    const session = sessionRef.current;
    if (!session || finishingRef.current) return;
    try {
      const response = await deps().fetch(`${endpoint}/tick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, minute, usage: engineRef.current?.usage }),
      });
      const data = (await response.json().catch(() => null)) as RealtimeTickResponse | null;
      if (data?.ok) {
        session.paidMinutes = Math.max(session.paidMinutes, data.minute);
        session.nextAffordable = data.nextAffordable !== false;
        setPaidMinutes(session.paidMinutes);
        noteBalance(data.balance);
        scheduleTick();
        return;
      }
      const code = data && !data.ok ? data.code : undefined;
      // Kredi sonraki dakikaya yetmedi: sunucu eksiye düşürmeden görüşmeyi kapattı; konuşma kaydedilir.
      if (creditCode(code)) {
        await finishRef.current("quota", { serverClosed: true, code });
        return;
      }
      if (code === "max_duration" || code === "session_gone") {
        await finishRef.current(code === "session_gone" ? "watchdog" : code, { serverClosed: true, code });
        return;
      }
    } catch {
      // ağ: yeniden dene
    }
    if (finishingRef.current) return;
    tickRef.current = setTimeout(() => void runTick(minute), TICK_RETRY_MS);
  };

  /**
   * Bağlantı gerçekten kuruldu (veri kanalı açıldı, bağlantı "connected" ya da öğretmenin sesi geldi): sunucuya bir kez
   * bildirilir, ilk dakikanın kredisi o an düşer; saat ve dakikalar buradan sayılır.
   */
  const reportConnected = async () => {
    const session = sessionRef.current;
    if (!session || reportedRef.current || finishingRef.current) return;
    reportedRef.current = true;
    for (let attempt = 0; attempt < CONNECTED_TRIES; attempt += 1) {
      if (finishingRef.current || sessionRef.current !== session) return;
      try {
        const response = await deps().fetch(`${endpoint}/connected`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: session.id }),
        });
        const data = (await response.json().catch(() => null)) as RealtimeConnectedResponse | null;
        if (data?.ok) {
          if (finishingRef.current || sessionRef.current !== session) return;
          session.connectedAt = deps().now();
          session.paidMinutes = Math.max(1, data.minute);
          session.nextAffordable = data.nextAffordable !== false;
          setPaidMinutes(session.paidMinutes);
          noteBalance(data.balance);
          setElapsed(0);
          lastActivityRef.current = deps().now();
          clockRef.current = setInterval(() => {
            const live = sessionRef.current;
            if (!live || live.connectedAt === null) return;
            const now = deps().now();
            const seconds = Math.floor((now - live.connectedAt) / 1000);
            setElapsed((current) => (current === seconds ? current : seconds));
            if (seconds >= live.maxSeconds) {
              void finishRef.current("max_duration");
              return;
            }
            // Sessizlik: konuşma, cevap, bas-konuş ya da yeniden bağlanma sürerken sayaç işlemez.
            if (engineRef.current?.busy || pttHoldRef.current || reconnectingRef.current) lastActivityRef.current = now;
            const idle = idleDecision((now - lastActivityRef.current) / 1000);
            if (idle === "end") {
              void finishRef.current("idle");
              return;
            }
            setIdleWarning((current) => (current === (idle === "warn") ? current : idle === "warn"));
          }, 250);
          scheduleTick();
          return;
        }
        const code = data && !data.ok ? data.code : undefined;
        if (creditCode(code)) {
          await finishRef.current("quota", { serverClosed: true, code });
          return;
        }
        if (code === "session_gone") {
          await finishRef.current("watchdog", { serverClosed: true, code });
          return;
        }
      } catch {
        // ağ: yeniden dene
      }
      await new Promise((resolve) => setTimeout(resolve, CONNECTED_RETRY_MS));
    }
    // Bildirim hiç ulaşmadı: kredi düşmedi; sunucunun bekçisi çağrıyı kapatır. Görüşme burada temizce biter.
    if (!finishingRef.current && sessionRef.current === session) await finishRef.current("error");
  };

  const finish = async (reason: RealtimeEndReason, opts: { serverClosed?: boolean; code?: string } = {}) => {
    if (finishingRef.current || !activeRef.current) return;
    finishingRef.current = true;
    clearTimers();
    // Ses durdu: söz o an görünen kelimede donar (okunmamış kalan metin ekrana basılmaz, sohbete de yazılmaz).
    freezeSpeech();
    pump();
    const session = sessionRef.current;
    const engine = engineRef.current;
    const seconds =
      session && session.connectedAt !== null ? Math.max(0, Math.round((deps().now() - session.connectedAt) / 1000)) : 0;
    teardownMedia();
    // Ekran beklemesin: son hâl hemen; konuşmanın kaydı arkadan gider, sohbet kimliği gelince bildirilir.
    activeRef.current = false;
    reconnectingRef.current = false;
    pttHoldRef.current = false;
    setReconnecting(false);
    setIdleWarning(false);
    setTalkHeld(false);
    setLowCredit(false);
    if (reason === "user" || reason === "replaced") {
      setStatus("ended");
    } else if (reason === "idle") {
      // Uzun sessizlik: temiz bitiş (kredi durdu, konuşma kaydedilir); hata değil.
      setMessage(REALTIME_IDLE_ENDED);
      setStatus("ended");
    } else {
      const next = problemForEnd(reason);
      setProblem(next);
      setMessage(next === "network" ? NETWORK_MESSAGE : REFUSAL_MESSAGE[endMessageCode(reason, opts.code)]);
      setStatus("error");
    }
    let conversationId: string | null = optionsRef.current.conversationId ?? null;
    if (session && engine) {
      const transcript = engine.transcriptForEnd();
      const body = JSON.stringify({
        sessionId: session.id,
        reason,
        connected: connectedRef.current || engine.heard,
        turns: transcript.turns,
        cards: transcript.cards,
        usage: engine.usage,
      });
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await deps().fetch(`${endpoint}/end`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            keepalive: body.length < KEEPALIVE_LIMIT,
          });
          const data = (await response.json().catch(() => null)) as RealtimeEndResponse | null;
          if (data?.ok) {
            conversationId = data.conversationId ?? conversationId;
            break;
          }
          if (response.status < 500) break;
        } catch {
          // bir kez daha
        }
      }
    }
    optionsRef.current.onEnded?.({ conversationId, seconds, reason });
  };
  finishRef.current = finish;

  const fail = (next: RealtimeTutorProblem, text: string) => {
    clearTimers();
    teardownMedia();
    activeRef.current = false;
    setProblem(next);
    setMessage(text);
    setStatus("error");
  };

  /**
   * Yeni RTCPeerConnection + "oai-events" veri kanalı; teklif SDP'sini ve kanalın açılmasını bekleyen sözü döner. Mikrofon
   * izi, ses öğesi ve ölçerler korunur: ilk bağlantıda da yeniden bağlanmada da aynı. `resume`: kanal açılınca açılış
   * cevabı yerine konuşmanın satırları yeni bağlantıya yüklenir (`RealtimeEngine.resumed`).
   */
  const openPeer = async (resume: boolean): Promise<{ sdp: string | undefined; opened: Promise<boolean> }> => {
    const d = deps();
    const mic = micRef.current;
    if (!mic) throw new Error("no_mic");
    const pc = d.createPeerConnection();
    pcRef.current = pc;
    const audio = audioRef.current ?? d.createAudio();
    audioRef.current = audio;
    let settleOpen: (value: boolean) => void = () => undefined;
    const opened = new Promise<boolean>((resolve) => {
      settleOpen = resolve;
    });
    pc.ontrack = (event) => {
      if (pcRef.current !== pc) return;
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => undefined);
      attachMeter(stream, outputMeter);
      connectedRef.current = true;
    };
    pc.onconnectionstatechange = () => {
      // Eski (kapatılmış) bağlantının olayları yok sayılır.
      if (pcRef.current !== pc) return;
      const state = pc.connectionState;
      if (state === "connected") {
        connectedRef.current = true;
        if (dropRef.current) clearTimeout(dropRef.current);
        dropRef.current = null;
        // Merkezi Kredi: ilk dakika bağlantı gerçekten kurulunca düşer (yeniden bağlanmada bir daha düşmez).
        void reportConnected();
      } else if (state === "failed") {
        settleOpen(false);
        void lostConnection();
      } else if (state === "disconnected" && !dropRef.current) {
        dropRef.current = setTimeout(() => {
          dropRef.current = null;
          if (pcRef.current === pc && pc.connectionState !== "connected") void lostConnection();
        }, DISCONNECT_GRACE_MS);
      }
    };
    const track = mic.getAudioTracks()[0];
    if (track) pc.addTrack(track, mic);
    const channel = pc.createDataChannel("oai-events");
    dcRef.current = channel;
    channel.onopen = () => {
      if (dcRef.current !== channel) return;
      connectedRef.current = true;
      for (const payload of pendingSends.current.splice(0)) channel.send(payload);
      // Oturum ayarı (bas-konuş, hız) ilk cevaptan önce.
      sendSessionSettings();
      settleOpen(true);
      if (resume) {
        finishReconnect();
        apply(engineRef.current?.resumed(resumeHistory(engineRef.current.transcriptForEnd().turns)) ?? []);
      } else {
        apply(engineRef.current?.opened() ?? []);
        void reportConnected();
      }
    };
    channel.onmessage = (event) => {
      if (dcRef.current !== channel) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (parsed && typeof parsed === "object") apply(engineRef.current?.handle(parsed as Record<string, unknown>) ?? []);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return { sdp: offer.sdp, opened };
  };

  /** Yeniden bağlanma bitti: ekran canlı hâle döner, sessizlik sayacı sıfırlanır. */
  const finishReconnect = () => {
    reconnectingRef.current = false;
    setReconnecting(false);
    touchActivity();
    const engine = engineRef.current;
    if (engine && activeRef.current && !finishingRef.current) setStatus(engine.status);
  };

  /** Aynı oturuma bir yeniden bağlanma denemesi: "ok" (kanal açıldı), "retry" ya da "gone" (oturum bitti). */
  const resumeOnce = async (sessionId: string): Promise<"ok" | "retry" | "gone"> => {
    try {
      const { sdp, opened } = await openPeer(true);
      const response = await deps().fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sdp,
          conversationId: optionsRef.current.conversationId ?? null,
          prepId: optionsRef.current.prepId ?? null,
          resumeSessionId: sessionId,
          speed: speedRef.current,
        }),
      });
      const data = (await response.json().catch(() => null)) as RealtimeCreateResponse | null;
      if (!data || !data.ok) {
        teardownPeer();
        const code = data && !data.ok ? data.code : undefined;
        return code === "session_gone" || code === "quota" || creditCode(code) ? "gone" : "retry";
      }
      await pcRef.current?.setRemoteDescription({ type: "answer", sdp: data.sdp });
      const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), RESUME_OPEN_TIMEOUT_MS));
      if (await Promise.race([opened, timeout])) return "ok";
      teardownPeer();
      return "retry";
    } catch {
      teardownPeer();
      return "retry";
    }
  };

  /**
   * Bağlantı koptu. Bağlantı hiç kurulmadıysa (ilk dakika düşmedi) görüşme biter (0 Kredi). Kurulduysa mikrofon açık
   * kalır ve aynı oturuma en çok REALTIME_RECONNECT_TRIES kez (1, 2, 4 sn arayla) yeniden bağlanılır; dakikalar sürer,
   * ek kredi düşmez. Hepsi düşerse görüşme "bağlantı koptu" ile kapanır, konuşma kaydedilir.
   */
  const lostConnection = async () => {
    if (finishingRef.current || !activeRef.current || reconnectingRef.current) return;
    const session = sessionRef.current;
    if (!session || session.connectedAt === null) {
      await finishRef.current("disconnected");
      return;
    }
    reconnectingRef.current = true;
    setReconnecting(true);
    setIdleWarning(false);
    // Öğretmenin sözü kesildi: o an görünen kelimede donar.
    freezeSpeech();
    pump();
    teardownPeer();
    for (let attempt = 0; attempt < REALTIME_RECONNECT_TRIES; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, REALTIME_RECONNECT_BASE_MS * 2 ** attempt));
      if (finishingRef.current || sessionRef.current !== session) return;
      const result = await resumeOnce(session.id);
      if (result === "ok") return;
      if (result === "gone") break;
    }
    if (finishingRef.current || sessionRef.current !== session) return;
    reconnectingRef.current = false;
    setReconnecting(false);
    await finishRef.current("disconnected");
  };

  const start = async () => {
    if (activeRef.current) return;
    const d = deps();
    activeRef.current = true;
    const run = ++runRef.current;
    /** Bu başlatma hâlâ geçerli mi (vazgeçilmedi ve yerine yenisi başlamadı). */
    const alive = () => activeRef.current && runRef.current === run;
    finishingRef.current = false;
    connectedRef.current = false;
    reportedRef.current = false;
    reconnectingRef.current = false;
    sessionRef.current = null;
    engineRef.current = new RealtimeEngine();
    pacerRef.current = new SpeechPacer();
    imagesSentRef.current = 0;
    pttHoldRef.current = false;
    mutedRef.current = false;
    setProblem(null);
    setMessage(null);
    setCards([]);
    setElapsed(0);
    setMuted(false);
    setLowCredit(false);
    setCredits(null);
    setPaidMinutes(0);
    setReconnecting(false);
    setIdleWarning(false);
    setTalkHeld(false);
    setImagesLeft(REALTIME_IMAGE_MAX);
    setStatus("connecting");

    let mic: MediaStream;
    try {
      if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia && !optionsRef.current.deps?.getUserMedia) {
        throw Object.assign(new Error("no_media"), { name: "NotFoundError" });
      }
      mic = await d.getUserMedia(MIC_CONSTRAINTS);
    } catch (error) {
      const kind = mediaProblem(error);
      fail(kind, kind === "mic_denied" ? MIC_DENIED_MESSAGE : kind === "mic_missing" ? MIC_MISSING_MESSAGE : REFUSAL_MESSAGE.failed);
      return;
    }
    if (!alive()) {
      mic.getTracks().forEach((track) => track.stop());
      return;
    }
    micRef.current = mic;
    ctxRef.current = d.createAudioContext();
    attachMeter(mic, inputMeter);
    // Bas-konuş açık başladıysa mikrofon basılana kadar kapalı.
    applyMic();

    let answer: Extract<RealtimeCreateResponse, { ok: true }>;
    try {
      const { sdp } = await openPeer(false);
      const response = await d.fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sdp,
          conversationId: optionsRef.current.conversationId ?? null,
          prepId: optionsRef.current.prepId ?? null,
          ...(optionsRef.current.voice ? { voice: optionsRef.current.voice } : {}),
          speed: speedRef.current,
        }),
      });
      const data = (await response.json().catch(() => null)) as RealtimeCreateResponse | null;
      if (!alive()) {
        // Bağlanırken vazgeçti ama sunucu oturumu açtı: hemen kapat (bağlantı bildirilmedi, kredi düşmedi).
        if (data?.ok) {
          void d
            .fetch(`${endpoint}/end`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sessionId: data.sessionId, reason: "user", connected: false, turns: [] }),
              keepalive: true,
            })
            .catch(() => undefined);
        }
        return;
      }
      if (!data || !data.ok) {
        const code = data && !data.ok ? data.code : undefined;
        const text = data && !data.ok ? data.message : REFUSAL_MESSAGE.failed;
        fail(problemFor(code), text);
        return;
      }
      answer = data;
    } catch {
      if (alive()) fail("failed", REFUSAL_MESSAGE.failed);
      return;
    }
    if (!alive()) return;

    sessionRef.current = {
      id: answer.sessionId,
      connectedAt: null,
      minuteSeconds: answer.minuteSeconds,
      tickLead: answer.tickLeadSeconds,
      maxSeconds: answer.maxSeconds,
      warnSeconds: answer.warnSeconds ?? REALTIME_WARN_SECONDS,
      paidMinutes: 0,
      nextAffordable: true,
    };
    setMinuteSeconds(answer.minuteSeconds);
    setAccess(answer.access);
    try {
      await pcRef.current?.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    } catch {
      await finishRef.current("error");
      return;
    }
    // Bağlantı cevaptan önce kurulduysa (veri kanalı çoktan açık) bildirim şimdi gider; yoksa açılınca.
    if (connectedRef.current) void reportConnected();
  };

  const stop = () => {
    if (!activeRef.current) return;
    if (!sessionRef.current) {
      // Bağlanırken vazgeçti: sunucuda oturum yok.
      clearTimers();
      teardownMedia();
      activeRef.current = false;
      setStatus("ended");
      optionsRef.current.onEnded?.({ conversationId: optionsRef.current.conversationId ?? null, seconds: 0, reason: "user" });
      return;
    }
    void finishRef.current("user");
  };

  const toggleMute = () => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    applyMic();
  };

  /** Sessizlik uyarısında "Devam et": sayaç sıfırlanır, uyarı kalkar. */
  const keepAlive = () => {
    touchActivity();
    setIdleWarning(false);
  };

  /** Konuşma hızı (0.9 / 1 / 1.15): görüşme sürerken iki cevap arasında uygulanır. */
  const setSpeed = (value: number) => {
    const next = normalizeSpeed(value);
    speedRef.current = next;
    setSpeedState(next);
    pendingSpeedRef.current = true;
    flushSpeed();
  };

  /** Bas-konuş: açılınca sunucunun ses algılaması kapanır ve mikrofon basılana kadar kapalı; kapanınca eski hâl. */
  const setPushToTalk = (on: boolean) => {
    pttRef.current = on;
    pttHoldRef.current = false;
    setPushToTalkState(on);
    setTalkHeld(false);
    applyMic();
    const channel = dcRef.current;
    if (channel && channel.readyState === "open") {
      send({
        type: "session.update",
        session: { type: "realtime", audio: { input: { turn_detection: on ? null : { ...REALTIME_TURN_DETECTION } } } },
      });
      if (on) send({ type: "input_audio_buffer.clear" });
    }
  };

  const holdToTalk = () => {
    const engine = engineRef.current;
    if (!pttRef.current || pttHoldRef.current || !engine || finishingRef.current || reconnectingRef.current) return;
    pttHoldRef.current = true;
    pttStartedAt.current = deps().now();
    setTalkHeld(true);
    applyMic();
    apply(engine.pressStart());
  };

  const releaseTalk = () => {
    const engine = engineRef.current;
    if (!pttHoldRef.current || !engine) return;
    pttHoldRef.current = false;
    setTalkHeld(false);
    applyMic();
    apply(engine.pressEnd(deps().now() - pttStartedAt.current >= REALTIME_PTT_MIN_MS));
  };

  const sendImage = async (file: File): Promise<RealtimeImageResult> => {
    const channel = dcRef.current;
    const engine = engineRef.current;
    if (!channel || channel.readyState !== "open" || !engine || finishingRef.current) return "failed";
    // Dakika ücretine dahil; görüşme başına sınır (4 Aralık 2026, Burhan).
    if (imagesSentRef.current >= REALTIME_IMAGE_MAX) return "limit";
    const limit = Math.min(
      900_000,
      Math.max(16_000, (pcRef.current as (RTCPeerConnection & { sctp?: { maxMessageSize?: number } | null }) | null)?.sctp?.maxMessageSize || DEFAULT_MAX_MESSAGE),
    );
    for (const [maxSide, quality] of IMAGE_STEPS) {
      const encoded = await encodeImage(file, { maxSide, quality });
      if (!encoded) return "failed";
      const dataUrl = await blobToDataUrl(encoded.blob);
      // Olayın JSON zarfı ~200 bayt.
      if (dataUrl.length + 400 > limit) continue;
      // Kanal bu arada kapandıysa (yeniden bağlanma) hak düşmez.
      if (dcRef.current !== channel || channel.readyState !== "open" || finishingRef.current) return "failed";
      imagesSentRef.current += 1;
      setImagesLeft(Math.max(0, REALTIME_IMAGE_MAX - imagesSentRef.current));
      apply(engine.image(dataUrl));
      return "sent";
    }
    return "failed";
  };

  const readLevels = () => ({
    input: muted ? 0 : meter(inputMeter.current?.analyser ?? null, inputMeter.current?.buffer ?? null),
    output: meter(outputMeter.current?.analyser ?? null, outputMeter.current?.buffer ?? null),
  });

  // Sayfa kapanırken ya da bileşen kalkarken oturum kapanır (sunucu ayrıca bekçiyle kapatır).
  useEffect(() => {
    const onHide = () => {
      if (activeRef.current && sessionRef.current) void finishRef.current("user");
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      if (activeRef.current) {
        if (sessionRef.current) void finishRef.current("user");
        else {
          clearTimers();
          teardownMedia();
          activeRef.current = false;
        }
      }
    };
    // Bir kez kurulur: kapanış işlevleri yalnız ref okur (her çizimde yeniden bağlanırsa oturum erken kapanırdı).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    status,
    problem,
    message,
    access,
    muted,
    elapsed,
    lowCredit,
    credits,
    paidMinutes,
    minuteSeconds,
    cards,
    reconnecting,
    idleWarning,
    speed,
    pushToTalk,
    talkHeld,
    imagesLeft,
    start,
    stop,
    toggleMute,
    sendImage,
    keepAlive,
    setSpeed,
    setPushToTalk,
    holdToTalk,
    releaseTalk,
    readLevels,
  };
}
