import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ledgerEntriesFromRows, type LedgerRow } from "@/lib/credits/wallet-view";

/** A debit reserves funds, but its job might still be running. The visible
 * ledger must never label a reservation as a completed refund by itself. */
export async function studentLedger(
  service: SupabaseClient, userId: string, rows: LedgerRow[], now = Date.now(),
) {
  const entries = ledgerEntriesFromRows(rows);
  const keys = new Map<string, string>();
  for (const row of rows) {
    if (row.entry_type === "debit" && row.idempotency_key && (
      row.action_code === "PODCAST_GENERATE" || row.feature_key === "PODCAST_GENERATE" ||
      row.feature_key === "podcast" || row.metadata?.feature === "podcast"
    )) keys.set(row.id, row.idempotency_key);
  }
  if (!keys.size) return entries;
  try {
    const { data, error } = await service.from("credit_reservations")
      .select("ledger_key,status").eq("user_id", userId).eq("action_code", "PODCAST_GENERATE")
      .in("ledger_key", Array.from(keys.values()));
    if (error || !data) return entries;
    const status = new Map(data.map(row => [row.ledger_key, row.status]));
    return entries.map(entry => {
      const key = keys.get(entry.id);
      if (!key) return entry;
      const state = status.get(key);
      if (state === "pending") {
        const stale = now - Date.parse(entry.at) >= 330_000;
        return { ...entry, label: stale ? "Podcast · İade doğrulanıyor" : "Podcast · Kredi ayrıldı" };
      }
      // The newest transactions are first. An actual refund must be newer
      // than the matching debit and present in the same recent ledger window.
      if (state === "refunded" && !rows.some(row =>
        row.entry_type === "refund" && row.idempotency_key === `refund:${key}` && row.delta === -entry.delta
      )) return { ...entry, label: "Podcast · İade doğrulanıyor" };
      return entry;
    });
  } catch {
    return entries;
  }
}
