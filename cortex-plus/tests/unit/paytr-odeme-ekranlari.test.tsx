// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import PricingPage from "@/app/fiyatlandirma/page";
import PayPage from "@/app/pay/page";
import { usageForecast } from "@/lib/credits/forecast";
import { loadCreditForecast } from "@/lib/credits/forecast-server";
import { creditTariff } from "@/lib/credits/tariff";
import ParentPage from "@/app/veli-odeme/[token]/page";

// Gerçek sunucu sayfaları ve satın alma düğmeleri. İstek ve ödeme yapılmaz.
const plans = [
  { id: "p", slug: "plus-aylik", name: "Plus", price_try: 59900, billing_period: "monthly", is_premium: true },
  { id: "t", slug: "ek-kredi-200", name: "Ek Kredi", price_try: 19900, billing_period: "one_time", is_premium: false },
];
const db = {
  from(table: string) {
    const query = {
      select: () => query, eq: () => query,
      order: async () => ({ data: plans }),
      maybeSingle: async () => ({ data: table === "plans" ? plans[0] : { full_name: "Test" } }),
    };
    return query;
  },
  auth: { admin: { getUserById: async () => null } },
};
vi.mock("@/lib/credits/forecast-server", () => ({ loadCreditForecast: vi.fn(async () => null) }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: vi.fn(async () => "v1") }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => db, createServiceClient: () => db }));
vi.mock("@/lib/auth/session", () => ({ requireUser: () => ({ supabase: db, user: { id: "student" } }) }));
vi.mock("@/lib/payments/parent-link", () => ({
  verifyParentPayToken: () => ({ ok: true, claims: { planId: "p", studentId: "student", nonce: "n" } }),
  maskEmail: () => null,
}));
vi.mock("@/lib/billing/entitlements", () => ({ getUserEntitlements: async () => ({}) }));
vi.mock("@/lib/student/account-context", () => ({ getStudentAccountContext: async () => null }));
vi.mock("@/lib/student/subscription-badge", () => ({ getSubscriptionBadge: async () => null }));
vi.mock("@/lib/ui-v2/flags", () => ({ uiV2: async () => false }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/parity/marketing", () => ({ ParityMarketingPage: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/billing/promo-redeem", () => ({ PromoRedeem: () => null }));
vi.mock("@/components/billing/native-subscription-screen", () => ({ NativeSubscriptionScreen: () => null }));
vi.mock("@/components/marketing/advantage-sections", () => ({ PricingAdvantageStrip: () => null }));
vi.mock("@/components/marketing/answer-faq-section", () => ({ AnswerFaqSection: () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));

afterEach(() => { vi.unstubAllEnvs(); });

it.each([
  { vercel: "production", mode: "1", enabled: false },
  { vercel: "production", mode: "", enabled: false },
  { vercel: "production", mode: "yanlış", enabled: false },
  { vercel: "production", mode: " 0 ", enabled: true },
  { vercel: "production", mode: "0", enabled: false, missingKey: true },
  { vercel: "preview", mode: "0", enabled: false },
  { vercel: "preview", mode: "1", enabled: true },
])("PayTR $vercel, kip $mode, ödeme açık mı · $enabled", async ({ vercel, mode, enabled, missingKey }) => {
  vi.stubEnv("PAYTR_MERCHANT_ID", "yerel");
  vi.stubEnv("PAYTR_MERCHANT_KEY", "yerel");
  vi.stubEnv("PAYTR_MERCHANT_SALT", missingKey ? "" : "yerel");
  vi.stubEnv("VERCEL_ENV", vercel);
  vi.stubEnv("PAYTR_TEST_MODE", mode);
  for (const page of [await PricingPage(), await PayPage({ searchParams: Promise.resolve({}) })]) {
    const dom = document.createElement("div");
    dom.innerHTML = renderToStaticMarkup(page);
    expect(dom.querySelector<HTMLButtonElement>('[data-cx-main="plus"]')?.disabled).toBe(!enabled);
    expect(dom.querySelector<HTMLButtonElement>('[data-topup="ek-kredi-200"]')?.disabled).toBe(!enabled);
    expect(!!dom.querySelector('[data-testid="veli-wa-button"]')).toBe(enabled);
  }
  const parent = renderToStaticMarkup(await ParentPage({ params: Promise.resolve({ token: "yerel" }) }));
  expect(parent.includes('data-testid="veli-form"')).toBe(enabled);
  expect(parent.includes("Ödeme şu an kapalı")).toBe(!enabled);
});

it("geçmiş okunamadığında /pay hesabın tarifesini ayrıca okur", async () => {
  vi.mocked(creditTariff).mockResolvedValueOnce("v2");
  const dom = document.createElement("div");
  dom.innerHTML = renderToStaticMarkup(await PayPage({ searchParams: Promise.resolve({}) }));
  expect(creditTariff).toHaveBeenLastCalledWith(db, "student");
  const table = dom.querySelector('[data-testid="credit-cost-table"]')?.textContent;
  expect(table).toContain("Ders + Canlı Defter6 Kredi");
  expect(table).toContain("Podcast30 Kredi");
});

it.each([
  [10,"week","Go",350,7,"349"],
  [55,"plus","Pro",600,30,"599"],
  [100,"sigma","Elite",2200,30,"1.999"],
] as const)("K068 · günde %i kredi ile en ucuz yeterli kart, fiyat ve yenileme aynı sayfada", async (daily,key,label,credits,days,price) => {
  const original = plans.slice();
  try {
    plans.push(
      { id:"w",slug:"plus-haftalik",name:"Go",price_try:34900,billing_period:"weekly",is_premium:true },
      { id:"s",slug:"sigma-aylik",name:"Elite",price_try:199900,billing_period:"monthly",is_premium:true },
    );
    const now = Date.parse("2026-12-29T12:00:00+03:00");
    const forecast = usageForecast(Array.from({length:7},(_,i)=>({
      created_at:new Date(now - (i+1)*86400000).toISOString(),amount:daily,
    })), "v2", now);
    vi.mocked(loadCreditForecast).mockResolvedValueOnce(forecast);
    const dom = document.createElement("div");
    dom.innerHTML = renderToStaticMarkup(await PayPage({searchParams:Promise.resolve({})}));
    const choices = dom.querySelectorAll(".cs-pay-card--recommended");
    expect(choices).toHaveLength(1);
    expect(choices[0].getAttribute("data-testid")).toBe("plan-"+key);
    expect(choices[0].textContent).toContain(label);
    expect(choices[0].textContent).toContain(price);
    expect(choices[0].textContent).toContain(days+" gün geçerli");
    expect(choices[0].textContent).toContain(credits.toLocaleString("tr-TR")+" Kredi");
    expect(dom.textContent).toContain("7 günde yaklaşık "+(daily*7)+" kredi gerekir");
    expect(dom.textContent).toContain("en uygun paket "+label);
    expect(dom.textContent).toContain("paketler kendiliğinden yenilenmez");
  } finally { plans.splice(0,plans.length,...original); }
});
