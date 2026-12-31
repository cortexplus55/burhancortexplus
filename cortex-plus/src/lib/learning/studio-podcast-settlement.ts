import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type Reservation = { id: string; status: string; ledger_key: string; amount: number };

// Kayıt ve hak farklıdır. Bir iade ancak aynı rezervasyon → kesinti → iade
// zinciri doğrulanırsa kapanır. Tutarı bugünkü tarifeden tahmin etme.
export async function studioRefundVerified(
  service: SupabaseClient, userId: string, row: Reservation, podcastId: string | undefined,
) {
  const { id, status, amount, ledger_key: key } = row;
  if (status !== "refunded" || !id || !key || !Number.isSafeInteger(amount) || amount <= 0) return false;
  try {
    const debit = await service.from("credit_ledger").select("id,metadata")
      .eq("user_id", userId).eq("action_code", "PODCAST_GENERATE").eq("entry_type", "debit")
      .eq("reference_id", id).eq("idempotency_key", key).eq("amount", amount).eq("delta", -amount).maybeSingle();
    if (debit.error || !debit.data?.id) return false;
    const bound = debit.data.metadata?.podcast_attempt;
    if (bound !== undefined && bound !== podcastId) return false;
    const refund = await service.from("credit_ledger").select("id")
      .eq("user_id", userId).eq("action_code", "PODCAST_GENERATE").eq("entry_type", "refund")
      .eq("reference_id", debit.data.id).eq("idempotency_key", "refund:" + key)
      .eq("amount", amount).eq("delta", amount).maybeSingle();
    return !refund.error && !!refund.data?.id;
  } catch {
    return false;
  }
}

// Önceki arşivde de v5 kimlikler bulunur. UUID türü veya tarih bir
// tahsilat kanıtı değildir. İşaret yalnız sunucunun yeni yazdığı bölümdedir.
export function requiresStudioReceipt(chapters: unknown): boolean {
  return Array.isArray(chapters) && chapters[0]?.studioReceipt === true;
}

export async function studioPodcastAccess(
  service: SupabaseClient, userId: string, podcastId: string,
  onCommitted?: (reservationId: string) => void,
): Promise<"ready" | "review" | "unconfirmed"> {
  try {
    const debit = await service.from("credit_ledger").select("reference_id,idempotency_key,amount,delta")
      .eq("user_id", userId).eq("entry_type", "debit").eq("action_code", "PODCAST_GENERATE")
      .eq("metadata->>podcast_attempt", podcastId).maybeSingle();
    if (debit.error || !debit.data?.reference_id || !debit.data.idempotency_key) return "unconfirmed";
    const paid = await service.from("credit_reservations").select("id,status,amount,ledger_key")
      .eq("user_id", userId).eq("action_code", "PODCAST_GENERATE")
      .eq("id", debit.data.reference_id).eq("ledger_key", debit.data.idempotency_key).maybeSingle();
    if (paid.error || !paid.data) return "unconfirmed";
    if (debit.data.amount !== paid.data.amount || debit.data.delta !== -paid.data.amount) {
      return "unconfirmed";
    }
    if (paid.data.status === "committed") {
      onCommitted?.(paid.data.id);
      return "ready";
    }
    return await studioRefundVerified(service, userId, paid.data, podcastId) ? "review" : "unconfirmed";
  } catch {
    return "unconfirmed";
  }
}
