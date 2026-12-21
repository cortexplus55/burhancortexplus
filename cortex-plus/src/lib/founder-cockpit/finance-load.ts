import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAiSpend } from "@/lib/admin/ops-gauges";
import { readFinanceRows, readRefundRows } from "@/lib/admin/finance-rows";
import {
  computeMonthFinance,
  monthRangeUtc,
  type MonthFinance,
} from "@/lib/founder-cockpit/finance";
import type { CockpitSettings } from "@/lib/founder-cockpit/settings";
import { VENDORS, type CloudExpense, type Vendor } from "@/lib/founder-cockpit/vendors";

/**
 * Kurucu Kokpiti: seçili ayın kaynakları (Faz 13). Her kaynak ayrı okunur; düşen kaynak `failed` listesine adıyla girer,
 * sayfa düşmez. Kişisel veri okunmaz (e-posta, ad yok): yalnız tutar, durum, tarih, sipariş numarası ve plan adı.
 */

export { VENDORS, type CloudExpense, type Vendor };

export type SaleRow = {
  createdAt: string;
  orderId: string;
  status: "paid" | "refunded";
  planName: string;
  amountKurus: number;
};

export type MonthBundle = {
  month: string;
  /** Eksik kaynaktan kâr veya vergi tahmini üretilmez. */
  finance: MonthFinance | null;
  expenses: CloudExpense[];
  sales: SaleRow[];
  refunds: { createdAt: string; amountKurus: number }[];
  /** Bu ay için girilmiş OpenAI faturası yoksa canlı kullanımdan tahmin (dolar). */
  liveOpenAiUsd: number | null;
  hasOpenAiInvoice: boolean;
  expensesTableMissing: boolean;
  failed: string[];
};

type Row = Record<string, unknown>;

/** Ay dışında da hiçbir iade satırı bulunmayan eski ödemeleri ayır. */
async function legacyRefunds(
  service: SupabaseClient,
  failed: string[],
  payments: Row[],
  linked: Set<string>,
): Promise<Row[]> {
  const candidates = payments.filter(
    (row) => row.status === "refunded" && !linked.has(String(row.id)),
  );
  // UUID listesinin sorgu adresi sınırını aşmasını önle.
  const batchSize = 100;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const ids = candidates.slice(i, i + batchSize).map((row) => String(row.id));
    const history = await readFinanceRows("iade geçmişi", failed, (from, to) =>
      service
        .from("refunds")
        .select("payment_id", { count: "exact" })
        .in("payment_id", ids)
        .order("id")
        .range(from, to),
    );
    if (failed.length) return [];
    for (const row of history) linked.add(String(row.payment_id));
  }
  return candidates.filter((row) => !linked.has(String(row.id)));
}

export function expenseFromRow(row: Row): CloudExpense {
  const vendor = String(row.vendor ?? "Diğer");
  return {
    id: String(row.id ?? ""),
    periodMonth: String(row.period_month ?? ""),
    vendor: ((VENDORS as readonly string[]).includes(vendor)
      ? vendor
      : "Diğer") as Vendor,
    amountUsd: Number(row.amount_usd ?? 0) || 0,
    amountTry: Number(row.amount_try ?? 0) || 0,
    invoiceNumber:
      typeof row.invoice_number === "string" && row.invoice_number
        ? row.invoice_number
        : null,
    kdv2: row.is_kdv2_applicable !== false,
    sentToAccountant: row.sent_to_accountant === true,
    notes: typeof row.notes === "string" && row.notes ? row.notes : null,
    createdAt: String(row.created_at ?? ""),
  };
}

export async function loadMonthBundle(
  service: SupabaseClient,
  month: string,
  settings: CockpitSettings,
  now: Date = new Date(),
): Promise<MonthBundle> {
  const failed: string[] = [];
  const { startIso, endIso } = monthRangeUtc(month);
  let expensesTableMissing = false;

  const [payments, refunds, plans, expenseRows] = await Promise.all([
    readFinanceRows("ödemeler", failed, (from, to) =>
      service
        .from("payments")
        .select("id, merchant_oid, plan_id, amount_try, status, created_at", { count: "exact" })
        .in("status", ["paid", "refunded"])
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readRefundRows(service, failed, startIso, endIso),
    readFinanceRows("paketler", failed, (from, to) =>
      service.from("plans").select("id, name", { count: "exact" }).order("id").range(from, to),
    ),
    readFinanceRows(
      "yurt dışı faturalar",
      failed,
      (from, to) =>
        service
          .from("founder_cloud_expenses")
          .select("*", { count: "exact" })
          .eq("period_month", month)
          .order("created_at")
          .order("id")
          .range(from, to),
      () => {
        expensesTableMissing = true;
      },
    ),
  ]);

  const planName = new Map(
    plans.map((row) => [String(row.id ?? ""), String(row.name ?? "Paket")]),
  );
  const sales: SaleRow[] = payments.map((row) => ({
    createdAt: String(row.created_at ?? ""),
    orderId: String(row.merchant_oid ?? ""),
    status: row.status === "refunded" ? "refunded" : "paid",
    planName: planName.get(String(row.plan_id ?? "")) ?? "Paket",
    amountKurus: Math.max(0, Math.round(Number(row.amount_try ?? 0))),
  }));

  // Bekleyen ve başarısız kayıtlar da ödemenin eski, kayıtsız bir iade olmadığını gösterir.
  const legacy = failed.length
    ? []
    : await legacyRefunds(
        service,
        failed,
        payments,
        new Set(refunds.map((row) => row.payment_id)),
      );
  const refundList = [
    ...refunds.filter((row) => row.settled),
    ...legacy,
  ].map((row) => ({
    createdAt: String(row.created_at ?? ""),
    amountKurus: Math.max(0, Math.round(Number(row.amount_try ?? 0))),
  }));

  const expenses = expenseRows.map(expenseFromRow);
  const hasOpenAiInvoice = expenses.some((item) => item.vendor === "OpenAI");
  let liveOpenAiUsd: number | null = null;
  const isCurrentMonth =
    Date.parse(startIso) <= now.getTime() && Date.parse(endIso) > now.getTime();
  if (!hasOpenAiInvoice && isCurrentMonth) {
    // Ayın canlı OpenAI kullanımı (fatura gelene kadar planlama için; hesaba katılmaz, ekranda ayrı satır).
    const spend = await readAiSpend(service, startIso).catch(() => null);
    if (spend) liveOpenAiUsd = Math.round(spend.usd * 100) / 100;
  }

  const finance = failed.length ? null : computeMonthFinance({
    grossKurus: sales.reduce((sum, row) => sum + row.amountKurus, 0),
    refundKurus: refundList.reduce((sum, row) => sum + row.amountKurus, 0),
    paymentCount: sales.length,
    expenses: expenses.map((item) => ({
      amountUsd: item.amountUsd,
      amountTry: item.amountTry,
      kdv2: item.kdv2,
    })),
    settings,
  });

  return {
    month,
    finance,
    expenses,
    sales,
    refunds: refundList,
    liveOpenAiUsd,
    hasOpenAiInvoice,
    expensesTableMissing,
    failed,
  };
}
