// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NativeSubscriptionScreen } from "@/components/billing/native-subscription-screen";
import { storeConsumableOffers, storeOffersFromPlans } from "@/lib/billing/store-products";
import { STORE_PURCHASE_COPY } from "@/lib/platform/native-purchases";

const h = vi.hoisted(() => ({
  buy: vi.fn(), restore: vi.fn(), ensure: vi.fn(), credit: vi.fn(), status: vi.fn(), refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/credits/wallet-store", () => ({ refreshCredits: h.credit }));
vi.mock("@/lib/platform/native-purchases", async original => ({
  ...await original<typeof import("@/lib/platform/native-purchases")>(),
  ensureStorePurchases: h.ensure, buyStoreProduct: h.buy, restoreStorePurchases: h.restore,
  storePriceStrings: async () => ({}), storeTrialDays: async () => 3,
}));

const offers = storeOffersFromPlans([{ slug: "plus-aylik", price_try: 59900, active: true }]);
const consumables = storeConsumableOffers([{ slug: "ek-kredi-200", price_try: 19900, active: true }]);
const transactionId = "GPA.1234-5678-9012-34567";
const request = vi.fn(async (url: string, options?: RequestInit) => {
  if (url === "/api/payments/status") return Response.json({ plus: true, plan: "Sigma" });
  if (url === "/api/payments/store-status") return h.status(JSON.parse(String(options?.body)));
  throw new Error("Beklenmedik ağ isteği");
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.stubGlobal("fetch", request);
  h.buy.mockResolvedValue({ transactionId });
  h.ensure.mockResolvedValue(true);
  h.restore.mockResolvedValue(true);
  h.credit.mockResolvedValue(undefined);
  h.status.mockImplementation(() => Response.json({ state: "pending" }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function start(which: "buy" | "topup" | "restore", currentPlan: string | null = "Sigma") {
  const view = render(<NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId="student" currentPlan={currentPlan} />);
  const selector = which === "buy" ? ".cx-store-buy" : which === "restore" ? ".cx-store-actions .cx-store-restore" : "[data-product]";
  await act(async () => { fireEvent.click(view.container.querySelector(selector)!); });
  return view;
}
async function advance(ms = 25_000) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

it("geciken sipariş önceki Sigma ile açılmaz, düğme tahsilat yerine aynı siparişi yoklar", async () => {
  const view = await start("buy");
  await advance();
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.status).toHaveBeenCalledWith({ productId: "plus_monthly", transactionId });
  expect(h.status).toHaveBeenCalledTimes(8);
  h.status.mockResolvedValueOnce(Response.json({ state: "subscription" }));
  fireEvent.click(view.getByRole("button", { name: /Tekrar kontrol et/ }));
  await advance();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.toast.success).toHaveBeenCalledWith(STORE_PURCHASE_COPY.subscriptionDone);
});
it("teslim edilmemiş ek kredi için zaman geçmesi veya yanıt alınamaması yeterli olmaz", async () => {
  h.status.mockRejectedValue(new Error("offline"));
  await start("topup");
  await advance();
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.status).toHaveBeenCalledWith({ productId: "ek_kredi_200", transactionId });
  expect(h.credit).not.toHaveBeenCalled();
});
it("yalnız beklenen ürün tipi için cüzdan bir kez yenilenir", async () => {
  h.status.mockResolvedValueOnce(Response.json({ state: "subscription" }))
    .mockResolvedValueOnce(Response.json({ state: "trial" }))
    .mockResolvedValueOnce(Response.json({ state: "credits" }));
  await start("topup");
  await advance();
  expect(h.status).toHaveBeenCalledTimes(3);
  expect(h.toast.success).toHaveBeenCalledWith(STORE_PURCHASE_COPY.creditsDone);
  expect(h.credit).toHaveBeenCalledOnce();
});
it.each(["subscription", "trial"])("deneme teklifi görünse bile gerçek teslim türü söylenir · %s", async state => {
  h.status.mockResolvedValueOnce(Response.json({ state }));
  await start("buy", null);
  await advance();
  expect(h.toast.success).toHaveBeenCalledWith(state === "trial" ? STORE_PURCHASE_COPY.trialDone : STORE_PURCHASE_COPY.subscriptionDone);
});
it("iade edilen siparişin sorgusu durur, başarı bildirilmez", async () => {
  h.status.mockResolvedValueOnce(Response.json({ state: "refunded" }));
  await start("buy");
  await advance();
  expect(h.status).toHaveBeenCalledOnce();
  expect(h.toast.success).not.toHaveBeenCalled();
});
it("işlem kimliği yoksa önceki ödemeye bakılmaz", async () => {
  h.buy.mockResolvedValueOnce({ transactionId: null });
  await start("topup");
  await advance();
  expect(request).not.toHaveBeenCalled();
  expect(h.toast.success).not.toHaveBeenCalled();
});
it("iptal sonrası hesaba, cüzdana veya durum ucuna gidilmez", async () => {
  h.buy.mockResolvedValueOnce("cancelled");
  await start("buy");
  await advance();
  expect(h.toast).toHaveBeenCalledWith(STORE_PURCHASE_COPY.cancelled);
  expect(request).not.toHaveBeenCalled();
});
it.each(["ensure", "restore"])("mağaza hatasında eski plan geri yüklenmiş sayılmaz · %s", async step => {
  h[step as "ensure" | "restore"].mockResolvedValue(false);
  await start("restore");
  await advance();
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.toast.error).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
});
it("doğrulanmış geri yüklemede etkin planı gösterir", async () => {
  await start("restore");
  await advance();
  expect(h.restore).toHaveBeenCalledOnce();
  expect(h.toast.success).toHaveBeenCalledWith(expect.stringContaining("Sigma"));
});
it("işlem sürerken ikinci satın alma ve geri yükleme kapalıdır", async () => {
  const view = await start("buy");
  for (const el of view.container.querySelectorAll(".cx-store-restore, .cx-store-buy")) {
    expect(el.hasAttribute("disabled")).toBe(true);
  }
  view.unmount();
  await advance();
  expect(h.toast.success).not.toHaveBeenCalled();
});

it("hesap değiştiğinde bekleyen yanıt yeni öğrenciyi etkilemez", async () => {
  const view = await start("topup");
  view.rerender(<NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId="other" currentPlan={null} />);
  await advance();
  expect(h.status).toHaveBeenCalledOnce();
  expect(view.container.querySelector(".cx-store-buy")?.hasAttribute("disabled")).toBe(false);
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(view.queryByText("Tekrar kontrol et")).toBeNull();
});
it("boş mağaza hesabında eski web planı geri yüklemeye dönüşmez", async () => {
  h.restore.mockResolvedValueOnce("empty");
  await start("restore");
  await advance();
  expect(request).not.toHaveBeenCalled();
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("bulunamadı"));
});
it("aynı düğmeye arka arkaya dokunmak tek bir mağaza işlemi başlatır", async () => {
  const view = render(<NativeSubscriptionScreen platform="ios" offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId="student" currentPlan={null} />);
  const el = view.container.querySelector(".cx-store-buy")!;
  await act(async () => { fireEvent.click(el); fireEvent.click(el); });
  await advance();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.status).toHaveBeenCalledTimes(8);
  expect(request.mock.calls.every(([url, opts]) => url === "/api/payments/store-status" &&
    opts?.method === "POST" && opts?.cache === "no-store")).toBe(true);
});
