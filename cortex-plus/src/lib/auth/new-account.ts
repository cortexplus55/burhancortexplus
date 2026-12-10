import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { maskEmail } from "@/lib/auth/apple-relay";
import type { ConsentRow } from "@/lib/legal/consent-evidence";
import { hasFinancialRecords } from "@/lib/privacy/account-deletion";

/**
 * Giriş yüzeyinden Google ya da Apple ile gelip YENİ hesap açan öğrenci (10 Aralık 2026). Öğrenci "giriş yap"a
 * bastığını sanırken (başka bir Google hesabı, Apple'ın gizli adresi) yeni bir hesap açılmış olabilir. Onay ekranı
 * (`/onay`) bunu açıkça söyler ve "Daha önce başka yöntemle kayıt oldum" seçeneği verir: o seçenek oturumu kapatır ve
 * boş hesabı YALNIZ aşağıdaki koşulların hepsi tutuyorsa siler. Koşullardan biri okunamazsa silme yok, yalnız çıkış.
 */

export const NEW_ACCOUNT_WINDOW_MS = 15 * 60_000;

export type NewAccountUser = {
  id: string;
  email?: string | null;
  created_at?: string | null;
  app_metadata?: Record<string, unknown>;
};

export type NewAccountNotice = { provider: "google" | "apple"; email: string | null };

function accountProvider(user: NewAccountUser): "google" | "apple" | null {
  const provider = user.app_metadata?.provider;
  return provider === "google" || provider === "apple" ? provider : null;
}

function isFresh(user: NewAccountUser, now: number): boolean {
  const created = user.created_at ? Date.parse(user.created_at) : Number.NaN;
  return Number.isFinite(created) && now - created >= 0 && now - created < NEW_ACCOUNT_WINDOW_MS;
}

/** Onay ekranında "yeni hesap açılıyor" bilgisi gösterilsin mi; gösterilecekse sağlayıcı ve yarı gizli adres. */
export function newAccountNotice(
  user: NewAccountUser | null,
  consentRows: ConsentRow[] | null,
  now: number = Date.now(),
): NewAccountNotice | null {
  if (!user || !consentRows || consentRows.length > 0) return null;
  const provider = accountProvider(user);
  if (!provider || !isFresh(user, now)) return null;
  return { provider, email: maskEmail(user.email) };
}

export type DiscardCheck = { ok: true } | { ok: false; reason: string };

async function countRows(
  service: SupabaseClient,
  table: string,
  userId: string,
  exceptEntryType?: string,
): Promise<number | null> {
  const base = service.from(table).select("user_id", { count: "exact", head: true }).eq("user_id", userId);
  const { count, error } = await (exceptEntryType ? base.neq("entry_type", exceptEntryType) : base);
  return error ? null : (count ?? 0);
}

/**
 * Boş hesap güvenle silinebilir mi: 15 dakikadan yeni, Google / Apple ile açılmış, onay satırı yok, hazırlık yok,
 * ödeme yok, kredi hareketi yalnız hoş geldin hediyesi. Herhangi bir okuma düşerse `ok: false`.
 */
export async function canDiscardNewAccount(
  service: SupabaseClient,
  user: NewAccountUser,
  now: number = Date.now(),
): Promise<DiscardCheck> {
  if (!accountProvider(user)) return { ok: false, reason: "not_provider_account" };
  if (!isFresh(user, now)) return { ok: false, reason: "not_new" };
  const consents = await countRows(service, "consent_records", user.id);
  if (consents === null) return { ok: false, reason: "read_failed" };
  if (consents > 0) return { ok: false, reason: "has_consent" };
  const preps = await countRows(service, "exam_preps", user.id);
  if (preps === null) return { ok: false, reason: "read_failed" };
  if (preps > 0) return { ok: false, reason: "has_prep" };
  if (await hasFinancialRecords(service, user.id)) return { ok: false, reason: "has_payment" };
  const otherCredit = await countRows(service, "credit_ledger", user.id, "welcome_grant");
  if (otherCredit === null) return { ok: false, reason: "read_failed" };
  if (otherCredit > 0) return { ok: false, reason: "has_credit_activity" };
  return { ok: true };
}
