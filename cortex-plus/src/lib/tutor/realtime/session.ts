import { effectiveRetention, type Consent, type Retention } from "./retention";
import type { LessonMemory } from "./lesson-memory";
import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { deductCredits, refundCreditsByKey, type DeductResult } from "@/lib/credits/service";
import { readVoiceBalance, resolveRealtimeAccess } from "@/lib/tutor/realtime/access";
import {
  GRACE_MS,
  MINUTE_MS,
  voiceActivity,
  voiceWallExpired,
  billedSeconds,
  chargedMinutes,
  coveredMinutes,
  giftMinuteKey,
  minuteChargeKey,
  nextMinuteAffordable,
  paidUntilMs,
  refundPlan,
  technicalEnd,
  tickDecision,
  turnWindowOpen,
  watchdogDueMs,
  type MinuteCharge,
} from "@/lib/tutor/realtime/billing";
import {
  BOARD_CARD_MAX,
  END_REASONS,
  REALTIME_MAX_SESSION_SECONDS,
  REALTIME_MINUTE_CREDITS,
  REALTIME_MAX_MINUTES,
  REALTIME_MINUTE_SECONDS,
  REALTIME_TICK_LEAD_SECONDS,
  REALTIME_VOICE_IDS,
  REALTIME_WARN_SECONDS,
  VOICE_SOURCE_MODES,
  REFUSAL_MESSAGE,
  TRANSCRIPT_MAX_TURNS,
  insufficientVoiceMessage,
  type RealtimeAccess,
  type RealtimeActivityResponse,
  type RealtimeConnectedResponse,
  type RealtimeEndReason,
  type RealtimeEndResponse,
  type RealtimeFailure,
  type RealtimeFailureCode,
  type RealtimeMinuteOk,
  type RealtimeTickResponse,
  realtimeVoice,
} from "@/lib/tutor/realtime/config";
import { loadVoiceContext, saveVoiceConversation, type VoiceContext } from "@/lib/tutor/realtime/persist";
import { defaultRealtimeStore, type RealtimeSessionState, type RealtimeStore } from "@/lib/tutor/realtime/store";
import { composeSavedTurns, sanitizeCards, type SavedTurn } from "@/lib/tutor/realtime/transcript";
import { teacherCharacterByVoice } from "@/lib/teacher/characters";
import { claimVoiceGift, releaseVoiceGift, voiceGiftStatus } from "@/lib/tutor/realtime/voice-gift";
import {
  VOICE_GIFT_CAP_MESSAGE,
  VOICE_GIFT_MINUTES,
  VOICE_GIFT_SECONDS,
  type VoiceGiftStatus,
} from "@/lib/tutor/realtime/voice-gift-rules";

/*
  Canlı sesli öğretmenin sunucu akışı (21 Kasım 2026; ücret 3 Aralık 2026 Merkezi Kredi; 4 Aralık 2026'dan beri yazı
  tabanlı ses motoru: sözler /turn ucunda işlenir). Uçlar (/realtime-session, /connected, /tick, /end, /turn) ve bekçi bu
  dosyadaki işlevleri çağırır; uç dosyaları yalnız kimlik, bayrak ve hız sınırını
  yapar. Bağımlılıklar (`RealtimeDeps`) dışarıdan verilebilir: birim testleri sahteyle, fikstür ucu kimliksiz ve kredisiz
  bir yolla aynı kodu koşar.

  Kural özeti (ayrıntı `billing.ts`):
  - Açılış: paket kilidi yok. Kurucu muaf; öbür herkesin bakiyesi bir dakikaya (15 Kredi) yetmeli, yetmiyorsa
    `INSUFFICIENT_CREDITS` (hiçbir şey düşmez). Açılışta OpenAI'ye istek gitmez; kredi açılışta DÜŞMEZ.
  - Etkin süreli oturumda /connected ücretsizdir. /activity ilk soruda dakikayı başlatır. Biriken etkin süre
    ücretli pencereyi doldurana kadar duraklatıp sürdürmek yeni dakika başlatmaz.
  - Eski sekmelerde /connected: oturum hazır olunca (mikrofon izni ve açılıştan sonra) ilk dakikanın 15 Kredisi düşer. Yetmezse görüşme kapanır
    (`INSUFFICIENT_CREDITS`).
  - /tick: dakika başlayınca (sunucu saatiyle) o dakikanın 15 Kredisi düşer, aynı dakika ikinci kez kesilmez; yetmezse
    eksiye düşürmeden görüşme kapanır (402). Cevap bir sonraki dakikaya bakiyenin yetip yetmediğini söyler (istemci son
    15 sn'de uyarır).
  - Bekçi: bağlantı 15 sn içinde bildirilmezse (0 Kredi) ya da ödenen sürenin bitiminden 15 sn sonra yeni dakika yoksa
    çağrıyı kapatır.
  - /end: çağrıyı kapatır, ilk 5 sn'de teknik hatayla kopan görüşmenin ilk dakikasını iade eder, konuşmayı sohbete
    yazar, gider satırlarını kaydeder (her biri bir kez).
  - Aynı öğrencinin açık oturumu varsa yenisi açılırken eskisi kapanır (sayfa yenilendi, ikinci sekme).
  - İlk 2 dakika hediye (11 Aralık 2026, T-3; `voice-gift.ts`): hakkı duran öğrencinin oturumu "gift" açılır (bakiye
    gerekmez). Hak /connected'da alınır; ilk iki dakika "gift" dakikası olarak yazılır, kredi düşmez. Üçüncü dakika
    istenince görüşme temizce biter (`gift_over`): kesinti öğrenci yeni bir oturumu onaylamadan başlamaz. Bağlantıdan
    sonraki ilk 5 sn'de teknik hatayla biten görüşmede hak geri verilir.
*/

export type MinuteChargeInput = { userId: string; sessionId: string; minute: number; key: string };

export type RealtimeDeps = {
  store: RealtimeStore;
  apiKey: string | undefined;
  now: () => number;
  newId: () => string;
  /** Yanıttan sonra çalışacak iş (uçta `after`). */
  schedule: (task: () => Promise<void>) => void;
  sleep: (ms: number) => Promise<void>;
  access: typeof resolveRealtimeAccess;
  /** Harcanabilir bakiye; okunamazsa null. */
  balance: (service: SupabaseClient, userId: string) => Promise<number | null>;
  /** Dakikanın kredisi (doğrudan kesinti, anahtarla bir kez). */
  charge: (service: SupabaseClient, input: MinuteChargeInput) => Promise<DeductResult>;
  /** Dakikanın iadesi (aynı havuzlara, bir kez). */
  refund: (service: SupabaseClient, input: { userId: string; key: string; reason: string }) => Promise<{ ok: boolean; refunded: number; originalMissing?: true }>;
  loadContext: typeof loadVoiceContext;
  saveConversation: typeof saveVoiceConversation;
  /** İlk 2 dakika hediye. Verilmezse hediye yok (testler ve eski çağıranlar bugünkü kredili yolu koşar). */
  gift?: GiftDeps;
};

export type GiftDeps = {
  status: (service: SupabaseClient, userId: string) => Promise<VoiceGiftStatus>;
  claim: (service: SupabaseClient, input: { userId: string; sessionId: string }) => Promise<VoiceGiftStatus>;
  release: (service: SupabaseClient, input: { userId: string; sessionId: string }) => Promise<boolean>;
};

export function defaultRealtimeDeps(overrides: Partial<RealtimeDeps> = {}): RealtimeDeps {
  return {
    store: defaultRealtimeStore(),
    apiKey: process.env.OPENAI_API_KEY,
    now: () => Date.now(),
    newId: () => randomUUID(),
    schedule: (task) => void task().catch(() => undefined),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    access: resolveRealtimeAccess,
    balance: readVoiceBalance,
    charge: (service, input) =>
      deductCredits(service, {
        userId: input.userId,
        amount: REALTIME_MINUTE_CREDITS,
        featureKey: "live_voice_minute",
        idempotencyKey: input.key,
        metadata: { action_code: "REALTIME_VOICE_MINUTE", session: input.sessionId, minute: input.minute },
      }),
    refund: (service, input) =>
      refundCreditsByKey(service, { userId: input.userId, originalIdempotencyKey: input.key, reason: input.reason }),
    loadContext: loadVoiceContext,
    saveConversation: saveVoiceConversation,
    gift: { status: voiceGiftStatus, claim: claimVoiceGift, release: releaseVoiceGift },
    ...overrides,
  };
}

export type Outcome<T> = { status: number; body: T };

const refusal = (status: number, code: RealtimeFailureCode): Outcome<RealtimeFailure> => ({
  status,
  body: { ok: false, code, message: REFUSAL_MESSAGE[code] },
});

/** Hediye yok (öğrenci hediyeyle başlamak istedi): tavan dolduysa ona özel cümle; kredili yol açık. */
function giftRefusal(status: VoiceGiftStatus | null): Outcome<RealtimeFailure> {
  return {
    status: 409,
    body: {
      ok: false,
      code: "gift_unavailable",
      message: status === "cap" ? VOICE_GIFT_CAP_MESSAGE : REFUSAL_MESSAGE.gift_unavailable,
    },
  };
}

/** 402 `INSUFFICIENT_CREDITS`: gereken (15), mevcut, eksik. */
function insufficient(available: number): Outcome<RealtimeFailure> {
  const have = Math.max(0, Math.trunc(available));
  return {
    status: 402,
    body: {
      ok: false,
      code: "INSUFFICIENT_CREDITS",
      message: insufficientVoiceMessage(have),
      required: REALTIME_MINUTE_CREDITS,
      available: have,
      deficit: Math.max(0, REALTIME_MINUTE_CREDITS - have),
    },
  };
}

export const connectedBodySchema = z.object({
  sessionId: z.string().uuid(),
});

export const activityBodySchema = z.object({
  sessionId: z.string().uuid(),
  active: z.boolean(),
  sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
}).strict();

export const tickBodySchema = z.object({
  sessionId: z.string().uuid(),
  minute: z.number().int().min(2).max(1000),
  /** Eski sekmelerin kullanım alanı: yok sayılır (gider her sözde tur ucunda yazılır). */
  usage: z.unknown().optional(),
});

export const endBodySchema = z.object({
  sessionId: z.string().uuid(),
  reason: z.enum(END_REASONS as unknown as [RealtimeEndReason, ...RealtimeEndReason[]]).default("user"),
  connected: z.boolean().default(true),
  turns: z.array(z.unknown()).max(TRANSCRIPT_MAX_TURNS * 2).default([]),
  cards: z.array(z.unknown()).max(BOARD_CARD_MAX * 4).optional(),
  usage: z.unknown().optional(),
});

/** Yeni ücret modelinin oturumu mu (yayın anında açık kalan eski oturum değil). */
function current(state: RealtimeSessionState): boolean {
  return state.billing === 2 && Array.isArray(state.minutes);
}

function minuteOk(state: RealtimeSessionState, minute: number): Outcome<RealtimeMinuteOk> {
  const gift = state.access === "gift";
  return {
    status: 200,
    body: {
      ok: true,
      minute,
      paidSeconds: gift ? VOICE_GIFT_SECONDS : minute * REALTIME_MINUTE_SECONDS,
      balance: state.exempt ? null : state.balance,
      nextAffordable: nextMinuteAffordable(state.balance, state.exempt),
      ...(gift ? { giftSeconds: VOICE_GIFT_SECONDS } : {}),
    },
  };
}

function activityOk(state: RealtimeSessionState, now: number): Outcome<RealtimeActivityResponse> {
  if (!state.activity) return refusal(400, "failed");
  const { body } = minuteOk(state, state.minutes.length);
  return { status: 200, body: { ...body, ...voiceActivity(state.activity, state.minutes.length, now) } };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Dakikanın kredisi                                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

type ChargeOutcome = { kind: "charged" } | { kind: "insufficient"; available: number } | { kind: "error" };

/** Dakika n'nin kredisini düşer ve durumu günceller (aynı dakika ikinci kez kesilmez). */
async function chargeMinute(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  minute: number,
): Promise<ChargeOutcome> {
  const key = minuteChargeKey(state.id, minute);
  const result = await deps.charge(service, { userId: state.userId, sessionId: state.id, minute, key });
  if (!result.ok) {
    if (result.error === "INSUFFICIENT_CREDITS") return { kind: "insufficient", available: result.available ?? 0 };
    console.warn("realtime_minute_charge_failed", { sessionId: state.id, minute });
    return { kind: "error" };
  }
  if (!state.minutes.some((entry) => entry.minute === minute)) {
    state.minutes.push({ minute, key, charged: result.charged, settle: "charged" });
  }
  state.exempt = state.exempt || result.exempt;
  state.balance = result.exempt ? null : result.balance;
  return { kind: "charged" };
}

/** İade edilecek dakikalar (bir kez). Düşerse satır "charged"da kalır; kayıtta görünür. */
async function refundMinutes(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  entries: MinuteCharge[],
  reason: string,
): Promise<void> {
  for (const entry of entries) {
    try {
      const result = await deps.refund(service, { userId: state.userId, key: entry.key, reason });
      if (result.ok) entry.settle = "refunded";
      else console.warn("realtime_minute_refund_failed", { sessionId: state.id, minute: entry.minute });
    } catch {
      console.warn("realtime_minute_refund_failed", { sessionId: state.id, minute: entry.minute });
    }
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Kapanış: kurala göre iade et (bir kez).                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

// Önce kilit altında kapat. Ücretin durumu bilinmiyorsa aynı kullanıcı,
// oturum ve dakika anahtarına bak. Kayıt yoksa iade edilmiş gibi gösterme.
async function refundUndeliveredMinute(service: SupabaseClient, deps: RealtimeDeps, state: RealtimeSessionState) {
  if (state.status !== "ended" || state.endReason !== "disconnected" || !state.activity) return;
  if (state.pendingDebit === state.minutes.length + 1) {
    const key = minuteChargeKey(state.id, state.pendingDebit);
    const result = await deps.refund(service, { userId: state.userId, key, reason: "voice_reply_cancelled" }).catch(() => null);
    if (result?.ok || result?.originalMissing) delete state.pendingDebit;
    return;
  }
  if (!state.undeliveredMinute) return;
  const entry = state.minutes.at(-1);
  if (!entry || entry.minute !== state.undeliveredMinute || entry.settle !== "charged" ||
      entry.key !== minuteChargeKey(state.id, entry.minute)) return;
  await refundMinutes(service, deps, state, [entry], "voice_reply_cancelled");
  if (entry.settle !== "charged") delete state.undeliveredMinute;
}

/** İptal, kesinti veya oturum yazımı sürerken geldi. Yanıt henüz çıkmadı.
 * İade edilen anahtar yeni bir yanıtı ücretsiz açmasın diye önce oturumu kapat. */
async function cancelUndeliveredMinute(service: SupabaseClient, deps: RealtimeDeps, state: RealtimeSessionState) {
  state.status = "ended";
  state.endedAt = deps.now();
  state.endReason = "disconnected";
  if (!state.pendingDebit) state.undeliveredMinute = state.minutes.length;
  delete state.awaitingActivity;
  if (state.activity) state.activity.since = null;
  if (!await deps.store.put(state) && !await deps.store.put(state)) {
    console.warn("realtime_cancel_close_failed", { sessionId: state.id, minute: state.undeliveredMinute });
    return;
  }
  await refundUndeliveredMinute(service, deps, state);
  if (!state.undeliveredMinute && !state.pendingDebit) await deps.store.put(state);
}

/** Oturumu kapatır (iadeler). Kilit çağıranda. Zaten kapalıysa dokunmaz. */
async function finalize(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  input: { reason: RealtimeEndReason; at: number },
): Promise<RealtimeSessionState> {
  if (state.status === "ended") return state;
  if (state.activity && (state.pendingDebit || state.awaitingActivity)) {
    await cancelUndeliveredMinute(service, deps, state);
    return state;
  }
  if (current(state)) {
    // İlk saniyelerdeki teknik iade ve kullanım raporu da yalnız etkin aralıkları sayar.
    if (state.activity && state.connectedAt !== null) {
      const now = Math.min(input.at, state.connectedAt + REALTIME_MAX_SESSION_SECONDS * 1000);
      state.activity.elapsedMs = voiceActivity(state.activity, state.minutes.length, now).activeMs;
      state.activity.since = null;
    }
    const endedAt = state.connectedAt === null ? input.at
      : state.activity ? state.connectedAt + state.activity.elapsedMs
      : Math.min(input.at, paidUntilMs(state.connectedAt, state.minutes.length));
    const refunds = refundPlan({ connectedAt: state.connectedAt, minutes: state.minutes, endedAt, reason: input.reason });
    await refundMinutes(service, deps, state, refunds, input.reason === "disconnected" || input.reason === "error" ? "grace_disconnect" : "minute_not_started");
    // Hediye: bağlantıdan sonraki ilk saniyelerde teknik hatayla biten görüşmede hak geri verilir (bir kez).
    if (
      state.gift?.claimed &&
      !state.gift.released &&
      state.connectedAt !== null &&
      technicalEnd(input.reason) &&
      endedAt - state.connectedAt < GRACE_MS
    ) {
      const released = deps.gift ? await deps.gift.release(service, { userId: state.userId, sessionId: state.id }).catch(() => false) : false;
      if (released) state.gift.released = true;
      else console.warn("voice_gift_release_failed", { sessionId: state.id });
    }
    state.endedAt = state.activity ? input.at : endedAt;
  } else {
    // Eski oturum (yayın anında açıktı): eski ayırmalar takılı ayırma temizliğiyle öğrenci lehine kapanır.
    state.endedAt = input.at;
  }
  state.status = "ended";
  state.endReason = input.reason;
  return state;
}

async function withLock<T>(
  deps: RealtimeDeps,
  sessionId: string,
  work: () => Promise<T>,
  onBusy: () => T,
): Promise<T> {
  const release = await deps.store.lock(sessionId);
  if (!release) return onBusy();
  try {
    return await work();
  } finally {
    await release().catch(() => undefined);
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bekçi                                                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * Bağlantı penceresinin ya da ödenen sürenin bitiminden sonra çalışır: bağlantı bildirilmediyse ya da süre uzamadıysa
 * (yeni dakika düşmediyse) oturumu kapatır. Durum okunamazsa (Redis ulaşılamıyor) dokunmaz: tur ucu da durumu okuyamadığı
 * için söz işlemez (bedava konuşma kalmaz).
 */
export async function runRealtimeWatchdog(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { sessionId: string; minutesAtSchedule: number; connectedAtSchedule?: boolean; dueAt: number },
): Promise<"extended" | "ended" | "closed" | "unreadable"> {
  const wait = input.dueAt - deps.now();
  if (wait > 0) await deps.sleep(wait);
  const read = await deps.store.get(input.sessionId);
  if (!read.ok) {
    console.warn("realtime_watchdog_unreadable", { sessionId: input.sessionId });
    return "unreadable";
  }
  const moved = (state: RealtimeSessionState) =>
    state.minutes.length > input.minutesAtSchedule || (!input.connectedAtSchedule && state.connectedAt !== null);
  const state = read.value;
  if (!state || state.status === "ended") return "closed";
  if (moved(state)) return "extended";
  return withLock(
    deps,
    input.sessionId,
    async () => {
      const fresh = await deps.store.get(input.sessionId);
      const latest = fresh.ok ? fresh.value : null;
      if (!latest || latest.status === "ended") return "closed" as const;
      if (moved(latest)) return "extended" as const;
      // Bağlantı hiç bildirilmedi: kredi düşmedi, oturum kapanır. Bağlandıysa süre uzamadı.
      await finalize(service, deps, latest, {
        reason: latest.connectedAt === null ? "disconnected" : latest.access === "gift" ? "gift" : "watchdog",
        at: deps.now(),
      });
      await deps.store.put(latest);
      console.info("realtime_session_ended", {
        sessionId: latest.id,
        reason: latest.endReason,
        minutes: chargedMinutes(latest.minutes ?? []),
      });
      return "ended" as const;
    },
    () => "extended" as const,
  );
}

function scheduleWatchdog(service: SupabaseClient, deps: RealtimeDeps, state: RealtimeSessionState): void {
  const dueAt = watchdogDueMs({ startedAt: state.startedAt, connectedAt: state.connectedAt, minutes: state.minutes.length });
  deps.schedule(() =>
    runRealtimeWatchdog(service, deps, {
      sessionId: state.id,
      minutesAtSchedule: state.minutes.length,
      connectedAtSchedule: state.connectedAt !== null,
      dueAt,
    }).then(() => undefined),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Açılış                                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

// Düşük bakiyede yalnız bekleyen iadeyi dene. Yeni ders onaylanmadan açık dersi kapatma.
async function settlePrevious(
  service: SupabaseClient, deps: RealtimeDeps, userId: string, action: "replace" | "refund_only",
): Promise<"ok" | "refunded" | "busy"> {
  const pointer = await deps.store.userSession(userId);
  if (!pointer.ok) return "busy";
  if (!pointer.value) return "ok";
  const previousId = pointer.value;
  return withLock<"ok" | "refunded" | "busy">(
    deps,
    previousId,
    async () => {
      const read = await deps.store.get(previousId);
      if (!read.ok) return "busy";
      const previous = read.value;
      if (!previous || previous.id !== previousId || previous.userId !== userId) return "ok";
      if (previous.status === "active" && previous.activity && (previous.pendingDebit || previous.awaitingActivity)) {
        await cancelUndeliveredMinute(service, deps, previous);
        return previous.pendingDebit || previous.undeliveredMinute ? "busy" : "refunded";
      }
      if (previous.status === "ended") {
        if (!previous.undeliveredMinute && !previous.pendingDebit) return "ok";
        await refundUndeliveredMinute(service, deps, previous);
        if (previous.undeliveredMinute || previous.pendingDebit) return "busy";
        await deps.store.put(previous);
        return "refunded";
      }
      if (action === "replace") {
        await finalize(service, deps, previous, { reason: "replaced", at: deps.now() });
        await deps.store.put(previous);
      }
      return "ok";
    },
    () => "busy",
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Yazı tabanlı ses motoru (4 Aralık 2026): oturum SDP'siz açılır, sözler tur ucunda işlenir                         */
/* ---------------------------------------------------------------------------------------------------------------- */

export const voiceCreateBodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  prepId: z.string().uuid().nullish(),
  documentId: z.string().uuid().nullish(),
  sourceMode: z.enum(VOICE_SOURCE_MODES).optional(),
  requireVoiceMatch: z.boolean().optional(),
  /** Öğretmen karakterinin sesi (yalnız karakter sesleri; 10 Aralık 2026); görüşme boyunca aynı. */
  voice: z.enum(REALTIME_VOICE_IDS).optional(),
  /** Başlangıç konuşma hızı (her tur kendi hızını gönderir). */
  speed: z.number().min(0.5).max(1.5).optional(),
  /**
   * İlk 2 dakika hediye (11 Aralık 2026). true: öğrenci hediyeyle başlıyor (rozet gördü); hak yoksa oturum kredili
   * açılmaz, 409 `gift_unavailable` döner. false: hediye istenmiyor (hediye bittikten sonraki "Devam et").
   * Verilmezse (eski sekme) hak duruyorsa hediye, yoksa kredili.
   */
  gift: z.boolean().optional(),
  activeBilling: z.boolean().optional(),
  maxPaidMinutes: z.number().int().min(1).max(REALTIME_MAX_MINUTES).optional(),
});

export type VoiceCreateResponse =
  | {
      ok: true;
      voice: string;
      sessionId: string;
      access: RealtimeAccess;
      /** Hediye oturumunda kredisiz süre (saniye). */
      giftSeconds?: number;
      activeBilling?: true;
      minuteSeconds: number;
      minuteCredits: number;
      warnSeconds: number;
      maxSeconds: number;
      tickLeadSeconds: number;
      boardCardMax: number;
      retention?: Retention;
    }
  | RealtimeFailure;

/**
 * Oturum açılışında yalnız kredili erişim için bir dakikalık bakiye aranır. Açılış ücretsizdir.
 * İlk dakika etkin sürede ilk soruda, eski istemcilerde bağlantıda başlar. Açılışta OpenAI'ye istek gitmez.
 * yönerge (konu-tarafsız), kayıtlı son mesajlar ve açılış selamı oturum durumuna bir kez yazılır.
 */
export async function createVoiceSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; consent?: Consent; memory?: LessonMemory; body: z.infer<typeof voiceCreateBodySchema> },
): Promise<Outcome<VoiceCreateResponse>> {
  if (!deps.apiKey) return refusal(503, "unavailable");
  const { userId, body } = input;
  const decision = await deps.access(service, userId);
  let access: RealtimeAccess = decision.kind;
  if (access !== "founder") {
    const giftStatus = body.gift !== false && deps.gift ? await deps.gift.status(service, userId).catch(() => "unknown" as const) : null;
    if (giftStatus === "eligible") access = "gift";
    else if (body.gift === true) return giftRefusal(giftStatus);
  }
  let initialBalance: number | null = null;
  if (access === "paid") {
    const balance = await deps.balance(service, userId);
    // Yeni istemci bağlantı anındaki bakiyeyi, eski istemci ilk kesinti sonrasını görür.
    if (body.activeBilling) initialBalance = balance;
    if (balance !== null && balance < REALTIME_MINUTE_CREDITS) {
      const result = await settlePrevious(service, deps, userId, "refund_only");
      if (result === "busy") return refusal(503, "busy");
      if (result !== "refunded") return insufficient(balance);
      const afterRefund = await deps.balance(service, userId) ?? balance;
      if (afterRefund < REALTIME_MINUTE_CREDITS) return insufficient(afterRefund);
      if (body.activeBilling) initialBalance = afterRefund;
    }
  }
  const voice = realtimeVoice(body.voice);
  const prepId = body.sourceMode === "general" ? null : body.prepId ?? null;
  const documentId = body.sourceMode === "general" ? null : body.documentId ?? null;
  let context: VoiceContext;
  try {
    context = await deps.loadContext(service, userId, {
      conversationId: body.conversationId ?? null,
      prepId,
      ...(documentId ? { documentId } : {}),
      ...(body.sourceMode ? { sourceMode: body.sourceMode } : {}),
      character: teacherCharacterByVoice(voice).id,
      ...(input.memory ? { memory: input.memory } : {}),
    });
  } catch {
    return refusal(503, "failed");
  }
  // Yanlış seçimde çalışan oturumu kapatma, hediye ya da ücretli dakika başlatma.
  if (context.source?.unavailable || (prepId && context.prepId !== prepId) ||
      (documentId && !context.source?.documentIds.includes(documentId)) ||
      (body.sourceMode === "only" && !context.source?.documentIds.length)) {
    return refusal(409, "source_unavailable");
  }
  const settled = await settlePrevious(service, deps, userId, "replace");
  if (settled === "busy") return refusal(503, "busy");
  if (settled === "refunded" && body.activeBilling && access === "paid") initialBalance = await deps.balance(service, userId);
  const sessionId = deps.newId();
  const state: RealtimeSessionState = {
    id: sessionId,
    userId,
    billing: 2,
    engine: "text",
    voice,
    access,
    startedAt: deps.now(),
    connectedAt: null,
    status: "active",
    minutes: [],
    exempt: access === "founder",
    ...(body.activeBilling && access !== "gift" && access !== "founder" && body.maxPaidMinutes ? { maxPaidMinutes: body.maxPaidMinutes } : {}),
    balance: initialBalance,
    ...(body.activeBilling && access !== "gift" ? { activity: { elapsedMs: 0, since: null, sequence: 0 } } : {}),
    endedAt: null,
    endReason: null,
    conversationId: context.conversationId,
    prepId: context.prepId,
    source: context.source,
    ...(access === "gift" ? { gift: { claimed: false, released: false } } : {}),
    saved: false,
    savedConversationId: null,
    consent: input.consent,
    instructions: context.instructions,
    knownLevel: context.knownLevel,
    seedHistory: context.seedHistory.slice(-6),
    greeting: context.greeting,
  };
  const stored = (await deps.store.put(state)) && (await deps.store.setUserSession(userId, sessionId));
  if (!stored) return refusal(503, "busy");
  scheduleWatchdog(service, deps, state);
  console.info("voice_session_started", { sessionId, access, engine: "text" });
  return {
    status: 200,
    body: {
      ok: true,
      sessionId,
      voice,
      access,
      ...(access === "gift" ? { giftSeconds: VOICE_GIFT_SECONDS } : {}),
      ...(state.activity ? { activeBilling: true } : {}),
      minuteSeconds: REALTIME_MINUTE_SECONDS,
      minuteCredits: REALTIME_MINUTE_CREDITS,
      warnSeconds: REALTIME_WARN_SECONDS,
      maxSeconds: access === "gift" ? VOICE_GIFT_SECONDS : REALTIME_MAX_SESSION_SECONDS,
      tickLeadSeconds: REALTIME_TICK_LEAD_SECONDS,
      boardCardMax: BOARD_CARD_MAX,
      ...(input.consent ? { retention: effectiveRetention(input.consent, input.consent) } : {}),
    },
  };
}

/**
 * Tur ucunun oturum denetimi: öğrencinin, açık, yazı tabanlı motorun oturumu; bağlantı bildirilmiş ve ödenen süre
 * dolmamış olmalı (`turnWindowOpen`). Değilse ret (söz işlenmez, model çağrılmaz).
 */
export async function loadVoiceTurnState(
  deps: RealtimeDeps,
  input: { userId: string; sessionId: string; purpose?: "greeting" | "listen" | "reply" },
): Promise<VoiceTurnState> {
  // Karşılama hakkı tek kullanımlıktır. Eş zamanlı istekleri aynı kilitte sırala.
  if (input.purpose === "greeting") {
    return withLock<VoiceTurnState>(deps, input.sessionId, () => checkVoiceTurn(deps, input),
      () => ({ ok: false, outcome: refusal(503, "busy") }));
  }
  return checkVoiceTurn(deps, input);
}

type VoiceTurnState = { ok: true; state: RealtimeSessionState } | { ok: false; outcome: Outcome<RealtimeFailure> };

async function checkVoiceTurn(
  deps: RealtimeDeps,
  input: { userId: string; sessionId: string; purpose?: "greeting" | "listen" | "reply" },
): Promise<VoiceTurnState> {
  const read = await deps.store.get(input.sessionId);
  if (!read.ok) return { ok: false, outcome: refusal(503, "busy") };
  const state = read.value;
  if (!state || state.userId !== input.userId || !current(state) || state.engine !== "text") {
    return { ok: false, outcome: refusal(404, "session_gone") };
  }
  if (state.status === "ended") {
    const code = state.endReason === "quota" ? "quota" : state.endReason === "gift" ? "gift_over" : "session_gone";
    return { ok: false, outcome: refusal(409, code) };
  }
  if (state.activity) {
    const now = deps.now();
    if (state.connectedAt === null) return { ok: false, outcome: refusal(409, "session_gone") };
    if (voiceWallExpired(state.connectedAt, now)) return { ok: false, outcome: refusal(409, "max_duration") };
    if (input.purpose === "greeting") {
      if (state.activity.greeted || state.minutes.length) return { ok: false, outcome: refusal(409, "failed") };
      state.activity.greeted = true;
      if (!await deps.store.put(state)) return { ok: false, outcome: refusal(503, "busy") };
    } else if (input.purpose !== "listen" && !voiceActivity(state.activity, state.minutes.length, now).active) {
      // A pause or minute renewal may overtake an upload. No answer is generated.
      // Only the ledger can report exhausted credit, so allow the client to retry.
      return { ok: false, outcome: refusal(503, "busy") };
    }
    return { ok: true, state };
  }
  if (!turnWindowOpen({ connectedAt: state.connectedAt, minutes: state.minutes.length, now: deps.now() })) {
    const code = state.connectedAt === null ? "session_gone" : state.access === "gift" ? "gift_over" : "quota";
    return { ok: false, outcome: refusal(409, code) };
  }
  return { ok: true, state };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bağlantı: ilk dakika                                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function connectRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof connectedBodySchema> },
): Promise<Outcome<RealtimeConnectedResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeConnectedResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId || !current(state)) return refusal(404, "session_gone");
      if (state.status === "ended") return refusal(409, state.endReason === "quota" ? "quota" : "session_gone");
      if (state.activity) {
        const now = deps.now();
        if (state.connectedAt === null) {
          state.connectedAt = now;
          if (!await deps.store.put(state)) return refusal(503, "busy");
        }
        if (voiceWallExpired(state.connectedAt, now)) return refusal(409, "max_duration");
        return activityOk(state, now);
      }
      // Aynı bildirim yeniden geldi: ilk dakika bir kez düşer.
      if (state.connectedAt !== null) return minuteOk(state, state.access === "gift" ? 1 : Math.max(1, state.minutes.length));
      const now = deps.now();
      if (state.access === "gift") return connectGift(service, deps, state, now);
      const charged = await chargeMinute(service, deps, state, 1);
      if (charged.kind === "insufficient") {
        await finalize(service, deps, state, { reason: "quota", at: now });
        await deps.store.put(state);
        return insufficient(charged.available);
      }
      if (charged.kind === "error") {
        // Geçici: istemci yeniden bildirir; gelmezse bekçi bağlantı penceresinde kapatır (0 Kredi).
        return refusal(503, "busy");
      }
      state.connectedAt = now;
      await deps.store.put(state);
      scheduleWatchdog(service, deps, state);
      console.info("realtime_session_connected", { sessionId: state.id, access: state.access });
      return minuteOk(state, 1);
    },
    () => refusal(503, "busy"),
  );
}

/**
 * Hediye oturumunun bağlantısı: hak şimdi alınır (kilit altında). Alındıysa ilk iki dakika "gift" dakikası olarak yazılır
 * (kredi düşmez); alınamadıysa (bu arada tavan doldu, başka hesap aynı kutuyla aldı) oturum 0 Kredi ile kapanır ve
 * öğrenci kredili yolu seçer: kesinti onaysız başlamaz.
 */
async function connectGift(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  now: number,
): Promise<Outcome<RealtimeConnectedResponse>> {
  const status = deps.gift ? await deps.gift.claim(service, { userId: state.userId, sessionId: state.id }).catch(() => "unknown" as const) : "off";
  if (status !== "claimed") {
    await finalize(service, deps, state, { reason: "gift", at: now });
    await deps.store.put(state);
    console.info("voice_gift_unavailable", { sessionId: state.id, status });
    return giftRefusal(status);
  }
  state.gift = { claimed: true, released: false };
  for (let minute = 1; minute <= VOICE_GIFT_MINUTES; minute += 1) {
    state.minutes.push({ minute, key: giftMinuteKey(state.id, minute), charged: 0, settle: "gift" });
  }
  state.connectedAt = now;
  // Hediyeden sonra "Devam et" sorulabilsin diye bakiye okunur (kesinti yok).
  state.balance = await deps.balance(service, state.userId).catch(() => null);
  await deps.store.put(state);
  scheduleWatchdog(service, deps, state);
  console.info("realtime_session_connected", { sessionId: state.id, access: state.access });
  return minuteOk(state, 1);
}

/**
 * Sıra numarası yalnız gecikmiş ve yinelenen istekleri ayırt eder. Süre, bakiye ve dakika kararı sunucuya aittir.
 * Duraklatma geldiğinde sayaç ücretli pencerenin sonunda kalır. Bitişte geçmişe dönük kesinti yapılmaz.
 */
export async function setRealtimeActivity(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof activityBodySchema> },
): Promise<Outcome<RealtimeActivityResponse>> {
  return updateActivity(service, deps, input);
}

/** Only the server can authorize generation. Reuse the normal ledger lock and
 * budget, but do not start the playback clock or advance the browser sequence. */
export async function authorizeVoiceReply(
  service: SupabaseClient,
  deps: RealtimeDeps,
  userId: string,
  sessionId: string,
  signal: AbortSignal,
  phase: "check" | "deliver",
): Promise<RealtimeActivityResponse> {
  const result = await updateActivity(service, deps, { userId, body: { sessionId, active: true, sequence: 0 } }, { signal, phase });
  return result.body;
}

async function updateActivity(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof activityBodySchema> },
  preparing?: { signal: AbortSignal; phase: "check" | "deliver" },
): Promise<Outcome<RealtimeActivityResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeActivityResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId || !current(state) || state.engine !== "text") return refusal(404, "session_gone");
      if (state.status === "ended") return refusal(409, state.endReason === "quota" ? "quota" : "session_gone");
      const clock = state.activity;
      if (!clock || state.access === "gift") return refusal(400, "failed");
      if (state.connectedAt === null) return refusal(409, "session_gone");
      const now = deps.now();
      if (voiceWallExpired(state.connectedAt, now)) {
        await finalize(service, deps, state, { reason: "max_duration", at: now });
        await deps.store.put(state);
        return refusal(409, "max_duration");
      }
      if (state.pendingDebit) {
        await cancelUndeliveredMinute(service, deps, state);
        return refusal(409, "session_gone");
      }
      if (preparing?.signal.aborted) return refusal(409, "failed");
      if (!preparing && body.sequence <= clock.sequence) return activityOk(state, now);
      const { activeMs } = voiceActivity(clock, state.minutes.length, now);
      const nextMinute = body.active && activeMs >= state.minutes.length * MINUTE_MS;
      if (preparing && !nextMinute) return activityOk(state, now);
      // Server-side cap. Even a retried or concurrent activity request cannot
      // buy another minute in this session. Continuation requires a new consent.
      if (nextMinute && state.maxPaidMinutes && state.minutes.length >= state.maxPaidMinutes) {
        return refusal(409, "spend_limit");
      }
      if (preparing?.phase === "check") {
        // Check before generation, then atomically recheck and debit only
        // when the server has actual output. Failed generation stays free.
        if (!state.exempt) {
          const balance = await deps.balance(service, userId).catch(() => null);
          if (balance === null) return refusal(503, "busy");
          if (balance < REALTIME_MINUTE_CREDITS) return insufficient(balance);
        }
        return activityOk(state, now);
      }
      if (nextMinute) {
        // Otomatik yenilemede ayrıca "dur" olayı gelmez. Tamamlanan süreyi
        // yeni dakika ücretinden önce sakla, işlemde geçen zamanı sayma.
        clock.elapsedMs = activeMs;
        clock.since = null;
        state.pendingDebit = state.minutes.length + 1;
        if (!await deps.store.put(state)) return refusal(503, "busy");
        if (preparing?.signal.aborted) {
          delete state.pendingDebit;
          await deps.store.put(state);
          return refusal(409, "failed");
        }
        const charged = await chargeMinute(service, deps, state, state.pendingDebit);
        if (charged.kind === "error") return refusal(503, "busy");
        delete state.pendingDebit;
        if (charged.kind === "insufficient") {
          await finalize(service, deps, state, { reason: "quota", at: now });
          await deps.store.put(state);
          return insufficient(charged.available);
        }
        if (preparing) state.awaitingActivity = state.minutes.length;
      }
      if (!preparing && body.active) delete state.awaitingActivity;
      // Ödeme hizmetini beklerken öğrencinin etkin süresinden harcama.
      const effectiveNow = nextMinute ? deps.now() : now;
      if (!preparing) clock.sequence = body.sequence;
      clock.elapsedMs = activeMs;
      clock.since = body.active && !preparing ? effectiveNow : null;
      // Kayıt doğrulanmadan üretime izin yok. Ağ hatasında aynı dakika ve sıra ile güvenle tekrarlanır.
      const saved = !preparing?.signal.aborted && await deps.store.put(state);
      if ((!saved || preparing?.signal.aborted) && nextMinute) {
        await cancelUndeliveredMinute(service, deps, state);
        return refusal(409, "session_gone");
      }
      if (!saved) return refusal(503, "busy");
      return activityOk(state, effectiveNow);
    },
    () => refusal(503, "busy"),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Dakika                                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function tickRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof tickBodySchema> },
): Promise<Outcome<RealtimeTickResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeTickResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId || !current(state)) return refusal(404, "session_gone");
      if (state.status === "ended") return refusal(409, state.endReason === "quota" ? "quota" : "session_gone");
      const now = deps.now();
      if (state.activity) return refusal(400, "failed");
      if (state.access === "gift" && state.connectedAt !== null) {
        // Hediyenin iki dakikası bağlantıda yazıldı; üçüncü dakika kesinti demektir ve öğrenci onaylamadı: temiz bitiş.
        if (body.minute <= state.minutes.length) return minuteOk(state, 1);
        await finalize(service, deps, state, { reason: "gift", at: now });
        await deps.store.put(state);
        return refusal(409, "gift_over");
      }
      const decision = tickDecision({
        connectedAt: state.connectedAt,
        paidMinutes: state.minutes.length,
        requested: body.minute,
        now,
      });
      if (decision.kind === "already") {
        await deps.store.put(state);
        return minuteOk(state, decision.minute);
      }
      if (decision.kind === "early") return refusal(409, "busy");
      if (decision.kind === "invalid") return refusal(400, "failed");
      if (decision.kind === "max_duration") {
        await finalize(service, deps, state, { reason: "max_duration", at: now });
        await deps.store.put(state);
        return refusal(409, "max_duration");
      }
      const charged = await chargeMinute(service, deps, state, decision.minute);
      if (charged.kind === "insufficient") {
        // Bakiye eksiye düşürülmez: dakika düşmez, görüşme temizce kapanır.
        await finalize(service, deps, state, { reason: "quota", at: now });
        await deps.store.put(state);
        return insufficient(charged.available);
      }
      if (charged.kind === "error") {
        // Geçici hata: istemci yeniden ister; gelmezse bekçi kapatır.
        await deps.store.put(state);
        return refusal(503, "busy");
      }
      await deps.store.put(state);
      scheduleWatchdog(service, deps, state);
      return minuteOk(state, decision.minute);
    },
    () => refusal(503, "busy"),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bitiş                                                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function endRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; consent?: Consent; body: z.infer<typeof endBodySchema> },
): Promise<Outcome<RealtimeEndResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeEndResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId) return refusal(404, "session_gone");
      const now = deps.now();
      if (state.status === "active") await finalize(service, deps, state, { reason: body.reason, at: now });
      else await refundUndeliveredMinute(service, deps, state);

      let messages: SavedTurn[] = [];
      // Production supplies authenticated preferences at both boundaries.
      // The local lesson simulator has no account or persistence.
      const retention = input.consent || state.consent ? effectiveRetention(state.consent, input.consent) : undefined;
      if (!state.saved) {
        const cards = retention && !retention.board ? [] : body.cards;
        const turns = retention && !retention.transcript
          ? (retention.board && sanitizeCards(cards).length ? [{ role: "assistant", text: "Ders özeti" }] : [])
          : body.turns;
        messages = composeSavedTurns(turns, cards, teacherCharacterByVoice(state.voice).id);
        if (messages.length) {
          const saved = await deps.saveConversation(service, {
            userId,
            conversationId: state.conversationId,
            prepId: state.prepId,
            source: state.source,
            retention,
            revision: state.consent?.revision,
            sessionId: state.id,
            messages,
            now,
          });
          if (saved) {
            state.saved = true;
            state.savedConversationId = saved;
          }
        }
      }
      await deps.store.put(state);
      const minutes = current(state) ? chargedMinutes(state.minutes) : 0;
      const covered = current(state) ? coveredMinutes(state.minutes) : 0;
      console.info("realtime_session_ended", {
        sessionId: state.id,
        reason: state.endReason,
        access: state.access,
        chargedMinutes: minutes,
        saved: state.saved,
      });
      return {
        status: 200,
        body: {
          ok: true,
          conversationId: state.savedConversationId ?? state.conversationId,
          seconds: current(state) ? billedSeconds(state.connectedAt, covered,
            state.activity && state.connectedAt !== null ? state.connectedAt + state.activity.elapsedMs : state.endedAt ?? now) : 0,
          chargedMinutes: minutes,
          saved: state.saved,
        },
      };
    },
    () => refusal(503, "busy"),
  );
}
