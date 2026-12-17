import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isStoreOrder, storeKindOf, storeManagedUsers } from "@/lib/billing/store-subscription";
import { parseRevenueCatBody, storeNetKurus } from "@/lib/billing/revenuecat-webhook";
import { FX_DEVIATION_LIMIT, usdTryDeviation } from "@/lib/founder-cockpit/fx-deviation";
import { STORE_MANAGE_COPY } from "@/lib/billing/store-manage-copy";

/*
  M1 (17 Aralık 2026): mağaza ödemesi açılmadan önce. Yenileme turu mağaza aboneliğini atlar, Ayarlar mağazada yönetme
  bağlantısını gösterir, mağaza satın almasına komisyon sonrası net tutar yazılır, kur girişinde %5'ten büyük sapma uyarılır.
*/

const read = (path: string) => readFileSync(path, "utf8");
const monthly = { billing_period: "monthly" };

describe("mağaza aboneliğini tanıma", () => {
  it("sipariş numarası RC ile başlıyorsa mağaza ödemesi", () => {
    expect(isStoreOrder("RCGPA12345")).toBe(true);
    expect(isStoreOrder("CP1712345abc")).toBe(false);
    expect(isStoreOrder("RC")).toBe(false);
    expect(isStoreOrder(null)).toBe(false);
  });

  it("en son ödenmiş abonelik ödemesi belirler; Ek Kredi ödemesi sayılmaz; veli ödemesi hak sahibine", () => {
    const managed = storeManagedUsers([
      // Önce web, sonra mağaza: mağaza abonesi.
      { user_id: "a", merchant_oid: "CPweb1", created_at: "2026-11-01T00:00:00Z", plans: monthly },
      { user_id: "a", merchant_oid: "RCx1", created_at: "2026-12-01T00:00:00Z", plans: monthly },
      // Önce mağaza, sonra web: web abonesi.
      { user_id: "b", merchant_oid: "RCx2", created_at: "2026-11-01T00:00:00Z", plans: monthly },
      { user_id: "b", merchant_oid: "CPweb2", created_at: "2026-12-01T00:00:00Z", plans: monthly },
      // Web aboneliği + sonradan mağazadan Ek Kredi: web abonesi kalır.
      { user_id: "c", merchant_oid: "CPweb3", created_at: "2026-11-01T00:00:00Z", plans: monthly },
      { user_id: "c", merchant_oid: "RCx3", created_at: "2026-12-01T00:00:00Z", plans: { billing_period: "one_time" } },
      // Veli öder, öğrenci yararlanır.
      { user_id: "veli", beneficiary_user_id: "d", merchant_oid: "RCx4", created_at: "2026-12-01T00:00:00Z", plans: [monthly] },
    ]);
    expect([...managed.keys()].sort()).toEqual(["a", "d"]);
    expect(managed.get("a")).toEqual({ orderId: "RCx1", paidAt: "2026-12-01T00:00:00Z" });
  });

  it("mağaza adı RevenueCat'in store alanından", () => {
    expect(storeKindOf("APP_STORE")).toBe("app_store");
    expect(storeKindOf("play_store")).toBe("play_store");
    expect(storeKindOf("STRIPE")).toBe("unknown");
    expect(storeKindOf(undefined)).toBe("unknown");
  });
});

describe("komisyon sonrası net tutar", () => {
  const event = (extra: Record<string, unknown>) =>
    parseRevenueCatBody({ event: { id: "e1", type: "INITIAL_PURCHASE", ...extra } })!;

  it("TL tutarı ve iki oran varsa kuruş olarak hesaplanır", () => {
    const parsed = event({ price_in_purchased_currency: 599, currency: "TRY", commission_percentage: 0.15, tax_percentage: 0.1525 });
    expect(storeNetKurus(parsed)).toBe(Math.round(599 * (1 - 0.15 - 0.1525) * 100));
  });

  it("bir alan eksikse, para birimi TL değilse ya da oranlar tutarsızsa yazılmaz (tahmin yok)", () => {
    expect(storeNetKurus(event({ price_in_purchased_currency: 599, currency: "TRY", commission_percentage: 0.15 }))).toBeNull();
    expect(storeNetKurus(event({ price_in_purchased_currency: 9.99, currency: "USD", commission_percentage: 0.15, tax_percentage: 0 }))).toBeNull();
    expect(storeNetKurus(event({ price_in_purchased_currency: 599, currency: "TRY", commission_percentage: 0.7, tax_percentage: 0.4 }))).toBeNull();
    expect(storeNetKurus(event({ price_in_purchased_currency: "599", currency: "TRY", commission_percentage: 0.15, tax_percentage: 0 }))).toBeNull();
  });

  it("satın alma yolu net tutarı yazar ama yazım düşerse satın almayı durdurmaz", () => {
    const apply = read("src/lib/billing/revenuecat-apply.ts");
    expect(apply).toContain("const net = storeNetKurus(event);");
    expect(apply).toContain('update({ net_amount_try: net })');
    expect(apply.indexOf("net_amount_try")).toBeLessThan(apply.indexOf('rpc("finalize_paytr_payment"'));
    const migration = read("supabase/migrations/20261217200000_payments_net_amount.sql");
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS net_amount_try integer/);
    expect(migration).not.toMatch(/\b(DROP|DELETE|UPDATE)\b/);
    expect(read("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql")).toContain("DROP COLUMN IF EXISTS net_amount_try");
  });
});

describe("kur sapması uyarısı", () => {
  it("%5'e kadar sessiz, üstünde uyarı; virgül hatası yakalanır", () => {
    expect(FX_DEVIATION_LIMIT).toBe(0.05);
    expect(usdTryDeviation(51, 53)).toBeNull();
    expect(usdTryDeviation(51, 53.6)?.percent).toBe(5);
    expect(usdTryDeviation(51, 5.1)?.percent).toBe(90);
    expect(usdTryDeviation(51, 510)?.message).toContain("%900");
    expect(usdTryDeviation(0, 51)).toBeNull();
  });

  it("form uyarır, aynı değer ikinci kez gönderilince kaydeder", () => {
    const form = read("src/components/admin/kokpit/kokpit-settings-form.tsx");
    expect(form).toContain("usdTryDeviation(settings.usdTryRate, usdTryRate)");
    expect(form).toContain("fxConfirmed.current !== usdTryRate");
  });
});

describe("yenileme turu ve Ayarlar", () => {
  it("yenileme turu mağaza aboneliğine hatırlatma ve /pay e-postası göndermez", () => {
    const cron = read("src/app/api/cron/subscription-renewal/route.ts");
    const skip = cron.indexOf("if (storeManaged.has(sub.user_id) && !storeTrials.has(sub.id)) {");
    expect(skip).toBeGreaterThan(0);
    const block = cron.slice(skip, cron.indexOf("const storeTrial = storeTrials.get(sub.id);"));
    expect(block).toContain("continue;");
    expect(block).not.toContain("pushNotice");
    expect(block).toContain("STORE_RENEWAL_GRACE_MS");
  });

  it("web'den mağaza aboneliği iptal edilemez; Ayarlar mağaza bağlantısını gösterir", () => {
    const route = read("src/app/api/payments/subscription/route.ts");
    expect(route).toContain('code: "store_managed"');
    expect(route).toContain("store: store?.store ?? null");
    const page = read("src/app/ayarlar/page.tsx");
    expect(page).toContain("<StoreManageRow />");
    const row = read("src/components/settings/store-manage-row.tsx");
    expect(row).toContain("storeManageUrl(\"ios\")");
    expect(row).toContain("storeManageUrl(\"android\")");
    expect(STORE_MANAGE_COPY.title).toBe("Aboneliği mağazada yönet");
  });
});
