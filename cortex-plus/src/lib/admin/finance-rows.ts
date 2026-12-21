import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Windows } from "@/lib/admin/cockpit-math";
import { collectionByWindow, type Collection, type FinanceRefund } from "@/lib/admin/finance-math";
import { missingRelation } from "@/lib/learning/missing-column";
import { parseRefundReason } from "@/lib/payments/refund";

const PAGE_SIZE = 500;
type Row = Record<string, unknown>;
type Page = {
  data: Row[] | null;
  count: number | null;
  error: { code?: string; message?: string } | null;
};

/** Sunucu istenenden kısa sayfa döndürebilir. Doğrulanamayan toplamı ve kısmi veriyi kullanma. */
export async function readFinanceRows(
  label: string,
  failed: string[],
  page: (from: number, to: number) => PromiseLike<Page>,
  onMissing?: () => void,
): Promise<Row[]> {
  const rows: Row[] = [];
  let total: number | null = null;
  try {
    do {
      const { data, error, count } = await page(rows.length, rows.length + PAGE_SIZE - 1);
      if (error) {
        if (missingRelation(error)) onMissing?.();
        break;
      }
      if (!data || count == null || (total != null && count !== total)) break;
      total = count;
      rows.push(...data);
      if (rows.length === total) return rows;
      if (data.length === 0) break;
    } while (rows.length < total);
  } catch {
    // Bağlantı hatalarını da eksik sayfa gibi işle.
  }
  console.warn("finance_source_failed", { label, received: rows.length, total });
  failed.push(label);
  return [];
}

export async function readRefundRows(
  service: SupabaseClient,
  failed: string[],
  startIso: string,
  endIso?: string,
): Promise<FinanceRefund[]> {
  const rows = await readFinanceRows("iadeler", failed, (from, to) => {
    const query = service
      .from("refunds")
      .select("payment_id, amount_try, reason, created_at", { count: "exact" })
      .gte("created_at", startIso);
    if (endIso) query.lt("created_at", endIso);
    return query.order("created_at").order("id").range(from, to);
  });

  return rows.map((row) => {
    const reason = typeof row.reason === "string" ? row.reason.trim() : "";
    // Eski kayıtlarda serbest metin veya boş neden var. Yapısal kayıtta yalnız applied kesinleşti.
    const state = parseRefundReason(reason)?.state;
    const legacy = !reason.startsWith("{");
    if (!legacy && !["applied", "pending", "applying", "failed"].includes(state ?? "") && !failed.includes("iadeler")) {
      failed.push("iadeler");
    }
    return {
      payment_id: String(row.payment_id ?? ""),
      amount_try: Number(row.amount_try ?? 0),
      created_at: String(row.created_at ?? ""),
      settled: legacy || state === "applied",
    };
  });
}

/** Ana kokpit dönüşüm sayıları için aynı ödeme satırlarını kullanır. */
export async function readRollingCollection(
  service: SupabaseClient,
  windows: Windows,
  failed: string[],
  includeConversions = false,
): Promise<{ payments: Row[]; collection: Collection | null }> {
  const errors: string[] = [];
  const [payments, refunds] = await Promise.all([
    readFinanceRows("ödemeler", errors, (from, to) => {
      const source = service.from("payments");
      const query = includeConversions
        ? source.select("id, amount_try, status, created_at, merchant_oid, user_id, beneficiary_user_id, plan_id", { count: "exact" })
        : source.select("id, amount_try, status, created_at", { count: "exact" });
      return query
        .in("status", ["paid", "refunded"])
        .gte("created_at", windows.month)
        .order("created_at")
        .order("id")
        .range(from, to);
    }),
    readRefundRows(service, errors, windows.month),
  ]);
  if (errors.length) {
    failed.push(...errors);
    return { payments, collection: null };
  }

  const collected = payments.map((row) => ({
    id: String(row.id ?? ""),
    amount_try: Number(row.amount_try ?? 0),
    status: String(row.status ?? ""),
    created_at: String(row.created_at ?? ""),
  }));
  return { payments, collection: collectionByWindow(collected, refunds, windows) };
}
