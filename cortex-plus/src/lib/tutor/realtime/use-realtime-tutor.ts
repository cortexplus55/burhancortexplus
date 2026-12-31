"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { encodeImage } from "@/lib/upload/compress-image";
import {
  REALTIME_DEFAULT_SPEED,
  REALTIME_IDLE_END_SECONDS,
  REALTIME_IDLE_ENDED,
  REALTIME_IDLE_WARN_SECONDS,
  REALTIME_IMAGE_MAX,
  REALTIME_SPEED_VALUES,
  REALTIME_VOICE_IDS,
  REALTIME_WARN_SECONDS,
  REFUSAL_MESSAGE,
  VOICE_IMAGE_MAX_BYTES,
  VOICE_PTT_TAIL_MS,
  type BoardCard,
  type RealtimeAccess,
  type RealtimeConnectedResponse,
  type RealtimeEndReason,
  type RealtimeEndResponse,
  type RealtimeFailureCode,
  type RealtimeTickResponse,
  type RealtimeVoiceId,
  type VoiceSourceMode,
} from "@/lib/tutor/realtime/config";
import { CAPTURE_MAX_SEGMENT_MS, createBrowserCapture, type CaptureCallbacks, type VoiceCapture } from "@/lib/tutor/realtime/voice-capture";
import { VoiceConversation, type ClientTiming } from "@/lib/tutor/realtime/voice-conversation";
import { elementSink, primeVoiceEngine, sharedAudioContext, type PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import { feedback } from "@/lib/feedback/feedback";
import { readFeedbackPrefs } from "@/lib/feedback/prefs";
import { getNativePlatform, isNativeApp, triggerHaptic } from "@/lib/platform/native";
import { VOICE_GIFT_ENDING_NOTICE } from "@/lib/tutor/realtime/voice-gift-rules";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";
import type { VoiceCreateResponse } from "@/lib/tutor/realtime/session";
import { ActiveVoiceClock } from "./active-clock";
import { setCreditTotal } from "@/lib/credits/wallet-store";

/*
  Canlı sesli öğretmenin istemci kancası. 4 Aralık 2026'dan beri yazı tabanlı ses motoru: sesten sese model ve WebRTC
  yok. Mikrofon yankı giderme, gürültü bastırma ve otomatik kazançla açılır; söz tarayıcıda bulunur (`voice-capture.ts`:
  serbest konuşmada VAD, bas-konuşta yalnız basılıyken kayıt), her söz tur ucuna gider (`voice-conversation.ts`):
  yazıya döküm → asıl metin modeli → cümle cümle ses. Ses sırayla tek ses öğesinde çalar; kelimeler sesle eşzamanlı açılır.

  Yeni kredili oturumlar /activity ile yalnız gönderilen soru ve öğretmenin tamamlanmamış yanıtını sayar.
  Bekleme, duraklatma ve karşılama ücretsizdir. Eski sunucu ve hediye kendi süre kurallarını korur.
  Mikrofon izni verilmezse ya da oturum açılmazsa 0 Kredi. Bakiye sonraki dakikaya yetmiyorsa son 15 sn'de nazik uyarı,
  dakika bitince temiz kapanış.

  Hâller: idle → connecting ("Eğitmene bağlanılıyor...") → listening / thinking / speaking → ended | error.

  Korunan davranışlar (4 Aralık 2026 pro kalite): sessizlik 45 sn uyarı, 60 sn temiz kapanış; konuşma hızı (her tur TTS
  isteğine birebir gider); ses seçimi sonraki görüşmede; bas-konuş; görüşmede en çok REALTIME_IMAGE_MAX fotoğraf
  (dakikaya dahil); ağ ya da sunucu hatasında söz en çok 3 kez yeniden gönderilir ("Yeniden bağlanılıyor...", ek kredi
  yok). Durdur ve araya girme: model ve ses istekleri kesilir, söz o an görünen kelimede donar; okunmamış kısım ne
  ekrana ne sohbete düşer.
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
  /** Hediye görüşme hakkı yok (kullanılmış, tavan dolu, kapalı): kredili yol açık (11 Aralık 2026). */
  | "gift_unavailable"
  | "failed";

export type RealtimeEndResult = { transcriptSaved?: boolean; conversationId: string | null; seconds: number; reason: string };

export type CaptureFactory = (input: {
  context: AudioContext | null;
  stream: MediaStream;
  callbacks: CaptureCallbacks;
  now: () => number;
}) => VoiceCapture | null;

export type RealtimeClientDeps = {
  fetch: typeof fetch;
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  /** Mikrofon işleme için AudioContext (tarayıcıda paylaşılan tek bağlam). */
  createAudioContext: () => AudioContext | null;
  /** Söz yakalayıcı (tarayıcıda Web Audio; testte sahte). */
  createCapture: CaptureFactory;
  /** Cümle sesinin çalıcısı (tarayıcıda tek ses öğesi). */
  createSink: () => PlaybackSink;
  /** Dokunuş anında ses öğesini ve bağlamı açar (iOS). */
  prime: () => void;
  now: () => number;
  /** Bir sonraki karede çağırır (tarayıcıda requestAnimationFrame; yoksa ~16 ms zamanlayıcı). */
  requestFrame: (callback: () => void) => number;
  cancelFrame: (handle: number) => void;
  sleep: (ms: number) => Promise<void>;
};

export type UseRealtimeTutorOptions = {
  /** Sadece bu soru için seçilen tahta satırı. Konuşma metnine ve kalıcı geçmişe eklenmez. */
  pointedStep?: string | null;
  conversationId?: string | null;
  prepId?: string | null;
  documentId?: string | null;
  sourceMode?: VoiceSourceMode;
  /** Yalnız öğretmen onay ekranı bulunan girişlerde. */
  onVoiceChanged?: (voice: RealtimeVoiceId) => void;
  /** Uçların kökü (fikstürde başka bir uç). */
  endpoint?: string;
  onTranscript?: (turn: TranscriptUpdate) => void;
  onBoardCard?: (card: BoardCard) => void;
  onSpeechCheck?: (check: import("@/lib/learning/speech-confirmation").SpeechCheck) => void;
  onDeckRequest?: (request: DeckRequest) => void;
  onEnded?: (result: RealtimeEndResult) => void;
  /** Tur ölçümleri (söz bitişi → ilk ses; sunucu aşamaları). */
  onTiming?: (timing: ClientTiming) => void;
  deps?: Partial<RealtimeClientDeps>;
  /** Öğretmenin sesi (yeni görüşmede; görüşme sürerken değişmez). */
  voice?: RealtimeVoiceId;
  onSessionVoice?: (voice: RealtimeVoiceId) => void;
  /** Başlangıç konuşma hızı (0.9 / 1 / 1.15). */
  speed?: number;
  /** Bas-konuş açık başlasın. */
  pushToTalk?: boolean;
  /**
   * İlk 2 dakika hediye (11 Aralık 2026, T-3). true: öğrenci hediyeyle başlıyor (hak yoksa kredili açılmaz); false:
   * hediye istenmiyor (hediye bittikten sonraki "Devam et"). Verilmezse sunucu karar verir.
   */
  gift?: boolean | null;
  maxPaidMinutes?: number;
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
  activeBilling?: boolean;
  budgetReached?: boolean;
  billingPaused?: boolean;
  /** Etkin görüşmede yalnız ücretlendirilen süre (sn). */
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
  /** Söz gönderilemedi, yeniden deneniyor (ek kredi yok). */
  reconnecting: boolean;
  /** Öğretmen bilgiyi doğruluyor (belge ya da web araması). */
  researching: boolean;
  answerPreview?: string | null;
  hearingPreview?: string | null;
  /** Görüşme sürerken kısa uyarı (söz anlaşılamadı, ses gelmedi …); yeni söz gelince kalkar. */
  notice: string | null;
  /** 45 sn sessizlik: "Hâlâ orada mısın?" uyarısı görünür. */
  idleWarning: boolean;
  /** Konuşma hızı (görüşme sürerken değişir; sonraki cümlelerden itibaren). */
  speed: number;
  /** Bas-konuş açık mı; açıkken öğrenci basılı tutarken konuşur. */
  pushToTalk: boolean;
  /** Bas-konuş tuşu şu an basılı. */
  talkHeld: boolean;
  /** Bu görüşmede kalan fotoğraf hakkı. */
  imagesLeft: number;
  /** Hediye görüşmede kredisiz süre (sn); hediye değilse null. */
  giftSeconds: number | null;
  /** Hediyenin son 15 saniyesi: tek satır uyarı. */
  giftEnding: boolean;
  /** Görüşme nasıl bitti (son bitiş). Hediye süresi bitince "gift". */
  endReason: RealtimeEndReason | null;
  start: (options?: { gift?: boolean | null; conversationId?: string }) => Promise<void>;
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
  /** Bas-konuş kaydını ve son hece beklemesini göndermeden iptal et. */
  cancelTalk?: () => void;
  /** Anlık ses düzeyleri (0-1): mikrofon ve öğretmen. Küre her karede okur. */
  readLevels: () => { input: number; output: number };
  /** Sessizlik, yakalanan söz ve kesilmiş ses yolu birbirinden ayrı gösterilir. */
  getListeningState?: () => "quiet" | "speech" | "unavailable";
  /** Askıdaki bağlamı uyandırır veya takılan ses yolunu aynı akışla yeniden kurar. */
  retryMicrophone?: () => void;
  /**
   * Halkaya dokunma (11 Aralık 2026): öğretmen konuşuyor ya da düşünüyorsa araya girme yoklamasız kesinleşir, hafif
   * titreşim. Öğretmen cevap vermiyorsa false.
   */
  interrupt: () => boolean;
  /** Anlatımı ve altyazıyı bekletir. Mikrofon, dakika ve sessizlik sınırları sürer. */
  paused?: boolean;
  togglePause?: () => boolean;
  /** Son öğretmen cümlesi sadece bu oturumda ve cihazda yeniden dinlenebilir. */
  canReplay?: boolean;
  replay?: () => boolean;
  /** Çip cümlesi öğrencinin sözü olarak gider ("Daha basit anlat", "Örnek ver", "Beni yokla"). */
  sendText: (text: string, quotedStep?: string) => boolean;
};

export const DEFAULT_REALTIME_ENDPOINT = "/api/tutor/realtime-session";

/**
 * Mikrofon ayarları (zorunlu): yankı giderme öğretmenin hoparlörden gelen sesinin "öğrenci konuştu" sanılmasını önler;
 * gürültü bastırma ve otomatik kazanç kısa Türkçe kelimelerin ilk hecesinin kaybolmasını azaltır. Tek kanal.
 */
export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
};

/** Görselin tur isteğine sığması için denenecek boylar (uzun kenar, kalite). */
const IMAGE_STEPS: readonly [number, number][] = [
  [1280, 0.8],
  [1024, 0.72],
  [800, 0.66],
  [640, 0.6],
];
const TICK_RETRY_MS = 3_000;
const KEEPALIVE_LIMIT = 60_000;
/** Bağlantı bildirimi düşerse yeniden deneme (sunucu bekçisi 15 sn içinde bildirim görmezse oturumu kapatır). */
const CONNECTED_RETRY_MS = 1_500;
const CONNECTED_TRIES = 4;
const FRAME_STALL_MS = 2_000;
const MIC_RECOVERY_MS = 8_000;

// Safari, kesinti sırasında "interrupted" da döndürebilir. Kullanıcı dokunana kadar
// sonuçlanmayan resume() yüzünden açılış ekranını veya ücreti bekletmeyelim.
async function wakeMicrophone(context: AudioContext): Promise<void> {
  if (context.state === "running" || context.state === "closed") return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      context.resume(),
      new Promise<void>((resolve) => { timeout = setTimeout(resolve, FRAME_STALL_MS); }),
    ]);
  } catch {
    // Karar, promise sonucuna göre değil, bağlamın gerçekten çalışmasına göre verilir.
  } finally {
    clearTimeout(timeout);
  }
}

function browserDeps(): RealtimeClientDeps {
  return {
    fetch: (...args) => globalThis.fetch(...args),
    getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    createAudioContext: () => sharedAudioContext(),
    createCapture: ({ context, stream, callbacks, now }) => (context ? createBrowserCapture(context, stream, callbacks, now) : null),
    createSink: () => elementSink(),
    prime: () => primeVoiceEngine(),
    now: () => Date.now(),
    requestFrame: (callback) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(() => callback())
        : (setTimeout(callback, 16) as unknown as number),
    cancelFrame: (handle) => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
      clearTimeout(handle);
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/** Kredi yetmedi (açılışta, bağlantıda ya da sonraki dakikada). "quota" eski sekmelerin koduyla uyumlu. */
function creditCode(code: string | undefined): boolean {
  return code === "INSUFFICIENT_CREDITS" || code === "quota";
}

function problemFor(code: RealtimeFailureCode | string | undefined): RealtimeTutorProblem {
  if (creditCode(code)) return "credits";
  if (code === "max_duration") return "max_duration";
  if (code === "gift_unavailable") return "gift_unavailable";
  return "failed";
}

/** Halkaya dokununca hafif titreşim (tercih kapalıysa yok; asla atmaz). */
function tapHaptic(): void {
  try {
    if (!readFeedbackPrefs().haptics) return;
    if (isNativeApp()) {
      void triggerHaptic("light");
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(10);
  } catch {
    // titreşim bir süs
  }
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

function mediaProblem(error: unknown): [kind: RealtimeTutorProblem, message: string] {
  const name = (error as { name?: unknown })?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return ["mic_denied", micDeniedMessage()];
  }
  if (name === "NotSupportedError") {
    return ["mic_missing", "Bu tarayıcıda mikrofon açılamadı. Başka bir tarayıcıda deneyebilirsin."];
  }
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") {
    return ["mic_missing", MIC_MISSING_MESSAGE];
  }
  return ["failed", REFUSAL_MESSAGE.failed];
}

export const MIC_DENIED_MESSAGE =
  "Mikrofon izni verilmedi. Tarayıcının site izinlerinden mikrofonu açıp yeniden dene.";
export const MIC_POLICY_MESSAGE = "Mikrofon izni verilmedi. Bu sayfanın mikrofon erişimi kapalı.";

function micDeniedMessage(): string {
  // Uygulama içindeki web görünümü de sayfa kısıtlamasına tabidir.
  if (typeof document !== "undefined") {
    type Policy = { features?(): string[]; allowsFeature(feature: string): boolean };
    const doc = document as Document & { permissionsPolicy?: Policy; featurePolicy?: Policy };
    try {
      const policy = doc.permissionsPolicy ?? doc.featurePolicy;
      if (policy && (!policy.features || policy.features().includes("microphone")) && policy.allowsFeature("microphone") === false) {
        return MIC_POLICY_MESSAGE;
      }
    } catch {
      // Politika okunamıyorsa platformun izin yardımını göster.
    }
  }
  const platform = getNativePlatform();
  if (platform === "android") {
    return "Mikrofon izni verilmedi. Ayarlar > Uygulamalar > Cortex Plus > İzinler bölümünden mikrofonu aç.";
  }
  if (platform === "ios") {
    return "Mikrofon izni verilmedi. Ayarlar > Gizlilik ve Güvenlik > Mikrofon bölümünden Cortex Plus’ı aç.";
  }
  return MIC_DENIED_MESSAGE;
}

export const MIC_MISSING_MESSAGE = "Mikrofon bulunamadı ya da başka bir uygulama kullanıyor. Kontrol edip yeniden dene.";
export const NETWORK_MESSAGE = "Bağlantı koptu. Son sözler kaydedilmemiş olabilir. Sohbeti kontrol edip yeniden başlayabilirsin.";

/** Konuşma hızı yalnız seçeneklerden biri (0.9 / 1 / 1.15); değilse normal. */
export function normalizeSpeed(value: unknown): number {
  return typeof value === "number" && REALTIME_SPEED_VALUES.includes(value) ? value : REALTIME_DEFAULT_SPEED;
}

/**
 * Sessizlik kararı (saf): ne öğrenci ne öğretmen konuşmadan geçen saniye. 45 sn'de uyarı, 60 sn'de kapanış.
 */
export function idleDecision(quietSeconds: number): "ok" | "warn" | "end" {
  if (quietSeconds >= REALTIME_IDLE_END_SECONDS) return "end";
  if (quietSeconds >= REALTIME_IDLE_WARN_SECONDS) return "warn";
  return "ok";
}

/** Öğretmenin sesi çalarken küre için hafif nabız (gerçek ses ölçülmez: ses öğesi Web Audio'ya bağlanmaz). */
function speakingPulse(now: number): number {
  return 0.28 + 0.22 * Math.abs(Math.sin(now / 140));
}

export function useRealtimeTutor(options: UseRealtimeTutorOptions): RealtimeTutorController {
  const endpoint = options.endpoint ?? DEFAULT_REALTIME_ENDPOINT;
  const [status, setStatus] = useState<RealtimeTutorStatus>("idle");
  const [problem, setProblem] = useState<RealtimeTutorProblem | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [access, setAccess] = useState<RealtimeAccess | null>(null);
  const [muted, setMuted] = useState(false);
  const [budgetReached, setBudgetReached] = useState(false);
  const [activeBilling, setActiveBilling] = useState(false);
  const [billingPaused, setBillingPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [lowCredit, setLowCredit] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const [paidMinutes, setPaidMinutes] = useState(0);
  const [minuteSeconds, setMinuteSeconds] = useState(60);
  const [cards, setCards] = useState<BoardCard[]>([]);
  const [reconnecting, setReconnecting] = useState(false);
  const [researching, setResearching] = useState(false);
  const [answerPreview, setAnswerPreview] = useState<string | null>(null);
  const [hearingPreview, setHearingPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [idleWarning, setIdleWarning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [canReplay, setCanReplay] = useState(false);
  const [speed, setSpeedState] = useState(() => normalizeSpeed(options.speed));
  const [pushToTalk, setPushToTalkState] = useState(Boolean(options.pushToTalk));
  const [talkHeld, setTalkHeld] = useState(false);
  const [imagesLeft, setImagesLeft] = useState(REALTIME_IMAGE_MAX);
  const [giftSeconds, setGiftSeconds] = useState<number | null>(null);
  const [giftEnding, setGiftEnding] = useState(false);
  const [endReason, setEndReason] = useState<RealtimeEndReason | null>(null);
  const speedRef = useRef(normalizeSpeed(options.speed));
  const pttRef = useRef(Boolean(options.pushToTalk));
  const pttHoldRef = useRef(false);
  const mutedRef = useRef(false);
  const reconnectingRef = useRef(false);
  const lastActivityRef = useRef(0);
  const statusRef = useRef<RealtimeTutorStatus>("idle");

  const repeatedStep = useRef<string | undefined>(undefined);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const depsRef = useRef<RealtimeClientDeps | null>(null);
  const deps = () => {
    if (!depsRef.current) depsRef.current = { ...browserDeps(), ...(optionsRef.current.deps ?? {}) };
    return depsRef.current;
  };

  const micRef = useRef<MediaStream | null>(null);
  const unwatchMicRef = useRef<(() => void) | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const enabledAtRef = useRef<number | null>(null);
  const interruptedAtRef = useRef<number | null>(null);
  const reattachedAtRef = useRef<number | null>(null);
  const captureRef = useRef<VoiceCapture | null>(null);
  const conversationRef = useRef<VoiceConversation | null>(null);
  const frameRef = useRef<number | null>(null);
  const sessionRef = useRef<{
    retention?: import("./retention").Retention;
    id: string;
    /** Bağlantının sunucuya bildirildiği an (saat ve dakikalar buradan sayılır); bildirilmeden null. */
    connectedAt: number | null;
    minuteSeconds: number;
    meter?: ActiveVoiceClock;
    tickLead: number;
    maxSeconds: number;
    warnSeconds: number;
    paidMinutes: number;
    /** Bakiye bir sonraki dakikaya yetiyor mu (sunucunun son cevabı). */
    nextAffordable: boolean;
    /** Hediye görüşmede kredisiz süre (sn); hediyede /tick istenmez, süre dolunca görüşme temizce biter. */
    giftSeconds: number | null;
  } | null>(null);
  /** Bağlantı (ilk dakika) sunucuya bildirildi. */
  const connectedRef = useRef(false);
  const warnRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishingRef = useRef(false);
  const activeRef = useRef(false);
  /** Başlatma sırası: React geliştirme modunda bileşen kurulup söküp yeniden kurulur; eski başlatmanın bekleyen adımları yeninin yerine geçmesin. */
  const runRef = useRef(0);
  const clockRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pttOffRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishRef = useRef<(reason: RealtimeEndReason, opts?: { code?: string }) => Promise<void>>(async () => undefined);

  const setLiveStatus = (next: RealtimeTutorStatus) => {
    statusRef.current = next;
    setStatus(next);
  };

  const clearTimers = () => {
    if (frameRef.current !== null) deps().cancelFrame(frameRef.current);
    frameRef.current = null;
    if (clockRef.current) clearInterval(clockRef.current);
    if (tickRef.current) clearTimeout(tickRef.current);
    if (warnRef.current) clearTimeout(warnRef.current);
    if (pttOffRef.current) clearTimeout(pttOffRef.current);
    clockRef.current = null;
    tickRef.current = null;
    warnRef.current = null;
    pttOffRef.current = null;
  };

  const teardownMedia = () => {
    unwatchMicRef.current?.();
    unwatchMicRef.current = null;
    contextRef.current = null;
    enabledAtRef.current = null;
    interruptedAtRef.current = null;
    reattachedAtRef.current = null;
    captureRef.current?.close();
    captureRef.current = null;
    micRef.current?.getTracks().forEach((track) => track.stop());
    micRef.current = null;
  };

  const syncMeter = () => {
    const meter = sessionRef.current?.meter;
    if (!meter || !connectedRef.current || finishingRef.current) return;
    const active = conversationRef.current?.billable === true;
    if (meter.paused === active) setBillingPaused(!active);
    return meter.setActive(active);
  };

  /** Yalnız sesle ilerleyen satırlar açılır. */
  const pump = () => {
    const conversation = conversationRef.current;
    if (!conversation) return;
    void syncMeter();
    setPaused(conversation.paused);
    setCanReplay(conversation.canReplay);
    for (const update of conversation.drain(deps().now())) optionsRef.current.onTranscript?.(update);
    if (conversation.pacing && activeRef.current && !finishingRef.current && frameRef.current === null) {
      frameRef.current = deps().requestFrame(() => {
        frameRef.current = null;
        pump();
      });
    }
  };

  const touchActivity = () => {
    lastActivityRef.current = deps().now();
  };

  /** Mikrofon izi: bas-konuşta yalnız basılıyken (ve son hece payında) açık; değilse sessize alma düğmesine göre. */
  const applyMic = () => {
    const track = micRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = connectedRef.current && (pttRef.current ? pttHoldRef.current : !mutedRef.current);
    enabledAtRef.current = track.enabled ? (enabledAtRef.current ?? deps().now()) : null;
  };

  // Sessiz bir odada bile Web Audio düzenli kare üretir. Sesin genliğine bakarak
  // kesinti kararı vermek sessizce düşünen öğrencinin oturumunu kapatırdı.
  const micFault = (): "lost" | "paused" | null => {
    const track = micRef.current?.getAudioTracks()[0];
    const context = contextRef.current;
    if (!track || track.readyState === "ended" || context?.state === "closed") return "lost";
    if (enabledAtRef.current === null) return null;
    if (track.muted || !track.enabled || (context && context.state !== "running")) return "paused";
    const frameAt = captureRef.current?.core.lastFrameAt;
    const latest = Math.max(enabledAtRef.current, frameAt ?? enabledAtRef.current);
    return context && deps().now() - latest > FRAME_STALL_MS ? "paused" : null;
  };

  const getListeningState: NonNullable<RealtimeTutorController["getListeningState"]> = () => {
    if (!activeRef.current || !connectedRef.current || (!pttRef.current && mutedRef.current) || micFault()) return "unavailable";
    return captureRef.current?.core.speaking ? "speech" : "quiet";
  };

  // Kesilen sözün sonu daha sonra ayrı bir istek olarak gitmesin. Bas-konuşta
  // bırakma zamanlayıcısını da kaldır, mikrofon ancak yeni basışla açılabilir.
  const resetCapture = () => {
    const core = captureRef.current?.core;
    core?.setMuted(true);
    if (pttRef.current) {
      pttHoldRef.current = false;
      setTalkHeld(false);
      if (pttOffRef.current) clearTimeout(pttOffRef.current);
      pttOffRef.current = null;
      applyMic();
    }
    core?.setMuted(!pttRef.current && mutedRef.current);
  };

  const discardCapture = () => {
    const speaking = captureRef.current?.core.speaking;
    resetCapture();
    if (speaking) conversationRef.current?.discardSpeech();
  };

  const cancelTalk = () => {
    if (pttRef.current && (pttHoldRef.current || pttOffRef.current !== null || captureRef.current?.core.speaking)) {
      discardCapture();
    }
  };

  const checkMicrophone = (now: number, retry = false) => {
    const fault = micFault();
    if (!fault) {
      interruptedAtRef.current = null;
      reattachedAtRef.current = null;
      return true;
    }
    if (fault === "lost" || now - (interruptedAtRef.current ?? now) >= MIC_RECOVERY_MS) {
      void finishRef.current("error", { code: "mic_missing" });
      return false;
    }
    const first = interruptedAtRef.current === null;
    if (first) interruptedAtRef.current = now;
    // Aynı kesintide yeniden basılsa bile yarım kayıt başka söze karışmasın.
    if (first || pttHoldRef.current) discardCapture();
    const context = contextRef.current;
    const track = micRef.current?.getAudioTracks()[0];
    if (context && context.state !== "running") {
      if (first || retry) void wakeMicrophone(context);
    } else if (context && track?.enabled && !track.muted &&
      (reattachedAtRef.current === null || (retry && now - reattachedAtRef.current >= FRAME_STALL_MS))) {
      // Mobilde resume() başarılı olsa bile kare akışı dönmeyebilir. Aynı izinli
      // izi bir kez yeniden bağla. İlk kesintinin zaman sınırı aynen kalır.
      reattachedAtRef.current = now;
      try { captureRef.current?.reconnect?.(); } catch { /* Eski bağlantı hâlâ dinleniyor. */ }
    }
    return true;
  };

  const retryMicrophone = () => {
    const context = contextRef.current;
    if (!context || !activeRef.current || !connectedRef.current || finishingRef.current || enabledAtRef.current === null) return;
    if (context.state !== "running") void wakeMicrophone(context);
    else if (micFault() === "paused") checkMicrophone(deps().now(), true);
  };

  /** Sunucunun bildirdiği bakiye: kalan süre buradan; kredi göstergesi de aynı değere çekilir. */
  const noteBalance = (balance: number | null | undefined) => {
    if (typeof balance !== "number" || !Number.isFinite(balance)) return;
    setCredits(balance);
    setCreditTotal(balance);
  };

  /** Sonraki dakika başında /tick; bakiye yetmiyorsa dakikanın son 15 saniyesinde uyarı. */
  const scheduleTick = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.connectedAt === null || session.meter) return;
    // Hediye: dakika istenmez (kesinti öğrenci onaylamadan başlamaz); bitişi saat yönetir.
    if (session.giftSeconds !== null) return;
    const minute = session.paidMinutes + 1;
    const dueAt = session.connectedAt + ((minute - 1) * session.minuteSeconds - session.tickLead) * 1000;
    const now = deps().now();
    if (tickRef.current) clearTimeout(tickRef.current);
    tickRef.current = setTimeout(() => {
      if (sessionRef.current === session) void runTick(minute);
    }, Math.max(0, dueAt - now));
    if (warnRef.current) clearTimeout(warnRef.current);
    warnRef.current = null;
    if (session.nextAffordable) {
      setLowCredit(false);
      return;
    }
    const warnAt = session.connectedAt + (session.paidMinutes * session.minuteSeconds - session.warnSeconds) * 1000;
    warnRef.current = setTimeout(() => {
      if (activeRef.current && !finishingRef.current && sessionRef.current === session) setLowCredit(true);
    }, Math.max(0, warnAt - now));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runTick = async (minute: number) => {
    const session = sessionRef.current;
    if (!session || finishingRef.current) return;
    if (micFault()) return finishRef.current("error", { code: "mic_missing" });
    try {
      const response = await deps().fetch(`${endpoint}/tick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, minute }),
      });
      const data = (await response.json().catch(() => null)) as RealtimeTickResponse | null;
      if (finishingRef.current || sessionRef.current !== session) return;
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
        await finishRef.current("quota", { code });
        return;
      }
      if (code === "max_duration" || code === "session_gone") {
        await finishRef.current(code === "session_gone" ? "watchdog" : code, { code });
        return;
      }
    } catch {
      // ağ: yeniden dene
    }
    if (finishingRef.current || sessionRef.current !== session) return;
    tickRef.current = setTimeout(() => {
      if (sessionRef.current === session) void runTick(minute);
    }, TICK_RETRY_MS);
  };

  /** Saat: geçen süre, oturum tavanı, sessizlik (konuşma, cevap, bas-konuş ya da yeniden deneme sürerken işlemez). */
  const startClock = () => {
    clockRef.current = setInterval(() => {
      const live = sessionRef.current;
      if (!live || live.connectedAt === null) return;
      const now = deps().now();
      if (!checkMicrophone(now)) return;
      const seconds = Math.floor((now - live.connectedAt) / 1000);
      const displayed = live.meter ? Math.floor(live.meter.elapsedMs / 1000) : seconds;
      setElapsed((current) => (current === displayed ? current : displayed));
      if (live.giftSeconds !== null) {
        if (seconds >= live.giftSeconds) {
          void finishRef.current("gift");
          return;
        }
        const ending = seconds >= live.giftSeconds - live.warnSeconds;
        setGiftEnding((current) => (current === ending ? current : ending));
      } else if (seconds >= live.maxSeconds) {
        void finishRef.current("max_duration");
        return;
      }
      if (live.meter) {
        void syncMeter();
        const warn = !live.meter.paused && live.paidMinutes > 0 && !live.nextAffordable &&
          displayed >= live.paidMinutes * live.minuteSeconds - live.warnSeconds;
        setLowCredit(warn);
        // No open microphone or running credit while the learner reads the board.
        // Keep the existing hard session limit and hands-free privacy timeout.
        if (pttRef.current) {
          lastActivityRef.current = now;
          setIdleWarning(false);
          return;
        }
      }
      if (conversationRef.current?.busy || captureRef.current?.core.speaking || pttHoldRef.current || reconnectingRef.current) {
        lastActivityRef.current = now;
      }
      const idle = idleDecision((now - lastActivityRef.current) / 1000);
      if (idle === "end") {
        void finishRef.current("idle");
        return;
      }
      setIdleWarning((current) => (current === (idle === "warn") ? current : idle === "warn"));
    }, 250);
  };

  /**
   * Oturum hazır (mikrofon izni verildi, yakalayıcı kuruldu, oturum açıldı): sunucuya bir kez bildirilir.
   * Etkin sürede karşılama ve ilk soruya kadarki bekleme kredi tüketmez.
   */
  const reportConnected = async () => {
    const session = sessionRef.current;
    if (!session || connectedRef.current || finishingRef.current) return;
    for (let attempt = 0; attempt < CONNECTED_TRIES; attempt += 1) {
      if (finishingRef.current || sessionRef.current !== session) return;
      const context = contextRef.current;
      if (context && context.state !== "running") await wakeMicrophone(context);
      if (finishingRef.current || sessionRef.current !== session) return;
      // "running" tek başına yeterli değil. Henüz ücret başlamadan, ses saklamayan
      // kapalı yakalayıcıya sessiz de olsa kare geldiğini kontrol et.
      const streamReady = () => {
        if (micFault() || micRef.current?.getAudioTracks()[0]?.muted) return false;
        if (!context) return true;
        const at = captureRef.current?.core.lastFrameAt;
        return context.state === "running" && at != null && deps().now() - at <= FRAME_STALL_MS;
      };
      for (let waited = 0; !streamReady() && context?.state === "running" && waited < FRAME_STALL_MS; waited += 40) {
        if (micFault() === "lost") break;
        await deps().sleep(40);
        if (finishingRef.current || sessionRef.current !== session) return;
      }
      if (!streamReady()) {
        return finishRef.current("error", { code: "mic_missing" });
      }
      try {
        const response = await deps().fetch(`${endpoint}/connected`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: session.id }),
        });
        const data = (await response.json().catch(() => null)) as RealtimeConnectedResponse | null;
        if (finishingRef.current || sessionRef.current !== session) return;
        if (data?.ok) {
          connectedRef.current = true;
          // İzin veya bağlantı isteği arka planda tamamlanmış olabilir.
          if (!pttRef.current && document.visibilityState === "hidden") {
            mutedRef.current = true;
            setMuted(true);
          }
          captureRef.current?.core.setMuted(!pttRef.current && mutedRef.current);
          applyMic();
          session.connectedAt = deps().now();
          session.paidMinutes = session.meter ? data.minute : Math.max(1, data.minute);
          session.nextAffordable = data.nextAffordable !== false;
          if (typeof data.giftSeconds === "number" && data.giftSeconds > 0) {
            session.giftSeconds = data.giftSeconds;
            setGiftSeconds(data.giftSeconds);
          }
          setPaidMinutes(session.paidMinutes);
          noteBalance(data.balance);
          setElapsed(0);
          touchActivity();
          if (micFault() === "lost") return finishRef.current("error", { code: "mic_missing" });
          // The greeting drives thinking → speaking → listening. Never
          // present listening before the first response starts.
          startClock();
          scheduleTick();
          conversationRef.current?.greet();
          return;
        }
        const code = data && !data.ok ? data.code : undefined;
        if (creditCode(code)) {
          await finishRef.current("quota", { code });
          return;
        }
        if (code === "session_gone") {
          await finishRef.current("watchdog", { code });
          return;
        }
        if (code === "gift_unavailable") {
          // Hak bu arada gitti (tavan doldu): oturum 0 Kredi ile kapandı; öğrenci kredili yolu seçer.
          await finishRef.current("gift", { code });
          return;
        }
      } catch {
        // ağ: yeniden dene
      }
      await deps().sleep(CONNECTED_RETRY_MS);
    }
    // Bildirim hiç ulaşmadı: kredi düşmedi; sunucunun bekçisi oturumu kapatır. Görüşme burada temizce biter.
    if (!finishingRef.current && sessionRef.current === session) await finishRef.current("error");
  };

  const finish = async (reason: RealtimeEndReason, opts: { code?: string } = {}) => {
    if (finishingRef.current || !activeRef.current) return;
    finishingRef.current = true;
    const closingRun = runRef.current;
    clearTimers();
    // Ses durdu: söz o an görünen kelimede donar (okunmamış kalan metin ekrana basılmaz, sohbete de yazılmaz).
    const conversation = conversationRef.current;
    conversation?.close();
    if (conversation) for (const update of conversation.drain(deps().now())) optionsRef.current.onTranscript?.(update);
    const session = sessionRef.current;
    let seconds = session?.meter ? Math.round(session.meter.elapsedMs / 1000) :
      session && session.connectedAt !== null ? Math.max(0, Math.round((deps().now() - session.connectedAt) / 1000)) : 0;
    session?.meter?.close();
    teardownMedia();
    // Ekran beklemesin: son hâl hemen; konuşmanın kaydı arkadan gider, sohbet kimliği gelince bildirilir.
    activeRef.current = false;
    reconnectingRef.current = false;
    pttHoldRef.current = false;
    // Okunmamış ilk cümle ve geçici mikrofon yazısı hata mesajını örtmesin.
    setAnswerPreview(null);
    setHearingPreview(null);
    setReconnecting(false);
    setResearching(false);
    setIdleWarning(false);
    setTalkHeld(false);
    setLowCredit(false);
    setGiftEnding(false);
    setPaused(false);
    setCanReplay(false);
    setNotice(null);
    setEndReason(reason);
    if (reason === "user" || reason === "replaced") {
      setLiveStatus("ended");
    } else if (opts.code === "spend_limit") {
      setLiveStatus("ended");
      setMessage(REFUSAL_MESSAGE.spend_limit);
    } else if (reason === "gift") {
      // Hediye süresi bitti (ya da hak bu arada gitti): temiz bitiş, konuşma kaydedilir; ekran "Devam et"i sorar.
      if (opts.code === "gift_unavailable") {
        setProblem("gift_unavailable");
        setMessage(REFUSAL_MESSAGE.gift_unavailable);
        setLiveStatus("error");
      } else {
        setMessage(REFUSAL_MESSAGE.gift_over);
        setLiveStatus("ended");
      }
    } else if (reason === "idle") {
      // Uzun sessizlik: temiz bitiş (kredi durdu, konuşma kaydedilir); hata değil.
      setMessage(REALTIME_IDLE_ENDED);
      setLiveStatus("ended");
    } else {
      const next = opts.code === "mic_missing" ? "mic_missing" : problemForEnd(reason);
      setProblem(next);
      setMessage(next === "mic_missing" ? MIC_MISSING_MESSAGE :
        next === "network" ? NETWORK_MESSAGE : REFUSAL_MESSAGE[endMessageCode(reason, opts.code)]);
      setLiveStatus("error");
    }
    let transcriptSaved = false;
    let conversationId: string | null = optionsRef.current.conversationId ?? null;
    if (session) {
      const transcript = conversation?.transcriptForEnd() ?? { turns: [], cards: [] };
      const body = JSON.stringify({
        sessionId: session.id,
        reason,
        connected: connectedRef.current || Boolean(conversation?.heard),
        turns: session.retention?.transcript === false ? [] : transcript.turns,
        cards: session.retention?.board === false ? [] : transcript.cards,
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
            transcriptSaved = data.saved && session.retention?.transcript === true;
            if (session.meter && Number.isFinite(data.seconds)) seconds = data.seconds;
            break;
          }
          if (response.status < 500) break;
        } catch {
          // bir kez daha
        }
      }
    }
    // A delayed /end from the old session must not close its replacement.
    if (runRef.current === closingRun) {
      optionsRef.current.onEnded?.({ conversationId, seconds, reason, ...(session?.retention ? { transcriptSaved } : {}) });
      if (opts.code === "spend_limit") setBudgetReached(true);
    }
  };
  finishRef.current = finish;

  const fail = (next: RealtimeTutorProblem, text: string) => {
    clearTimers();
    teardownMedia();
    activeRef.current = false;
    setProblem(next);
    setMessage(text);
    setLiveStatus("error");
  };

  const start = async (startOptions: { gift?: boolean | null; conversationId?: string } = {}) => {
    if (activeRef.current) return;
    const d = deps();
    // Mikrofon izni beklenirken tercih veya ana ekran değişse bile onaylanan sesi ve kaynağı gönder.
    const { prepId, documentId, sourceMode, voice, onVoiceChanged } = optionsRef.current;
    const conversationId = startOptions.conversationId ?? optionsRef.current.conversationId;
    const gift = startOptions.gift !== undefined ? startOptions.gift : (optionsRef.current.gift ?? null);
    // Dokunuşla başladıysa ses öğesi ve bağlam şimdi açılır (iOS ilk sesi ancak dokunuşla çalar).
    d.prime();
    activeRef.current = true;
    const run = ++runRef.current;
    /** Bu başlatma hâlâ geçerli mi (vazgeçilmedi ve yerine yenisi başlamadı). */
    const alive = () => activeRef.current && runRef.current === run;
    finishingRef.current = false;
    connectedRef.current = false;
    reconnectingRef.current = false;
    sessionRef.current = null;
    conversationRef.current = null;
    pttHoldRef.current = false;
    mutedRef.current = false;
    setProblem(null);
    setMessage(null);
    setNotice(null);
    setPaused(false);
    setCanReplay(false);
    setCards([]);
    setElapsed(0);
    setBudgetReached(false);
    setActiveBilling(false);
    setBillingPaused(false);
    setMuted(false);
    setLowCredit(false);
    setCredits(null);
    setPaidMinutes(0);
    setReconnecting(false);
    setResearching(false);
    setIdleWarning(false);
    setTalkHeld(false);
    setImagesLeft(REALTIME_IMAGE_MAX);
    setGiftSeconds(null);
    setGiftEnding(false);
    setEndReason(null);
    setLiveStatus("connecting");

    let mic: MediaStream;
    try {
      if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia && !optionsRef.current.deps?.getUserMedia) {
        throw Object.assign(new Error("no_media"), { name: "NotFoundError" });
      }
      mic = await d.getUserMedia(MIC_CONSTRAINTS);
    } catch (error) {
      if (!alive()) return;
      fail(...mediaProblem(error));
      return;
    }
    if (!alive()) {
      mic.getTracks().forEach((track) => track.stop());
      return;
    }
    micRef.current = mic;
    const track = mic.getAudioTracks()[0];
    if (!track || track.readyState === "ended") {
      fail("mic_missing", MIC_MISSING_MESSAGE);
      return;
    }
    // getUserMedia ilk izi açık döndürür. Ses yolunu kurmadan kapat.
    track.enabled = false;
    const onInterruption = () => { if (micRef.current === mic) cancelTalk(); };
    track.addEventListener?.("mute", onInterruption);
    track.addEventListener?.("ended", onInterruption);
    unwatchMicRef.current = () => {
      track.removeEventListener?.("mute", onInterruption);
      track.removeEventListener?.("ended", onInterruption);
    };

    // Söz yakalayıcı oturumdan önce kurulur: kurulamazsa sunucuda oturum açılmaz (0 Kredi). Oturum hazır olmadan
    // (ilk dakika bildirilmeden) gelen söz işlenmez: tur ucu onu reddederdi.
    const ready = () => alive() && connectedRef.current && !finishingRef.current;
    const callbacks: CaptureCallbacks = {
      onSpeechStart: (at) => {
        if (!ready()) return;
        touchActivity();
        conversationRef.current?.speechStart(at);
        pump();
      },
      onSegment: (segment) => {
        if (!ready()) return;
        if (segment.source === "ptt") applyMic();
        if (track.muted || track.readyState === "ended" || document.visibilityState === "hidden") {
          conversationRef.current?.discardSpeech();
          return;
        }
        touchActivity();
        conversationRef.current?.segment(segment);
        thinkingCue();
      },
      onSpeechAudio: (pcm, quietMs) => {
        if (ready() && document.visibilityState !== "hidden") conversationRef.current?.speechAudio(pcm, quietMs);
      },
      onDiscard: () => {
        if (!ready()) return;
        applyMic();
        conversationRef.current?.discardSpeech();
      },
    };
    let capture: VoiceCapture | null = null;
    try {
      contextRef.current = d.createAudioContext();
      capture = d.createCapture({ context: contextRef.current, stream: mic, callbacks, now: d.now });
    } catch {
      capture = null;
    }
    if (!capture) {
      fail("mic_missing", MIC_MISSING_MESSAGE);
      return;
    }
    captureRef.current = capture;
    capture.core.setMode(pttRef.current ? "ptt" : "vad");
    // Bağlantı öncesi ses, ilk sözün baş payına veya öğretmenin selamına karışmasın.
    capture.core.setMuted(true);
    applyMic();

    let answer: Extract<VoiceCreateResponse, { ok: true }>;
    try {
      const response = await d.fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(endpoint === DEFAULT_REALTIME_ENDPOINT ? { activeBilling: true } : {}),
          ...(endpoint === DEFAULT_REALTIME_ENDPOINT && optionsRef.current.maxPaidMinutes
            ? { maxPaidMinutes: optionsRef.current.maxPaidMinutes } : {}),
          conversationId: conversationId ?? null,
          prepId: prepId ?? null,
          ...(documentId ? { documentId } : {}),
          ...(sourceMode ? { sourceMode } : {}),
          ...(voice ? { voice } : {}),
          ...(onVoiceChanged && voice ? { requireVoiceMatch: true } : {}),
          speed: speedRef.current,
          ...(gift === true || gift === false ? { gift } : {}),
        }),
      });
      const data = (await response.json().catch(() => null)) as VoiceCreateResponse
        | { ok: false; code: "voice_changed"; voice: string; message: string } | null;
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
      if (data && !data.ok && data.code === "voice_changed") {
        if (response.status !== 409 || !onVoiceChanged || !REALTIME_VOICE_IDS.includes(data.voice)) {
          fail("failed", REFUSAL_MESSAGE.failed);
          return;
        }
        clearTimers();
        teardownMedia();
        activeRef.current = false;
        onVoiceChanged(data.voice);
        setLiveStatus("idle");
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

    if (answer.voice) optionsRef.current.onSessionVoice?.(answer.voice);
    sessionRef.current = {
      id: answer.sessionId,
      retention: answer.retention,
      connectedAt: null,
      minuteSeconds: answer.minuteSeconds,
      tickLead: answer.tickLeadSeconds,
      maxSeconds: answer.maxSeconds,
      warnSeconds: answer.warnSeconds ?? REALTIME_WARN_SECONDS,
      paidMinutes: 0,
      nextAffordable: true,
      giftSeconds: null,
    };
    const currentSession = sessionRef.current;
    if (answer.activeBilling && answer.access !== "gift") {
      setActiveBilling(true);
      setBillingPaused(true);
      currentSession.meter = new ActiveVoiceClock({
        endpoint, sessionId: answer.sessionId, now: d.now, fetch: d.fetch,
        onRenewal: waiting => {
          if (sessionRef.current === currentSession && !finishingRef.current) conversationRef.current?.waitForCredit(waiting);
        },
        onSnapshot: (snapshot) => {
          if (sessionRef.current !== currentSession || finishingRef.current) return;
          currentSession.paidMinutes = snapshot.minute;
          currentSession.nextAffordable = snapshot.nextAffordable;
          setPaidMinutes(snapshot.minute);
          setElapsed(Math.floor(snapshot.activeMs / 1000));
          noteBalance(snapshot.balance);
        },
        onFailure: (code) => {
          if (sessionRef.current !== currentSession || finishingRef.current) return;
          const reason = creditCode(code) || code === "quota" ? "quota" :
            code === "max_duration" || code === "spend_limit" ? "max_duration" : code === "session_gone" ? "watchdog" : "error";
          void finishRef.current(reason, { code });
        },
      });
    }
    setMinuteSeconds(answer.minuteSeconds);
    setAccess(answer.access);
    conversationRef.current = new VoiceConversation({
      endpoint,
      sessionId: answer.sessionId,
      fetch: (...args) => d.fetch(...args),
      now: d.now,
      sink: d.createSink(),
      streamAudio: true,
      liveInput: endpoint === DEFAULT_REALTIME_ENDPOINT,
      speed: () => speedRef.current,
      pointedStep: () => repeatedStep.current ?? optionsRef.current.pointedStep,
      boardCardMax: answer.boardCardMax,
      onPrepared: currentSession.meter ? snapshot => {
        if (sessionRef.current === currentSession && !finishingRef.current) currentSession.meter?.prepared(snapshot);
      } : undefined,
      sleep: d.sleep,
      callbacks: {
        status: (next) => {
          void syncMeter();
          touchActivity();
          if (activeRef.current && !finishingRef.current && connectedRef.current) setLiveStatus(next);
        },
        transcript: (update) => {
          touchActivity();
          optionsRef.current.onTranscript?.(update);
        },
        card: (card) => {
          touchActivity();
          setCards((current) => [...current, card]);
          optionsRef.current.onBoardCard?.(card);
        },
        speechCheck: optionsRef.current.onSpeechCheck ? check => optionsRef.current.onSpeechCheck?.(check) : undefined,
        deckRequest: optionsRef.current.onDeckRequest
          ? (request) => optionsRef.current.onDeckRequest?.(request)
          : undefined,
        researching: (on) => setResearching(on),
        preview: setAnswerPreview,
        hearing: setHearingPreview,
        speed: setSpeed,
        retrying: (on) => {
          reconnectingRef.current = on;
          setReconnecting(on);
        },
        notice: (text) => setNotice(text),
        fatal: (code) => {
          void finishRef.current(code === "quota" ? "quota" : code === "max_duration" || code === "spend_limit"
            ? "max_duration" : "watchdog", { code });
        },
        echo: (on) => captureRef.current?.core.setEcho(on),
        falseTrigger: () => {
          captureRef.current?.core.raiseEchoGuard();
        },
        wake: () => pump(),
        timing: (timing) => optionsRef.current.onTiming?.(timing),
      },
    });
    conversationRef.current.setPushToTalk(pttRef.current);
    await reportConnected();
  };

  const stop = () => {
    if (!activeRef.current) return;
    if (!sessionRef.current) {
      // Bağlanırken vazgeçti: sunucuda oturum yok.
      clearTimers();
      teardownMedia();
      activeRef.current = false;
      setLiveStatus("ended");
      optionsRef.current.onEnded?.({ conversationId: optionsRef.current.conversationId ?? null, seconds: 0, reason: "user" });
      return;
    }
    void finishRef.current("user");
  };

  const toggleMute = () => {
    if (mutedRef.current && document.visibilityState === "hidden") return;
    mutedRef.current = !mutedRef.current;
    if (mutedRef.current) setHearingPreview(null);
    setMuted(mutedRef.current);
    const midSpeech = Boolean(captureRef.current?.core.speaking);
    captureRef.current?.core.setMuted(mutedRef.current);
    // Yarım söz atıldıysa konuşma yöneticisi de bırakır (bekletilen öğretmen sürdürür).
    if (midSpeech && mutedRef.current) conversationRef.current?.discardSpeech();
    applyMic();
    if (!mutedRef.current) retryMicrophone();
  };

  /** Sessizlik uyarısında "Devam et": sayaç sıfırlanır, uyarı kalkar. */
  const keepAlive = () => {
    touchActivity();
    setIdleWarning(false);
  };

  /** Konuşma hızı (0.9 / 1 / 1.15): sonraki cümlelerin seslendirme isteğine birebir gider. */
  const setSpeed = (value: number) => {
    const next = normalizeSpeed(value);
    speedRef.current = next;
    setSpeedState(next);
  };

  /** Bas-konuş: açılınca ses algılama kapanır ve mikrofon basılana kadar kapalı; kapanınca serbest konuşma. */
  const setPushToTalk = (on: boolean) => {
    if (on === pttRef.current) return;
    pttRef.current = on;
    conversationRef.current?.setPushToTalk(on);
    pttHoldRef.current = false;
    if (pttOffRef.current) clearTimeout(pttOffRef.current);
    pttOffRef.current = null;
    // Bas-konuşta izin yalnız basılıyken geçerli. Serbest konuşmaya dönünce önceki susturmayı koru.
    const midSpeech = Boolean(captureRef.current?.core.speaking);
    captureRef.current?.core.setMuted(!connectedRef.current || (!on && mutedRef.current));
    setMuted(!on && mutedRef.current);
    setPushToTalkState(on);
    setTalkHeld(false);
    captureRef.current?.core.setMode(on ? "ptt" : "vad");
    // Kip değişince yarım söz atılır: konuşma yöneticisi de bırakır (bekletilen öğretmen sürdürür).
    if (midSpeech) conversationRef.current?.discardSpeech();
    applyMic();
    if (!on) retryMicrophone();
  };

  /** Bas-konuş: basınca öğretmen hemen susar, kayıt başlar. */
  const holdToTalk = () => {
    const capture = captureRef.current;
    if (!pttRef.current || pttHoldRef.current || !capture || finishingRef.current || !connectedRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    deps().prime();
    if (pttOffRef.current) clearTimeout(pttOffRef.current);
    pttOffRef.current = null;
    pttHoldRef.current = true;
    setTalkHeld(true);
    applyMic();
    retryMicrophone();
    // Kesinti denetimi basışı iptal etmişse yarım söz başlatma.
    if (!pttHoldRef.current || captureRef.current !== capture) return;
    capture.core.pressStart(deps().now());
    tapHaptic();
    // Kaybolan pointerup olayı mikrofonu sınırsız süre açık tutmasın.
    pttOffRef.current = setTimeout(() => {
      if (captureRef.current === capture) releaseTalk();
    }, CAPTURE_MAX_SEGMENT_MS);
  };

  /** Bırakınca kayıt VOICE_PTT_TAIL_MS (son hece) daha sürer, sonra söz gider ve mikrofon kapanır. */
  const releaseTalk = () => {
    const capture = captureRef.current;
    if (!pttHoldRef.current || !capture) return;
    pttHoldRef.current = false;
    setTalkHeld(false);
    capture.core.pressEnd(deps().now());
    if (pttOffRef.current) clearTimeout(pttOffRef.current);
    pttOffRef.current = setTimeout(() => {
      if (captureRef.current !== capture || pttHoldRef.current) return;
      pttOffRef.current = null;
      applyMic();
      capture.core.finishPress(deps().now());
    }, VOICE_PTT_TAIL_MS + 60);
  };

  const sendImage = async (file: File): Promise<RealtimeImageResult> => {
    const conversation = conversationRef.current;
    if (!conversation || finishingRef.current || !connectedRef.current) return "failed";
    // Dakika ücretine dahil; görüşme başına sınır (4 Aralık 2026, Burhan).
    if (conversation.imagesLeft <= 0) return "limit";
    for (const [maxSide, quality] of IMAGE_STEPS) {
      const encoded = await encodeImage(file, { maxSide, quality });
      if (!encoded) return "failed";
      if (encoded.blob.size > VOICE_IMAGE_MAX_BYTES) continue;
      if (conversationRef.current !== conversation || finishingRef.current) return "failed";
      touchActivity();
      const result = conversation.sendImage(encoded.blob);
      setImagesLeft(conversation.imagesLeft);
      pump();
      return result;
    }
    return "failed";
  };

  /**
   * Öğrencinin sözü bitti: halka "düşünüyor"a geçer (durum hemen), çok kısa yumuşak bir ton çalar (ses tercihi kapalıysa
   * yok). Ton mikrofona söz olarak dönmesin diye yakalayıcının yankı eşiği kısa bir süre yüksek tutulur.
   */
  const thinkingCue = () => {
    const capture = captureRef.current;
    capture?.core.setEcho(true);
    feedback("thinking");
    setTimeout(() => {
      // Öğretmen bu arada konuşmaya başladıysa eşik zaten yüksek kalmalı.
      if (captureRef.current === capture && statusRef.current !== "speaking") capture?.core.setEcho(false);
    }, 280);
  };

  const interrupt = (): boolean => {
    const conversation = conversationRef.current;
    if (!conversation || finishingRef.current || !connectedRef.current) return false;
    const cut = conversation.interruptNow();
    if (!cut) return false;
    tapHaptic();
    touchActivity();
    setResearching(false);
    setLiveStatus("listening");
    pump();
    return true;
  };

  const control = (action: "togglePause" | "replay"): boolean => {
    const conversation = conversationRef.current;
    if (!conversation || finishingRef.current || !connectedRef.current) return false;
    if (action === "replay" || conversation.paused) deps().prime();
    if (!conversation[action]()) return false;
    keepAlive();
    return true;
  };

  const sendText = (text: string, quotedStep?: string): boolean => {
    const conversation = conversationRef.current;
    if (!conversation || finishingRef.current || !connectedRef.current) return false;
    deps().prime();
    // sendText takes its selection snapshot synchronously, before recording
    // the user turn. A retry must not leak its quote into a future voice turn.
    repeatedStep.current = quotedStep;
    let sent: boolean;
    try { sent = conversation.sendText(text); }
    finally { repeatedStep.current = undefined; }
    if (sent) {
      // Çip veya yazılı soru bekleyen mikrofon sözünün yerine geçti.
      if (captureRef.current?.core.speaking) resetCapture();
      touchActivity();
      thinkingCue();
      pump();
    }
    return sent;
  };

  const readLevels = () => ({
    input: muted ? 0 : (captureRef.current?.core.inputLevel ?? 0),
    output: statusRef.current === "speaking" ? speakingPulse(deps().now()) : 0,
  });

  // Sayfa kapanırken ya da bileşen kalkarken oturum kapanır (sunucu ayrıca bekçiyle kapatır).
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        retryMicrophone();
      } else if (pttRef.current) {
        // Son hece beklenirken de iptal et. Dönüşte yeni bir basış gerekir.
        cancelTalk();
      } else if (activeRef.current && !mutedRef.current) {
        // Eller serbest tercihi korunur. Yarım sözü sil, öğrenci açana kadar kapalı kal.
        toggleMute();
      }
    };
    const onHide = () => {
      // Also cancel in-flight microphone permission and /create on bfcache entry.
      if (activeRef.current) void finishRef.current("user");
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("blur", cancelTalk);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("blur", cancelTalk);
      document.removeEventListener("visibilitychange", onVisibility);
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
    activeBilling,
    budgetReached,
    billingPaused,
    elapsed,
    lowCredit,
    credits,
    paidMinutes,
    minuteSeconds,
    cards,
    reconnecting,
    researching,
    answerPreview: status === "thinking" && !reconnecting ? answerPreview : null,
    hearingPreview: status === "listening" && !muted && !reconnecting ? hearingPreview : null,
    notice,
    idleWarning,
    speed,
    pushToTalk,
    talkHeld,
    imagesLeft,
    giftSeconds,
    giftEnding,
    endReason,
    start,
    stop,
    toggleMute,
    sendImage,
    keepAlive,
    setSpeed,
    setPushToTalk,
    holdToTalk,
    releaseTalk,
    cancelTalk,
    readLevels,
    getListeningState,
    retryMicrophone,
    interrupt,
    paused,
    togglePause: () => control("togglePause"),
    canReplay,
    replay: () => control("replay"),
    sendText,
  };
}

/** Hediyenin son saniyeleri uyarısı (görüşmenin üst satırının altında tek satır). */
export const GIFT_ENDING_NOTICE = VOICE_GIFT_ENDING_NOTICE;
