import { REALTIME_MINUTE_CREDITS, REALTIME_MINUTE_SECONDS } from "@/lib/tutor/realtime/config";

/*
  Canlı sesli dersin üst bilgi şeridi (3 Aralık 2026): geçen süre, kalan konuşma süresi ve durum rozeti. Saf; ses
  çubuğu (`realtime-voice-bar.tsx`) çizer.

  Kalan süre Merkezi Kredi'den (#767) okunur ve faturalamaya dokunmaz: dakika başı 15 Kredi, ilk ücretli dakika
  ilk soruda başlar. Bağlanmadan önce cüzdandaki toplam krediyle `Math.floor(kredi / 15)` dakika; bağlandıktan sonra
  sunucunun her dakika bildirdiği bakiyeyle: ödenmiş dakikanın kalanı + bakiyenin yettiği tam dakikalar. Kurucu ve
  yönetici hesabında "Sınırsız".
*/

export type RemainingTalk = { kind: "unlimited" } | { kind: "minutes"; minutes: number } | { kind: "unknown" };

export function remainingTalk(input: {
  unlimited: boolean;
  /** Bağlanmadan: cüzdanın toplamı; bağlandıktan sonra: sunucunun son bildirdiği bakiye (ödenen dakikadan sonra). */
  credits: number | null;
  /** Ödenmiş dakika sayısı (0: bağlantı henüz bildirilmedi). */
  paidMinutes: number;
  elapsedSeconds: number;
  /** Öğrencinin bu oturumda izin verdiği toplam ücretli dakika. */
  maxPaidMinutes?: number;
  minuteSeconds?: number;
  minuteCredits?: number;
}): RemainingTalk {
  if (input.unlimited) return { kind: "unlimited" };
  if (input.credits === null || !Number.isFinite(input.credits)) return { kind: "unknown" };
  const minuteSeconds = input.minuteSeconds && input.minuteSeconds > 0 ? input.minuteSeconds : REALTIME_MINUTE_SECONDS;
  const minuteCredits = input.minuteCredits && input.minuteCredits > 0 ? input.minuteCredits : REALTIME_MINUTE_CREDITS;
  const available = Math.floor(Math.max(0, input.credits) / minuteCredits);
  const affordable = input.maxPaidMinutes === undefined ? available :
    Math.min(available, Math.max(0, input.maxPaidMinutes - input.paidMinutes));
  if (input.paidMinutes <= 0) return { kind: "minutes", minutes: affordable };
  const inPaidMinute = Math.max(0, input.paidMinutes * minuteSeconds - Math.max(0, input.elapsedSeconds));
  const seconds = inPaidMinute + affordable * minuteSeconds;
  return { kind: "minutes", minutes: Math.ceil(seconds / minuteSeconds) };
}

export function remainingTalkLabel(remaining: RemainingTalk): string | null {
  if (remaining.kind === "unlimited") return "Sınırsız";
  if (remaining.kind === "unknown") return null;
  return `Kalan ~${remaining.minutes} dk`;
}

/** Geçen süre: "00:00" → "01:24". */
export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Durum rozeti: kısa ve net. */
export const SESSION_BADGE = {
  connecting: "Bağlanıyor",
  reconnecting: "Yeniden bağlanıyor",
  listening: "Dinliyor",
  thinking: "Düşünüyor",
  researching: "Araştırıyor",
  speaking: "Konuşuyor",
} as const;

export type SessionBadgeStatus = keyof typeof SESSION_BADGE;
