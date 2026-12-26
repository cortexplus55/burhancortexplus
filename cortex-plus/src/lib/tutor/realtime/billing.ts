import {
  REALTIME_CONNECT_WINDOW_SECONDS,
  REALTIME_MAX_MINUTES,
  REALTIME_MAX_SESSION_SECONDS,
  REALTIME_MINUTE_CREDITS,
  REALTIME_MINUTE_GRACE_SECONDS,
  REALTIME_MINUTE_SECONDS,
  REALTIME_TICK_EARLY_SECONDS,
  REALTIME_WATCHDOG_GRACE_SECONDS,
  type RealtimeEndReason,
  type RealtimeActivitySnapshot,
} from "@/lib/tutor/realtime/config";

/*
  Canlı sesli öğretmenin ücret kuralı (Merkezi Kredi, 3 Aralık 2026, Burhan'ın kararı; 21 Kasım'ın "dakika başında
  ayırma + 5 sn" kuralının yerine). Saf hesap; zaman her yerde SUNUCU saatidir (istemcinin bildirdiği süre ücrete
  girmez).

  - Etkin süreli oturumda ilk soru ile başlar. Beklerken veya duraklatıldığında birikmez.
  - Eski sekmelerde saat bağlantıyla başlar (`connectedAt`: istemci /connected dedi, sunucu o an kaydetti). Oturum açılırken ve mikrofon
    izni beklenirken kredi düşmez; bağlantı kurulmazsa 0 Kredi.
  - Dakika n, bağlantıdan (n − 1) × 60 sn sonra başlar; kredisi (15) o dakika BAŞLAYINCA doğrudan düşer (rezervasyon
    yok). Anahtar `live_voice:<oturum>:min:<n>`: aynı dakika ikinci kez kesilmez. Dakika 1 bağlantı anında.
  - Bağlantıdan sonraki ilk REALTIME_MINUTE_GRACE_SECONDS (5) içinde teknik hatayla (kopma, hata) biten görüşmede ilk
    dakika kendiliğinden iade edilir. Öğrencinin kendi "Durdur"u teknik hata değildir.
  - Saat farkı payıyla erken düşen ama hiç başlamadan biten dakika iade edilir.
  - Bakiye bir sonraki dakikaya yetmezse o dakika düşmez, görüşme temizce kapanır (bakiye eksiye düşmez).
*/

export const MINUTE_MS = REALTIME_MINUTE_SECONDS * 1000;
export const GRACE_MS = REALTIME_MINUTE_GRACE_SECONDS * 1000;
export const TICK_EARLY_MS = REALTIME_TICK_EARLY_SECONDS * 1000;
export const CONNECT_WINDOW_MS = REALTIME_CONNECT_WINDOW_SECONDS * 1000;

/**
 * Düşen dakika: defter anahtarı ve düşen tutar (kurucuda 0). "gift": ilk 2 dakika hediyenin dakikası (11 Aralık 2026);
 * kredi düşmedi, iade ve ödenen dakika sayısına girmez, ama ödenen süreyi (tur penceresi, bekçi) uzatır.
 */
export type MinuteCharge = { minute: number; key: string; charged: number; settle: "charged" | "refunded" | "gift" };

export type ActiveVoiceClock = {
  /** Bitmiş etkin aralıkların toplamı. İstemciden alınmaz. */
  elapsedMs: number;
  /** En son etkin aralığın başlangıcı. Düşünme süresinde null. */
  since: number | null;
  sequence: number;
  greeted?: boolean;
};

export function voiceWallExpired(connectedAt: number, now: number) {
  return now - connectedAt >= REALTIME_MAX_SESSION_SECONDS * 1000;
}

/** Sonlandırma veya duraklatma isteği gecikirse geçmişe dönük dakika kesilmez. */
export function voiceActivity(clock: ActiveVoiceClock, paidMinutes: number, now: number): RealtimeActivitySnapshot {
  const span = clock.since === null ? 0 : Math.max(0, now - clock.since);
  const covered = paidMinutes * MINUTE_MS;
  const activeMs = Math.min(covered, clock.elapsedMs + span);
  return {
    activeBilling: true,
    active: clock.since !== null && activeMs < covered,
    activeMs,
    sequence: clock.sequence,
  };
}

/** Dakikanın defter anahtarı (`deduct_user_credits` / `refund_user_credits`). */
export function minuteChargeKey(sessionId: string, minute: number): string {
  return `live_voice:${sessionId}:min:${minute}`;
}

/** Dakika n'nin başladığı an (ms), bağlantıdan sayılır. */
export function minuteStartMs(connectedAt: number, minute: number): number {
  return connectedAt + (minute - 1) * MINUTE_MS;
}

/** Ödenen sürenin bittiği an: bağlantı + düşen dakika × 60 sn. */
export function paidUntilMs(connectedAt: number, minutes: number): number {
  return connectedAt + Math.max(1, minutes) * MINUTE_MS;
}

/**
 * Bekçinin çağrıyı kapatacağı an: bağlantı henüz bildirilmediyse açılıştan REALTIME_CONNECT_WINDOW_SECONDS sonra,
 * bağlandıysa ödenen sürenin bitiminden REALTIME_WATCHDOG_GRACE_SECONDS sonra.
 */
export function watchdogDueMs(input: { startedAt: number; connectedAt: number | null; minutes: number }): number {
  if (input.connectedAt === null) return input.startedAt + CONNECT_WINDOW_MS;
  return paidUntilMs(input.connectedAt, input.minutes) + REALTIME_WATCHDOG_GRACE_SECONDS * 1000;
}

/**
 * Yazı tabanlı ses motoru (4 Aralık 2026): bir söz ancak bağlantı bildirilmiş (ilk dakika düşmüş) ve ödenen süre
 * (bekçi payı dahil) dolmamışken işlenir. Dakika geçti ama /tick henüz gelmediyse bekçi payı kadar tolerans var; sonra
 * tur ucu reddeder (bedava konuşma yok).
 */
export function turnWindowOpen(input: { connectedAt: number | null; minutes: number; now: number }): boolean {
  if (input.connectedAt === null || input.minutes < 1) return false;
  return input.now <= paidUntilMs(input.connectedAt, input.minutes) + REALTIME_WATCHDOG_GRACE_SECONDS * 1000;
}

/** Görüşmenin ücrete esas süresi (sn): bağlantıdan bitişe, ödenen süreyi geçemez; bağlanmadıysa 0. */
export function billedSeconds(connectedAt: number | null, minutes: number, endedAt: number): number {
  if (connectedAt === null || minutes < 1) return 0;
  const end = Math.min(endedAt, paidUntilMs(connectedAt, minutes));
  return Math.max(0, Math.round((end - connectedAt) / 1000));
}

/** Bir sonraki dakikanın kredisi var mı (kurucu muaf). */
export function nextMinuteAffordable(balance: number | null, exempt: boolean): boolean {
  return exempt || (balance !== null && balance >= REALTIME_MINUTE_CREDITS);
}

export type TickDecision =
  | { kind: "charge"; minute: number }
  /** Bu dakika zaten düştü (aynı /tick yeniden geldi). */
  | { kind: "already"; minute: number }
  /** Dakika daha başlamadı (saat farkı payından erken). */
  | { kind: "early" }
  | { kind: "max_duration" }
  /** Sırayı atlayan istek (2'den sonra 4) ya da bağlantıdan önce gelen /tick. */
  | { kind: "invalid" };

/** /tick'in istediği dakikaya karar. `paidMinutes` = şu ana kadar düşen dakika sayısı. */
export function tickDecision(input: {
  connectedAt: number | null;
  paidMinutes: number;
  requested: number;
  now: number;
}): TickDecision {
  const { connectedAt, paidMinutes, requested, now } = input;
  if (connectedAt === null || !Number.isInteger(requested) || requested < 2) return { kind: "invalid" };
  if (requested <= paidMinutes) return { kind: "already", minute: paidMinutes };
  if (requested !== paidMinutes + 1) return { kind: "invalid" };
  if (requested > REALTIME_MAX_MINUTES) return { kind: "max_duration" };
  if (minuteStartMs(connectedAt, requested) - now > TICK_EARLY_MS) return { kind: "early" };
  return { kind: "charge", minute: requested };
}

/** Teknik bitiş: kopma ve hata (öğrencinin "Durdur"u, kredi bitişi, tavan ve yeni oturum değil). */
export function technicalEnd(reason: RealtimeEndReason): boolean {
  return reason === "disconnected" || reason === "error";
}

/**
 * Bitişte iade edilecek dakikalar: (1) bağlantıdan sonraki ilk 5 sn içinde teknik hatayla biten görüşmenin ilk
 * dakikası; (2) saat farkı payıyla erken düşüp hiç başlamamış dakikalar. Daha önce iade edilen tekrar işlenmez.
 */
export function refundPlan(input: {
  connectedAt: number | null;
  minutes: readonly MinuteCharge[];
  endedAt: number;
  reason: RealtimeEndReason;
}): MinuteCharge[] {
  const { connectedAt, minutes, endedAt, reason } = input;
  if (connectedAt === null) return [];
  const grace = technicalEnd(reason) && endedAt - connectedAt < GRACE_MS;
  return minutes.filter(
    (entry) =>
      entry.settle === "charged" &&
      ((grace && entry.minute === 1) || minuteStartMs(connectedAt, entry.minute) > endedAt),
  );
}

/** Ödenen dakika sayısı (iade edilenler ve hediye dakikaları hariç). */
export function chargedMinutes(minutes: readonly MinuteCharge[]): number {
  return minutes.filter((entry) => entry.settle === "charged").length;
}

/** Konuşulabilen dakika sayısı: ödenen + hediye (iade edilenler hariç). Görüşmenin süresi bunun üstünden hesaplanır. */
export function coveredMinutes(minutes: readonly MinuteCharge[]): number {
  return minutes.filter((entry) => entry.settle !== "refunded").length;
}

/** Hediye dakikasının defter dışı anahtarı (kredi düşmez; yalnız durumda iz). */
export function giftMinuteKey(sessionId: string, minute: number): string {
  return `live_voice_gift:${sessionId}:min:${minute}`;
}
