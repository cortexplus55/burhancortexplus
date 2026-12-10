import type { AlertCandidate } from "@/lib/founder-cockpit/alerts";
import type { HealthRow } from "@/lib/admin/system-health";

/**
 * Apple gizli anahtarının süresi (10 Aralık 2026, G-3). Web ve Android'deki Apple girişi, Supabase'e girilen gizli
 * anahtarla çalışır; Apple bu anahtarı en çok 6 ay geçerli kabul eder (`scripts/apple-client-secret.mjs` üretir ve bitiş
 * tarihini yazar). Ürün sahibi bitiş tarihini `APPLE_OAUTH_SECRET_EXPIRES_AT` (YYYY-MM-DD) olarak girer; günlük tur 30
 * ve 7 gün kala, süresi geçince bir kez kurucuya e-posta gönderir (anahtar başına bir kez). iPhone'daki yerel Apple
 * girişi bu anahtara bağlı değildir. Saf.
 */

type Env = Record<string, string | undefined>;

export const APPLE_SECRET_THRESHOLDS = [30, 7] as const;
export const APPLE_SECRET_ENV = "APPLE_OAUTH_SECRET_EXPIRES_AT";
const NATIVE_NOTE = "iPhone'daki yerel Apple girişi bu anahtara bağlı değil.";

/** Geçerli bir tarih ise `YYYY-MM-DD`, değilse `null`. */
export function appleSecretExpiry(env: Env = process.env): string | null {
  const raw = env[APPLE_SECRET_ENV]?.trim() ?? "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** İki `YYYY-MM-DD` arasındaki gün farkı (bitiş − bugün). */
export function daysLeft(todayIso: string, expiryIso: string): number {
  return Math.round((Date.parse(`${expiryIso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000);
}

const dateLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const ACTION =
  "Kendi bilgisayarında `node scripts/apple-client-secret.mjs` ile yeni gizli anahtar üret, Supabase → Authentication → Providers → Apple'a yapıştır, Vercel'de APPLE_OAUTH_SECRET_EXPIRES_AT'ı yeni bitiş tarihiyle güncelle.";

/** Bugün gönderilmesi gereken hatırlatma (en çok bir). */
export function appleSecretReminderCandidates(env: Env, todayIso: string): AlertCandidate[] {
  const expiry = appleSecretExpiry(env);
  if (!expiry) return [];
  const left = daysLeft(todayIso, expiry);
  if (left < 0) {
    return [
      {
        key: `apple-oauth-secret:${expiry}:expired`,
        kind: "credential",
        severity: "critical",
        title: "Apple gizli anahtarının süresi doldu",
        summary: `Web ve Android'deki Apple girişinin gizli anahtarı ${dateLabel(expiry)} günü sona erdi. ${NATIVE_NOTE}`,
        impact: "Web ve Android'de \"Apple ile devam et\" çalışmaz.",
        action: ACTION,
      },
    ];
  }
  const threshold = [...APPLE_SECRET_THRESHOLDS].sort((a, b) => a - b).find((value) => left <= value);
  if (threshold === undefined) return [];
  return [
    {
      key: `apple-oauth-secret:${expiry}:${threshold}`,
      kind: "credential",
      severity: threshold <= 7 ? "warning" : "info",
      title: `Apple gizli anahtarının bitişine ${left} gün kaldı`,
      summary: `Web ve Android'deki Apple girişinin gizli anahtarı ${dateLabel(expiry)} günü sona eriyor. ${NATIVE_NOTE}`,
      impact: "Süre dolarsa web ve Android'de \"Apple ile devam et\" çalışmaz.",
      action: ACTION,
    },
  ];
}

/** `/admin/sistem` satırı: sırlar ve gizli anahtarın süresi. */
export function appleSignInHealth(input: { problems: readonly string[]; expiry: string | null; todayIso: string }): HealthRow {
  if (input.problems.length) {
    return {
      state: "critical",
      detail: `Apple iptali kurulmadı; mağazaya gönderme. Eksik: ${input.problems.join(", ")}.`,
    };
  }
  if (!input.expiry) {
    return {
      state: "warn",
      detail: `Belirteç saklama ve iptal hazır. Web ve Android gizli anahtarının bitişi girilmedi (${APPLE_SECRET_ENV}). ${NATIVE_NOTE}`,
    };
  }
  const left = daysLeft(input.todayIso, input.expiry);
  if (left < 0) {
    return { state: "critical", detail: `Web ve Android gizli anahtarının süresi ${dateLabel(input.expiry)} günü doldu. ${NATIVE_NOTE}` };
  }
  return {
    state: left <= 30 ? "warn" : "ok",
    detail: `Belirteç saklama ve iptal hazır. Web ve Android gizli anahtarının bitişine ${left} gün (${dateLabel(input.expiry)}). ${NATIVE_NOTE}`,
  };
}
