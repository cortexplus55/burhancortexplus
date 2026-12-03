import "server-only";
import type { ActionCode } from "@/lib/env";
import { actionCreditCost } from "@/lib/credits/config";

/**
 * Bir işin kredisi (Merkezi Kredi, 3 Aralık 2026): tek kaynak `config.ts`. Önce `credit_rules` tablosu okunuyordu;
 * tablo artık yalnız yönetim görünümünün aynası. Belge kodunda en düşük kademe döner (gerçek tutar sayfa sayısından).
 */
export async function getCreditCost(actionCode: ActionCode): Promise<number | null> {
  return actionCreditCost(actionCode);
}
