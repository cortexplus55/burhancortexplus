import { CREDIT_COSTS_V1, creditCostsFor, creditLabel, type CreditTariff, type FeatureKey } from "@/lib/credits/config";
import { creditDateLabel, ledgerFeatureLabel, type LedgerRow, type WalletSummary } from "@/lib/credits/wallet-view";
import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";

/*
  K2 (17 Aralık 2026, bayrak `ui.v2.kullanim`): "Kredi ve Kullanım" ekranının, kredi etiketlerinin ve pencerelerin saf
  görünümü. Ağ yok; sunucuda ve tarayıcıda aynı. Sayılar her zaman `config.ts`'ten (elle yazılmaz), adlar
  `PLAN_DISPLAY_NAMES`'ten (Go, Pro, Elite).

  Dil kuralı (K2 madde 6): ceza ya da korkutma yok. "Limitin doldu" yazılmaz. Web paketleri kendiliğinden yenilenmediği
  için (`AUTO_RENEW_SUPPORTED = false`) "yenilenme" yalnız gerçekten yenilenen günlük ücretsiz kredide yazılır; paketlerde
  "dönem sonu".
*/

/** Düğmede kredi etiketi bu sayının ÜSTÜNDEKİ işlerde (K2 madde 2: "maliyeti 8 krediden fazla"). */
export const CREDIT_TAG_MIN = 8;

/** K2 eki: yükseltme penceresinde ve süre bitimi e-postasında. */
export const KEEP_WORK_LINE = "Çalışmaların yerinde kalır; tekrar açmak kredi istemez.";

/** Veli ödeme bağlantısı: yeni ödeme yolu yok, `/pay`'deki var olan panel açık gelir (`?veli=1`). */
export const PARENT_LINK_LABEL = "Velime ödeme linki gönder";
export const PARENT_LINK_HREF = "/pay?veli=1#paketler";

/** Düğmedeki küçük etiket ("30 Kredi"); ucuz işte null. Canlı ses dakikası "15 Kredi / dk". */
export function creditTagLabel(feature: FeatureKey, tariff: CreditTariff = "v1"): string | null {
  const cost = creditCostsFor(tariff)[feature] ?? CREDIT_COSTS_V1[feature];
  if (typeof cost !== "number" || cost <= CREDIT_TAG_MIN) return null;
  return feature === "live_voice_minute" ? `${creditLabel(cost)} / dk` : creditLabel(cost);
}

/** "10 Ocak" (İstanbul günü; yıl yok). */
export function shortDateLabel(iso: string | null | undefined): string | null {
  const full = creditDateLabel(iso);
  return full ? full.replace(/\s+\d{4}$/, "") : null;
}

export type UsageBar = {
  /** 0–100, tam sayı. */
  percent: number;
  /** "%38 kullanıldı" */
  headline: string;
  /** "228 / 600 Kredi · dönem sonu 10 Ocak" */
  detail: string;
};

/**
 * Tek doluluk çubuğu: dönemin Paket Kredisi'nden ne kadarı kullanıldı. Kurucuda, paketi ya da günlük kredisi olmayan
 * hesapta null (çubuk çizilmez; yalnız Ek Kredi gösterilir).
 */
export function usageBar(summary: WalletSummary | null): UsageBar | null {
  if (!summary || summary.unlimited) return null;
  const total = Math.max(0, Math.trunc(summary.periodCreditsTotal));
  if (total <= 0) return null;
  const left = Math.min(total, Math.max(0, Math.trunc(summary.periodCredits)));
  if (!summary.freeDaily && !summary.periodExpiresAt) return null;
  const used = total - left;
  const percent = Math.round((used / total) * 100);
  const end = summary.freeDaily ? "yarın yenilenir" : (() => {
    const day = shortDateLabel(summary.periodExpiresAt);
    return day ? `dönem sonu ${day}` : null;
  })();
  const amounts = `${used.toLocaleString("tr-TR")} / ${total.toLocaleString("tr-TR")} Kredi`;
  return { percent, headline: `%${percent} kullanıldı`, detail: end ? `${amounts} · ${end}` : amounts };
}

/**
 * Kredi bitince tek cümle (K2 madde 6): korkutmadan, ne zaman yenileneceğini söyler. Kredi varsa null.
 */
export function outOfCreditsLine(summary: WalletSummary | null): string | null {
  if (!summary || summary.unlimited || summary.totalCredits > 0) return null;
  if (summary.freeDaily) return "Bugünün kredisi bitti; yarın yenilenir.";
  const day = shortDateLabel(summary.periodExpiresAt);
  return day ? `Bu dönemin kredisi bitti; dönem sonu ${day}.` : "Kredin bitti.";
}

export type UsageRow = { label: string; count: number; credits: number };

/**
 * Dönemde neye harcandığı (K2 madde 1): özellik başına kaç kez ve kaç kredi, en çoktan en aza. İade, harcamayı ve sayıyı
 * geri alır. Sıfır tutarlı satırlar (kurucu) sayılmaz.
 */
export function usageBreakdown(rows: readonly LedgerRow[] | null | undefined): UsageRow[] {
  const groups = new Map<string, UsageRow>();
  // İade önceki dönemdeki bir işlem için gelebilir. Anahtarı bilinen iadeyi yalnız kendi harcamasına uygula.
  const refunds = new Map<string, number>();
  const unpaired = [];
  for (const row of rows ?? []) {
    const original = row.metadata?.original_key;
    const key = typeof original === "string" && original ? original :
      row.idempotency_key?.startsWith("refund:") ? row.idempotency_key.slice(7) : null;
    if (row.entry_type === "refund" && key) {
      const amount = Math.trunc(Number(row.delta));
      if (Number.isSafeInteger(amount) && amount > 0) refunds.set(key, (refunds.get(key) ?? 0) + amount);
    } else {
      unpaired.push(row);
    }
  }
  // Eski, anahtarsız satırlarda önce harcamayı sonra iadeyi uygula.
  for (const row of unpaired.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) ||
    Number(a.entry_type === "refund") - Number(b.entry_type === "refund"))) {
    if (row.entry_type !== "debit" && row.entry_type !== "refund") continue;
    const delta = Math.trunc(Number(row.delta ?? 0)) || 0;
    if (delta === 0) continue;
    const label = ledgerFeatureLabel(row) ?? "Diğer";
    const group = groups.get(label) ?? { label, count: 0, credits: 0 };
    if (row.entry_type === "debit") {
      const net = Math.abs(delta) - (row.idempotency_key ? refunds.get(row.idempotency_key) ?? 0 : 0);
      if (net <= 0) continue;
      group.count += 1;
      group.credits += net;
    } else {
      group.count = Math.max(0, group.count - 1);
      group.credits = Math.max(0, group.credits - Math.abs(delta));
    }
    groups.set(label, group);
  }
  return [...groups.values()]
    .filter((row) => row.credits > 0)
    .sort((a, b) => b.credits - a.credits || b.count - a.count || a.label.localeCompare(b.label, "tr"));
}

/** "Ders · 18 kez · 108 Kredi" */
export function usageRowLine(row: UsageRow): string {
  return `${row.label} · ${row.count.toLocaleString("tr-TR")} kez · ${creditLabel(row.credits)}`;
}

/** Hoş geldin ve davet kredileri (ayrı satırda; K2 madde 1). */
export function earnedRows(rows: readonly LedgerRow[] | null | undefined): UsageRow[] {
  const welcome: UsageRow = { label: "Hoş geldin hediyesi", count: 0, credits: 0 };
  const referral: UsageRow = { label: "Davet hediyesi", count: 0, credits: 0 };
  for (const row of rows ?? []) {
    const delta = Math.trunc(Number(row.delta ?? 0)) || 0;
    if (delta <= 0) continue;
    if (row.entry_type === "welcome_grant") {
      welcome.count += 1;
      welcome.credits += delta;
    } else if (row.entry_type === "topup_grant" && String(row.idempotency_key ?? "").startsWith("referral")) {
      referral.count += 1;
      referral.credits += delta;
    }
  }
  return [welcome, referral].filter((row) => row.credits > 0);
}

/** "+25 Kredi" */
export function earnedRowLine(row: UsageRow): string {
  return `${row.label} · +${creditLabel(row.credits)}`;
}

const DAY_MS = 86_400_000;

/**
 * Dökümün başlangıcı: günlük ücretsiz kredide bugünün başı (İstanbul), pakette son Paket Kredisi yüklemesi, o da yoksa
 * son 30 gün.
 */
export function usagePeriodStart(
  summary: Pick<WalletSummary, "freeDaily"> | null,
  lastPeriodGrantAt: string | null,
  now: Date = new Date(),
): string {
  if (summary?.freeDaily) {
    const local = new Date(now.getTime() + 3 * 3_600_000);
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), -3)).toISOString();
  }
  if (lastPeriodGrantAt && Number.isFinite(Date.parse(lastPeriodGrantAt))) return new Date(lastPeriodGrantAt).toISOString();
  return new Date(now.getTime() - 30 * DAY_MS).toISOString();
}

// ---- "Kredi yetmedi" penceresi --------------------------------------------------------------------------------------

/** "Bu iş 25 Kredi, sende 12 var." (K2 madde 5) */
export function shortfallLine(required: number, available: number): string {
  return `Bu iş ${creditLabel(required)}, sende ${Math.max(0, Math.trunc(available)).toLocaleString("tr-TR")} var.`;
}

export type CheaperPath = { label: string; href: string; credits: number };

/**
 * Daha ucuz yol (K2 madde 5): tahta yerine öğretmenin sohbette anlatması, resimli video yerine podcast. İşin hangisi
 * olduğu 402'yi döndüren adresten ve tutardan anlaşılır; bakiye ucuz yola yetmiyorsa öneri yok.
 */
export function cheaperPath(input: { path: string | null | undefined; required: number; available: number; tariff?: CreditTariff }): CheaperPath | null {
  const costs = creditCostsFor(input.tariff ?? "v1");
  const path = input.path ?? "";
  let path2: CheaperPath | null = null;
  if (path.startsWith("/api/learning/board")) {
    path2 = { label: "Tahtada değil, öğretmenin sohbette anlatsın", href: "/ogretmen", credits: costs.chat_message };
  } else if (path.startsWith("/api/learning/exam-prep/video") && input.required === costs.video_lesson) {
    path2 = { label: "Video yerine podcast dinle", href: "/studio/podcast", credits: costs.podcast };
  }
  if (!path2 || path2.credits >= input.required || input.available < path2.credits) return null;
  return path2;
}

// ---- Yükseltme penceresi --------------------------------------------------------------------------------------------

/** "Podcast Pro'da" */
export function proFeatureTitle(name: string): string {
  return `${name} ${PLAN_DISPLAY_NAMES.plus}'da`;
}
