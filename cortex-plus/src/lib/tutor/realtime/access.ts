import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { billingExempt } from "@/lib/billing/free-preview";
import { readCreditWallet } from "@/lib/credits/service";
import type { RealtimeAccess } from "@/lib/tutor/realtime/config";

/*
  Kim konuşabilir (Merkezi Kredi, 3 Aralık 2026, Burhan'ın kararı): paket kilidi YOK. Kredisi bir dakikaya (15 Kredi)
  yeten herkes konuşur; 25 Kredi Hediye ile gelen yeni kullanıcı dahil. 21–27 Kasım'ın Plus kapısı ("plus_required")
  ve ücretsiz hesabın tek seferlik denemesi kalktı.

  - Kurucu ve yönetici ("Ücretsiz gibi gör" kapalıyken): "founder"; SQL'de muaf, dakika 0 Kredi düşer, bakiyeye bakılmaz.
  - Herkes: "paid"; açılışta bakiye okunur (kredi DÜŞMEZ), yetmiyorsa 402 `INSUFFICIENT_CREDITS`.
*/

export type AccessDecision = { kind: RealtimeAccess };

/** Hesabın erişimi: kurucu muafiyeti okunamazsa "paid" (bakiye kuralı uygulanır). */
export async function resolveRealtimeAccess(service: SupabaseClient, userId: string): Promise<AccessDecision> {
  const exempt = await billingExempt(service, userId).catch(() => false);
  return { kind: exempt ? "founder" : "paid" };
}

/** Harcanabilir bakiye (Paket Kredisi + Ek Kredi). Okunamazsa null (çağıran kapıyı kapatmaz; ilk dakika SQL'de sınanır). */
export async function readVoiceBalance(service: SupabaseClient, userId: string): Promise<number | null> {
  try {
    const wallet = await readCreditWallet(service, userId);
    return wallet ? wallet.totalCredits : null;
  } catch {
    return null;
  }
}
