import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  Yönetimden kredi düzeltmesi (Merkezi Kredi, 3 Aralık 2026). Eklenen kredi Ek Kredi havuzuna (`grant_topup_credits`,
  süresiz), düşülen kredi kesinti sırasıyla (önce Paket Kredisi, sonra Ek Kredi; `deduct_user_credits`). Bakiye eksiye
  düşmez. Her işlem defterde anahtarıyla bir kez. Eski `credit_adjust_balance` eski sütunu (`balance`) yazıyordu; yeni
  kod onu okumaz.
*/

export type AdminCreditMove = { ok: true; balance: number | null } | { ok: false; error: "insufficient" | "failed" };

export async function adminCreditMove(
  service: SupabaseClient,
  input: { userId: string; delta: number; key: string; reason: string },
): Promise<AdminCreditMove> {
  const amount = Math.abs(Math.trunc(input.delta));
  if (!amount) return { ok: false, error: "failed" };
  const call =
    input.delta > 0
      ? service.rpc("grant_topup_credits", {
          p_user_id: input.userId,
          p_amount: amount,
          p_idempotency_key: input.key,
          p_metadata: { source: "admin", reason: input.reason },
        })
      : service.rpc("deduct_user_credits", {
          p_user_id: input.userId,
          p_amount: amount,
          p_feature_key: "admin_adjustment",
          p_idempotency_key: input.key,
          p_metadata: { source: "admin", reason: input.reason },
        });
  const { data, error } = await call;
  if (error) return { ok: false, error: "failed" };
  const result = (data ?? {}) as { ok?: boolean; balance?: unknown; balance_after?: unknown };
  if (result.ok === false) return { ok: false, error: "insufficient" };
  const balance = Number(result.balance ?? result.balance_after);
  return { ok: true, balance: Number.isFinite(balance) ? balance : null };
}
