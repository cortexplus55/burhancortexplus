import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { freePreview } from "@/lib/billing/free-preview";

/**
 * Hesabın şu an harcayabileceği kredi — `credit_reserve_amount` ile aynı hesap (Merkezi Kredi, 3 Aralık 2026):
 * süresi dolmamış Paket Kredisi (`period_credits`) + Ek Kredi (`bonus_topup_credits`). Süresi dolmuş paket kredisi
 * sayılmaz (ilk işlemde sıfırlanır). Kurucu / yönetici sınırsızdır (Infinity); "Ücretsiz gibi gör" önizlemesi açıksa
 * SQL onu muaf saymaz, burası da cüzdanı okur.
 *
 * Ön kontrol için: belge ön kontrolü ve önceden hazırlama. Asıl karar yine `credit_reserve_amount`'ta; burası yalnız
 * işe başlamadan "yeter mi" diye sorar.
 */
export async function spendableCredits(
  service: SupabaseClient,
  userId: string,
  now = Date.now(),
): Promise<number> {
  const { data: admin } = await service.rpc("is_admin", { uid: userId });
  if (admin === true) {
    const preview = await freePreview(service, userId).catch(() => null);
    if (!preview) return Number.POSITIVE_INFINITY;
  }
  const { data } = await service
    .from("credit_wallets")
    .select("period_credits, period_expires_at, bonus_topup_credits")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return 0;
  const expires = data.period_expires_at ? new Date(data.period_expires_at as string).getTime() : null;
  const period = expires != null && expires <= now ? 0 : Math.max(0, Number(data.period_credits ?? 0));
  return period + Math.max(0, Number(data.bonus_topup_credits ?? 0));
}
