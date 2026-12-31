// @vitest-environment jsdom
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import KredilerPage from "@/app/krediler/page";
import OdemelerPage from "@/app/odemeler/page";
import { StoreManageRow } from "@/components/settings/store-manage-row";
import { storeManageUrl } from "@/lib/billing/store-products";
import { fakeSupabase, has } from "./helpers/query-recorder";

const now = new Date().toISOString();
const earned = [
  { id: "w", entry_type: "welcome_grant", delta: 25, created_at: now },
  { id: "r", entry_type: "topup_grant", delta: 15, idempotency_key: "referral:test", created_at: now },
];
const spent = [
  { id: "p2", entry_type: "refund", delta: 30, feature_key: "podcast", idempotency_key: "refund:p", created_at: now },
  { id: "l", entry_type: "debit", delta: -6, feature_key: "lesson", idempotency_key: "l", created_at: now },
  { id: "p", entry_type: "debit", delta: -30, feature_key: "podcast", idempotency_key: "p", created_at: now },
];
const balance = [...earned, ...spent].reduce((sum, row) => sum + row.delta, 0);
const db = fakeSupabase((call) => {
  if (call.table === "credit_ledger") {
    if (has(call, "eq", "entry_type", "period_grant")) return { data: null };
    if (has(call, "in", "entry_type", ["welcome_grant", "topup_grant"])) return { data: earned };
    if (has(call, "in", "entry_type", ["debit", "refund"])) return { data: spent };
    return { data: [...spent, ...earned] };
  }
  if (call.table === "payments") return { data: [
    { id: "test", status: "paid", merchant_oid: "test-order", amount_try: 100, created_at: now, plans: { name: "Pro" } },
  ] };
  if (call.table === "subscriptions") return { data: {
    current_period_end: new Date(Date.now() + 86400000).toISOString(), status: "active", auto_renew: true,
    billing_period: "monthly", plans: { name: "Pro", price_try: 100 },
  } };
  return { data: [] };
});
const session = () => ({ supabase: db.service, user: { id: "test" } });
vi.mock("@/lib/auth/session", () => ({ requireUser: () => session(), requireStudentArea: () => session() }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => db.service }));
vi.mock("@/lib/student/parity-shell-props", () => ({
  loadParityShellProps: () => ({ account: { isPremium: true, isAdmin: false }, usage: {} }),
}));
vi.mock("@/lib/credits/service", () => ({ readCreditWallet: async () => ({
  totalCredits: balance, bonusTopupCredits: balance, periodCredits: 0, periodCreditsTotal: 0,
  periodExpiresAt: null, welcomeGranted: true,
}) }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: () => "v2" }));
vi.mock("@/lib/credits/forecast-server", () => ({ loadCreditForecast: async () => null }));
vi.mock("@/lib/credits/welcome", () => ({ grantWelcomeWithNotice: vi.fn() }));
vi.mock("@/lib/billing/free-preview", () => ({ freePreview: vi.fn() }));
vi.mock("@/lib/payments/refund", () => ({ parseRefundReason: vi.fn() }));
vi.mock("@/components/parity/page-shell", () => ({ PageShell: ({ children }: PropsWithChildren) => children }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: PropsWithChildren) => children }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: PropsWithChildren) => children }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("kazanım ve iade sonrası toplam, işlem dökümü, makbuz ve web iptal yolu", async () => {
  const { unmount } = render(await KredilerPage());
  expect(screen.getByTestId("usage-overview").textContent).toContain("34 Kredi");
  expect(screen.getByTestId("usage-earned").textContent).toContain("+25 Kredi");
  expect(screen.getByTestId("usage-earned").textContent).toContain("+15 Kredi");
  expect(screen.getByTestId("usage-breakdown").textContent).toContain("6 Kredi");
  expect(screen.getByTestId("usage-breakdown").textContent).not.toContain("Podcast");
  expect(screen.getByRole("link", { name: /Makbuzlar/ }).getAttribute("href")).toBe("/odemeler");
  unmount();
  render(await OdemelerPage());
  expect(screen.getByRole("button", { name: "Yenilemeyi durdur" })).toBeTruthy();
  expect(screen.getByRole("link", { name: /Sözleşme örneği/ }).getAttribute("href")).toBe("/odemeler/sozlesme/test-order");
  expect(db.calls.every((call) => call.op === "select")).toBe(true);
  expect(db.rpcCalls).toHaveLength(0);
});

it.each([["app_store", "ios"], ["play_store", "android"]] as const)(
  "%s için ayarlardaki yönetim yolu ilgili mağazayı gösterir", async (store, platform) => {
    const fetcher = vi.fn(async () => Response.json({ subscription: { store } }));
    vi.stubGlobal("fetch", fetcher);
    const { unmount } = render(await KredilerPage());
    expect(screen.getByRole("link", { name: /Mağaza aboneliğini/ }).getAttribute("href")).toBe("/ayarlar#kullanim");
    unmount();
    render(<StoreManageRow />);
    const link = await screen.findByRole("link", { name: /Aboneliği mağazada yönet/ });
    expect(link.getAttribute("href")).toBe(storeManageUrl(platform));
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/payments/subscription", { credentials: "same-origin" });
  },
);
