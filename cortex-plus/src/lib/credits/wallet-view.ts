/*
  Cüzdan satırının iki havuzu (Merkezi Kredi, 3 Aralık 2026): Paket Kredisi (`period_credits`, süresi dolunca 0
  sayılır; SQL ilk işlemde sıfırlar) ve Ek Kredi (`bonus_topup_credits`, süresiz). Saf: yönetim sayfaları okur.
*/

export const WALLET_POOL_COLUMNS = "period_credits, period_expires_at, bonus_topup_credits";

export type WalletPools = { period: number; bonus: number; total: number; periodExpiresAt: string | null };

export function walletPools(row: unknown, now = Date.now()): WalletPools {
  const data = (Array.isArray(row) ? row[0] : row) as Record<string, unknown> | null | undefined;
  const expiresAt = typeof data?.period_expires_at === "string" ? data.period_expires_at : null;
  const expired = expiresAt !== null && Date.parse(expiresAt) <= now;
  const period = expired ? 0 : Math.max(0, Math.trunc(Number(data?.period_credits ?? 0) || 0));
  const bonus = Math.max(0, Math.trunc(Number(data?.bonus_topup_credits ?? 0) || 0));
  return { period, bonus, total: period + bonus, periodExpiresAt: expired ? null : expiresAt };
}
