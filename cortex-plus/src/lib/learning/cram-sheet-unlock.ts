import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { commitCredits, refundCredits, reserveCredits, type ReservationResult } from "@/lib/credits/service";

/**
 * Sınav Sabahı Kağıdı'nın kilidi (Merkezi Kredi, 3 Aralık 2026, Burhan'ın kararı). Plus kilidi kalktı: kâğıt hazırlık
 * başına ilk açılışta bir kez `CRAM_SHEET_GENERATE` (3 Kredi, `config.ts`), sonra her açılış 0 Kredi; kâğıt hazırlık
 * büyüdükçe genişlemeye devam eder (model çağrısı yok, kayıtlı derslerden derlenir).
 *
 * Kanıt kredi ayırmasının kendisi: anahtar `cram:<hazırlık>` (öğrenci başına tekil), durum `committed`. İkinci ödeme
 * olmaz: aynı anahtar `credit_reserve_amount`'ta aynı ayırmayı döndürür (`operation_completed`).
 */
export function cramSheetCreditKey(prepId: string): string {
  return `cram:${prepId}`;
}

/** Bu hazırlığın kâğıdı açıldı mı (ücreti ödendi). Okuma düşerse false: sayfa "Aç" düğmesini gösterir, ikinci ödeme yine olmaz. */
export async function cramSheetUnlocked(service: SupabaseClient, userId: string, prepId: string): Promise<boolean> {
  try {
    const { data, error } = await service
      .from("credit_reservations")
      .select("id")
      .eq("user_id", userId)
      .eq("idempotency_key", cramSheetCreditKey(prepId))
      .eq("status", "committed")
      .maybeSingle();
    if (error) return false;
    return Boolean((data as { id?: unknown } | null)?.id);
  } catch {
    return false;
  }
}

export type CramUnlock =
  | { ok: true; charged: number; alreadyOpen: boolean }
  | { ok: false; refusal: Extract<ReservationResult, { ok: false }> };

/** Kâğıdı açar: kredi ayrılır ve hemen kesinleşir (üretim yok). Zaten açıksa 0 Kredi. */
export async function unlockCramSheet(service: SupabaseClient, userId: string, prepId: string): Promise<CramUnlock> {
  const reservation = await reserveCredits(service, userId, "CRAM_SHEET_GENERATE", cramSheetCreditKey(prepId), 1, {
    metadata: { prep_id: prepId },
  });
  if (!reservation.ok) {
    if (reservation.reason === "operation_completed") return { ok: true, charged: 0, alreadyOpen: true };
    return { ok: false, refusal: reservation };
  }
  try {
    await commitCredits(service, reservation.reservationId);
  } catch {
    await refundCredits(service, reservation.reservationId).catch(() => undefined);
    return { ok: false, refusal: { ok: false, reason: "error" } };
  }
  return { ok: true, charged: reservation.cost, alreadyOpen: false };
}
