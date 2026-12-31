import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validate as uuid } from "uuid";
import { ledgerEntriesFromRows, type LedgerRow, type PodcastMovement } from "@/lib/credits/wallet-view";
import { normalizeChapters } from "@/lib/learning/podcast-script";
import { requiresStudioReceipt } from "@/lib/learning/studio-podcast-settlement";

const labels = {
  unconfirmed: "Teslim doğrulanamadı",
  reserved: "Kredi ayrıldı",
  checking: "İade doğrulanıyor",
  refunded: "İade edildi",
  review: "İade edildi, teslim doğrulanamadı",
  delivered: "Bölüm hazır",
} satisfies Record<PodcastMovement["state"], string>;

function isPodcast(row: LedgerRow) {
  return row.entry_type === "debit" && (
    row.action_code === "PODCAST_GENERATE" || row.feature_key === "PODCAST_GENERATE" ||
    row.feature_key === "podcast" || row.metadata?.feature === "podcast"
  );
}

function attempt(row: LedgerRow) {
  const id = row.metadata?.podcast_attempt;
  return typeof id === "string" && uuid(id) ? id : null;
}

// Yalnız görünür hareketler. Kesinti, iade ve teslim üç ayrı kanıt.
// Eski yazıcının rastgele anahtarı, konu ve tarih bölüm kimliği değildir.
async function movements(
  service: SupabaseClient, userId: string, debits: LedgerRow[], now: number,
) {
  const result = new Map<string, PodcastMovement>();
  const reservationsToRead = debits.flatMap(row => row.reference_id && row.idempotency_key ? [row.reference_id] : []);
  if (!reservationsToRead.length) return result;
  const [reservations, refunds] = await Promise.all([
    service.from("credit_reservations").select("id,ledger_key,idempotency_key,status,amount")
      .eq("user_id", userId).eq("action_code", "PODCAST_GENERATE").in("id", reservationsToRead),
    service.from("credit_ledger").select("id,idempotency_key,reference_id,amount,delta")
      .eq("user_id", userId).eq("entry_type", "refund").eq("action_code", "PODCAST_GENERATE")
      .in("reference_id", debits.map(row => row.id)),
  ]);
  if (reservations.error || !reservations.data || refunds.error || !refunds.data) return result;
  const studio = new Map<string, string>();
  for (const debit of debits) {
    const key = debit.idempotency_key;
    if (!key || !debit.reference_id || debit.action_code !== "PODCAST_GENERATE") continue;
    const matches = reservations.data.filter(r => r.ledger_key === key);
    const r = matches[0];
    if (matches.length !== 1 || r.id !== debit.reference_id ||
        !Number.isSafeInteger(r.amount) || r.amount < 0 || debit.amount !== r.amount || debit.delta !== -r.amount) continue;
    const returns = refunds.data.filter(row => row.reference_id === debit.id);
    if (r.status === "refunded") {
      const refund = returns[0];
      if (r.amount <= 0 || returns.length !== 1 || !refund.id || refund.id === debit.id ||
          refund.idempotency_key !== "refund:" + key || refund.amount !== r.amount || refund.delta !== r.amount) {
        result.set(debit.id, { state: "checking" });
        continue;
      }
      result.set(debit.id, { state: "refunded" });
    } else if (returns.length) {
      continue;
    } else if (r.status === "pending") {
      const stale = now - Date.parse(debit.created_at) >= 330_000;
      result.set(debit.id, { state: stale ? "checking" : "reserved" });
      continue;
    } else if (r.status !== "committed") continue;
    const id = attempt(debit);
    const prefix = "studio-podcast:request:" + userId + ":";
    if (id && r.idempotency_key?.startsWith(prefix) && uuid(r.idempotency_key.slice(prefix.length))) {
      studio.set(debit.id, id);
    }
  }
  if (!studio.size) return result;
  const ids = Array.from(studio.values());
  const [episodes, bindings] = await Promise.all([
    service.from("podcasts").select("id,chapters").eq("user_id", userId).in("id", ids),
    // Oynatıcı da tek bir kesinti arar. Diğer kesinti son 20 satırın dışında olabilir.
    service.from("credit_ledger").select("id,metadata").eq("user_id", userId)
      .eq("action_code", "PODCAST_GENERATE").eq("entry_type", "debit")
      .in("metadata->>podcast_attempt", ids).limit(ids.length + 1),
  ]);
  if (episodes.error || !episodes.data || bindings.error || !bindings.data || bindings.data.length !== ids.length) return result;
  for (const [debitId, episodeId] of studio) {
    const links = bindings.data.filter(row => row.metadata?.podcast_attempt === episodeId);
    if (links.length !== 1 || links[0].id !== debitId) continue;
    const episode = episodes.data.find(item => item.id === episodeId);
    if (!episode) continue;
    if (result.get(debitId)?.state === "refunded") {
      result.set(debitId, { state: "review" });
    } else if (requiresStudioReceipt(episode.chapters) && normalizeChapters(episode.chapters).length) {
      result.set(debitId, { state: "delivered", episodeId });
    }
  }
  return result;
}

export async function studentLedger(
  service: SupabaseClient, userId: string, rows: LedgerRow[], now = Date.now(),
) {
  const entries = ledgerEntriesFromRows(rows);
  const debits = rows.filter(row => isPodcast(row) && entries.some(e => e.id === row.id));
  if (!debits.length) return entries;
  const states = await movements(service, userId, debits, now).catch(() => new Map<string, PodcastMovement>());
  return entries.map(entry => {
    if (!debits.some(row => row.id === entry.id)) return entry;
    const podcast: PodcastMovement = states.get(entry.id) ?? { state: "unconfirmed" };
    return { ...entry, podcast, label: "Podcast · " + labels[podcast.state] };
  });
}

export async function readPodcastMovement(service: SupabaseClient, userId: string, id: unknown) {
  if (typeof id !== "string" || !uuid(id)) return null;
  try {
    const { data, error } = await service.from("credit_ledger")
      .select("id,created_at,entry_type,delta,amount,feature_key,action_code,idempotency_key,reference_id,metadata")
      .eq("user_id", userId).eq("entry_type", "debit").eq("id", id).maybeSingle();
    if (error || !data || !isPodcast(data)) return null;
    const [entry] = await studentLedger(service, userId, [data]);
    return entry?.podcast ? entry : null;
  } catch {
    return null;
  }
}
