// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadStoreIntent, loadStoreReturn, saveStoreIntent } from "@/lib/billing/pending-store";
import { useStoreCheckout } from "@/components/billing/use-store-checkout";
import { NativeSubscriptionScreen } from "@/components/billing/native-subscription-screen";
import { storeConsumableOffers, storeOffersFromPlans } from "@/lib/billing/store-products";
import { STORE_PURCHASE_COPY } from "@/lib/platform/native-purchases";

const h = vi.hoisted(() => ({
  recover: vi.fn(), buy: vi.fn(), restore: vi.fn(), ensure: vi.fn(), prices: vi.fn(), credit: vi.fn(), status: vi.fn(), refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
// jsdom lacks IndexedDB. Only the storage transport is simulated here.
// The process-restart test covers strict writes and actual Chromium storage.
const journal = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/billing/store-journal", () => ({
  journalTransaction: async (user: string, change: (stored: unknown) => { value: unknown; write?: unknown }) => {
    const result = change(journal.get(user));
    if (result.write !== undefined) journal.set(user, result.write);
    return result.value;
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/credits/wallet-store", () => ({ refreshCredits: h.credit }));
vi.mock("@/lib/platform/native-purchases", async original => ({
  ...await original<typeof import("@/lib/platform/native-purchases")>(),
  recoverStoreTransaction: h.recover, ensureStorePurchases: h.ensure, buyStoreProduct: h.buy, restoreStorePurchases: h.restore,
  storePriceStrings: h.prices, storeTrialDays: async () => 3,
}));

const offers = storeOffersFromPlans([{ slug: "plus-aylik", price_try: 59900, active: true }]);
const consumables = storeConsumableOffers([{ slug: "ek-kredi-200", price_try: 19900, active: true }]);
const transactionId = "GPA.1234-5678-9012-34567";
const request = vi.fn(async (url: string, options?: RequestInit) => {
  if (url === "/api/payments/status") return Response.json({ plus: true, plan: "Sigma" });
  if (url === "/api/payments/store-status") return h.status(JSON.parse(String(options?.body)));
  throw new Error("Beklenmedik ağ isteği");
});
let student: string;
let account = 0;
beforeEach(() => {
  student = `student-${++account}`;
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.stubGlobal("fetch", request);
  h.buy.mockResolvedValue({ transactionId });
  h.ensure.mockResolvedValue(true);
  h.prices.mockResolvedValue({});
  h.restore.mockResolvedValue(true);
  h.credit.mockResolvedValue(undefined);
  h.status.mockImplementation(() => Response.json({ state: "pending" }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function mount(currentPlan: string | null = "Sigma", userId = student) {
  return render(<NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId={userId} currentPlan={currentPlan} />);
}
async function start(which: "buy" | "topup" | "restore", currentPlan: string | null = "Sigma") {
  const view = mount(currentPlan);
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
    billing={{ live: true, apiKey: "test" }} userId={student} currentPlan={null} />);
  const el = view.container.querySelector(".cx-store-buy")!;
  await act(async () => { fireEvent.click(el); fireEvent.click(el); });
  await advance();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.status).toHaveBeenCalledTimes(8);
  expect(request.mock.calls.every(([url, opts]) => url === "/api/payments/store-status" &&
    opts?.method === "POST" && opts?.cache === "no-store")).toBe(true);
});

it.each(["buy", "topup"] as const)("bağlantı kesilip ekran yeniden açılınca tek sipariş kalır · %s", async which => {
  h.status.mockRejectedValue(new Error("offline"));
  const first = await start(which);
  await advance();
  first.unmount();
  const next = mount();
  const productId = which === "buy" ? "plus_monthly" : "ek_kredi_200";
  expect(next.container.querySelector(".cx-store-buy")?.hasAttribute("disabled")).toBe(true);
  expect(next.container.querySelector("[data-product]")?.hasAttribute("disabled")).toBe(true);
  h.status.mockResolvedValueOnce(Response.json({ state: which === "buy" ? "subscription" : "credits" }));
  fireEvent.click(next.getByRole("button", { name: "Tekrar kontrol et" }));
  await advance();
  expect(h.status).toHaveBeenLastCalledWith({ productId, transactionId });
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.toast.success).toHaveBeenCalledOnce();
  expect(next.queryByText("Tekrar kontrol et")).toBeNull();
});

it("mağaza yanıtı ekran kapandıktan sonra gelse de fiş kaybolmaz", async () => {
  let finish!: (result: { transactionId: string }) => void;
  h.buy.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const first = await start("topup");
  first.unmount();
  const next = mount();
  expect(next.container.querySelector("[data-product]")?.hasAttribute("disabled")).toBe(true);
  await act(async () => { finish({ transactionId }); });
  expect(h.status).not.toHaveBeenCalled();
  expect(h.toast.success).not.toHaveBeenCalled();
  h.status.mockResolvedValueOnce(Response.json({ state: "credits" }));
  fireEvent.click(next.getByRole("button", { name: "Tekrar kontrol et" }));
  await advance();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.status).toHaveBeenCalledWith({ productId: "ek_kredi_200", transactionId });
  expect(h.toast.success).toHaveBeenCalledWith(STORE_PURCHASE_COPY.creditsDone);
});

it("sorgu yarıda kesilirse bekleyen işlem yalnız sahibine görünür", async () => {
  const first = await start("buy");
  first.unmount();
  await advance();
  const other = mount(null, "other");
  expect(other.queryByText("Tekrar kontrol et")).toBeNull();
  expect(other.container.querySelector(".cx-store-buy")?.hasAttribute("disabled")).toBe(false);
  other.unmount();
  const next = mount();
  expect(next.getByRole("button", { name: "Tekrar kontrol et" })).toBeTruthy();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.toast.success).not.toHaveBeenCalled();
});

it("deneme ve abonelik ekranı aynı anda yalnız bir işlem başlatır", async () => {
  const plan = renderHook(() => useStoreCheckout("test", student));
  const trial = renderHook(() => useStoreCheckout("test", student));
  h.status.mockResolvedValueOnce(Response.json({ state: "pending" }, { status: 429 }));
  await act(async () => {
    const first = plan.result.current.buy("plus_monthly", "subscription");
    const second = trial.result.current.buy("plus_monthly", "subscription");
    await vi.advanceTimersByTimeAsync(25_000);
    await Promise.all([first, second]);
  });
  expect(h.buy).toHaveBeenCalledOnce();
  expect(trial.result.current.pending?.transactionId).toBe(transactionId);
  const staleRetry = trial.result.current.buy;
  h.status.mockResolvedValueOnce(Response.json({ state: "trial" }));
  await act(async () => { await plan.result.current.buy("plus_monthly", "subscription"); });
  await act(async () => { await staleRetry("plus_monthly", "subscription"); });
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.toast.success).toHaveBeenCalledOnce();
  expect(trial.result.current.pending).toBeNull();
});

it("numarasız bekleyen işlem ekrandan çıkışta yeni satın almaya dönüşmez", async () => {
  h.buy.mockResolvedValueOnce({ transactionId: null });
  const first = await start("topup");
  first.unmount();
  const next = mount();
  expect(next.queryByText("Tekrar kontrol et")).toBeNull();
  expect(next.getByRole("link", { name: "Ödeme desteği al" }).getAttribute("href")).toBe("/destek?konu=odeme");
  expect(next.container.querySelector("[data-product]")?.hasAttribute("disabled")).toBe(true);
  await act(async () => { fireEvent.click(next.container.querySelector("[data-product]")!); });
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.status).not.toHaveBeenCalled();
  expect(h.toast.success).not.toHaveBeenCalled();
});

it("mevcut abonelik için geri yükleme önerir ve Ek Kredi seçimini engellemez", async () => {
  h.buy.mockResolvedValueOnce("owned").mockResolvedValueOnce("cancelled");
  const view = await start("buy");
  expect(h.toast).toHaveBeenCalledWith(STORE_PURCHASE_COPY.owned);
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.status).not.toHaveBeenCalled();
  const topup = view.container.querySelector<HTMLButtonElement>("[data-product]")!;
  expect(topup.disabled).toBe(false);
  await act(async () => { fireEvent.click(topup); });
  expect(h.buy).toHaveBeenLastCalledWith("ek_kredi_200", "consumable");
});

it.each(["cancelled", "unavailable", "failed"])("kesin sonuçta kilit kalkar · %s", async result => {
  h.buy.mockResolvedValueOnce(result).mockResolvedValueOnce("cancelled");
  const first = await start("buy");
  first.unmount();
  const next = mount();
  await act(async () => { fireEvent.click(next.container.querySelector(".cx-store-buy")!); });
  expect(h.buy).toHaveBeenCalledTimes(2);
  expect(h.status).not.toHaveBeenCalled();
  expect(h.toast.success).not.toHaveBeenCalled();
});

it("eski bir planı geri yüklemek bekleyen teslimi onaylamaz veya silmez", async () => {
  h.status.mockResolvedValueOnce(Response.json({ state: "pending" }, { status: 429 }));
  const first = await start("topup");
  const restore = first.container.querySelector(".cx-store-actions > .cx-store-restore")!;
  await act(async () => { fireEvent.click(restore); });
  expect(h.restore).toHaveBeenCalledOnce();
  expect(h.toast.success).not.toHaveBeenCalled();
  expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("Bekleyen siparişin henüz doğrulanmadı."));
  expect(first.getByRole("button", { name: "Tekrar kontrol et" })).toBeTruthy();
  expect(h.buy).toHaveBeenCalledOnce();
});

it("işlem kimliği cihaz deposuna veya sunucu çıktısına taşınmaz", async () => {
  const write = vi.spyOn(Storage.prototype, "setItem");
  try {
    h.status.mockResolvedValueOnce(Response.json({ state: "pending" }, { status: 429 }));
    const first = await start("buy");
    first.unmount();
    const html = renderToStaticMarkup(<NativeSubscriptionScreen platform="android" offers={offers}
      billing={{ live: true, apiKey: "test" }} userId={student} currentPlan="Sigma" />);
    expect(html).not.toContain("Tekrar kontrol et");
    expect(html).not.toContain(transactionId);
    expect(write).not.toHaveBeenCalled();
    expect(mount().getByRole("button", { name: "Tekrar kontrol et" })).toBeTruthy();
  } finally {
    write.mockRestore();
  }
});

const go = storeOffersFromPlans([{ slug: "plus-haftalik", price_try: 34900, active: true }]);

it.each(["ios", "android"] as const)("Go yalnız tek seferlik yerel fiyat ve doğrulanmış teslimle açılır · %s", async platform => {
  h.prices.mockResolvedValue({ sinav_haftasi: "₺349,99" });
  h.status.mockResolvedValueOnce(Response.json({ state: "subscription" }))
    .mockResolvedValueOnce(Response.json({ state: "pass" }));
  const view = render(<NativeSubscriptionScreen platform={platform} offers={go} currentPlan={null}
    billing={{ live: true, apiKey: "test" }} userId={student} />);
  expect(view.container.querySelector(".cx-store-buy")!.hasAttribute("disabled")).toBe(true);
  await advance(0);
  const button = view.getByRole("button", { name: "Go · ₺349,99 · tek seferlik" });
  await act(async () => { fireEvent.click(button); fireEvent.click(button); });
  expect(h.prices).toHaveBeenCalledWith([{ productId: "sinav_haftasi", kind: "pass" }]);
  expect(h.buy).toHaveBeenCalledWith("sinav_haftasi", "pass");
  expect(h.buy).toHaveBeenCalledTimes(1);
  expect(h.toast.success).not.toHaveBeenCalled();
  await advance();
  expect(h.toast.success).toHaveBeenCalledWith(STORE_PURCHASE_COPY.passDone);
  expect(h.credit).toHaveBeenCalledOnce();
});

it.each([null, "Go"])("Go fiyatı eksikse veya başka paket açıksa satın alma başlamaz · %s", async currentPlan => {
  if (currentPlan) h.prices.mockResolvedValue({ sinav_haftasi: "₺349" });
  const view = render(<NativeSubscriptionScreen platform="ios" offers={go} currentPlan={currentPlan}
    billing={{ live: true, apiKey: "test" }} userId={student} />);
  await advance(0);
  const button = view.container.querySelector(".cx-store-buy")!;
  expect(button.hasAttribute("disabled")).toBe(true);
  await act(async () => { fireEvent.click(button); });
  expect(h.buy).not.toHaveBeenCalled();
});

it.each(["pass", "subscription", "credits", "refunded", "pending"])("Go geri yüklemesi hesap bakiyesini teslim saymaz · %s", async state => {
  h.restore.mockResolvedValueOnce({ passTransaction: transactionId });
  h.status.mockResolvedValueOnce(Response.json({ state }));
  await start("restore", null);
  expect(h.buy).not.toHaveBeenCalled();
  expect(h.status).toHaveBeenCalledWith({ productId: "sinav_haftasi", transactionId });
  expect(h.status).toHaveBeenCalledTimes(1);
  expect(h.toast.success).toHaveBeenCalledTimes(state === "pass" ? 1 : 0);
  expect(h.credit).toHaveBeenCalledTimes(state === "pass" ? 1 : 0);
});

it("geciken kredi onayı ilk dersin seçimini bekler ve başka hesaba taşınmaz", async () => {
  const lesson = "/deneme-sinavlari/prep-1/dugum/node-1";
  const store = (userId: string, returnTo: string | null) => (
    <NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables}
      billing={{ live: true, apiKey: "test" }} userId={userId} currentPlan="Sigma" returnTo={returnTo} />
  );
  const first = render(store(student, lesson));
  await act(async () => { fireEvent.click(first.container.querySelector("[data-product]")!); });
  await advance();
  expect(first.queryByText("Derse devam et")).toBeNull();
  first.unmount();
  const second = render(store(student, "/deneme-sinavlari/prep-2/dugum/node-2"));
  h.status.mockImplementation(() => Response.json({ state: "credits" }));
  const retry = second.getByRole("button", { name: "Tekrar kontrol et" });
  fireEvent.click(retry);
  fireEvent.click(retry);
  await advance();
  const link = second.getByRole("link", { name: "Derse devam et" });
  expect(link.getAttribute("href")).toBe(lesson);
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.toast.success).toHaveBeenCalledOnce();
  expect(h.credit).toHaveBeenCalledOnce();
  expect(request.mock.calls.every(([url]) => url === "/api/payments/store-status")).toBe(true);
  second.rerender(store("other-student", lesson));
  expect(second.queryByText("Derse devam et")).toBeNull();
  expect(second.queryByText("Ödemen onaylandı")).toBeNull();
});

it("uygulama tamamen kapandıktan sonra mağaza geçmişini okur, aynı ürünü yeniden satın almaz", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  const lesson = "/deneme-sinavlari/prep-1/dugum/node-1";
  const startedAt = Date.now()-30000;
  saveStoreIntent(student, { productId:"ek_kredi_200", kind:"consumable", startedAt, returnTo:lesson+"?private=private-text" });
  expect(loadStoreIntent("other")).toBeNull();
  expect(loadStoreIntent(student)?.returnTo).toBe(lesson);
  h.recover.mockResolvedValueOnce(null).mockResolvedValueOnce(transactionId);
  h.status.mockResolvedValueOnce(Response.json({ state:"credits" }));
  const view = mount();
  const retry = view.getByRole("button",{ name:"Tekrar kontrol et" });
  await act(async()=> { fireEvent.click(retry); });
  expect(h.status).not.toHaveBeenCalled();
  expect(view.queryByText("Derse devam et")).toBeNull();
  await act(async()=> { fireEvent.click(retry); });
  expect(h.recover).toHaveBeenCalledWith(student,"ek_kredi_200","consumable",startedAt);
  expect(h.status).toHaveBeenCalledWith({ transactionId, productId:"ek_kredi_200" });
  expect(view.getByRole("link",{ name:"Derse devam et" }).getAttribute("href")).toBe(lesson);
  expect(h.buy).not.toHaveBeenCalled();
  expect(h.credit).toHaveBeenCalledOnce();
  expect(loadStoreIntent(student)).toBeNull();
});

it("yerel sipariş kaydı makbuz içermez, dış adresi ve eski siparişi geri getirmez", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
  const startTime = Date.now();
  const intent = { productId:"plus_monthly", kind:"subscription" as const, startedAt:startTime, returnTo:"//other.example/ogretmen", transactionId };
  saveStoreIntent(student,intent);
  expect(loadStoreIntent(student)).toEqual({ productId:"plus_monthly", kind:"subscription", startedAt:startTime, returnTo:null });
  expect(JSON.stringify(localStorage)).not.toContain(transactionId);
  vi.advanceTimersByTime(7200001);
  expect(loadStoreIntent(student)).toBeNull();
});

it("mağaza dönüşü yalnız tahta hazırlığı ve düğümünü tutar, ikinci üretimi tetikleyecek soru saklanmaz", () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  const prep = "22222222-2222-4222-8222-222222222222";
  const node = "33333333-3333-4333-8333-333333333333";
  const path = `/tahta?hazirlik=${prep}&dugum=${node}`;
  const intent = { productId: "ek_kredi_200", kind: "consumable" as const, startedAt: Date.now() };
  saveStoreIntent(student, { ...intent, returnTo: path + "&soru=gizli-soru&kaynak=cozum#ek" });
  expect(loadStoreIntent(student)?.returnTo).toBe(path);
  expect(JSON.stringify(localStorage)).not.toContain("gizli-soru");
  saveStoreIntent(student, { ...intent, returnTo: path + "&hazirlik=" + prep });
  expect(loadStoreIntent(student)?.returnTo).toBe("/tahta");
  saveStoreIntent(student, { ...intent, returnTo: "/tahta?soru=gizli-soru" });
  expect(loadStoreIntent(student)?.returnTo).toBe("/tahta");
  saveStoreIntent(student, null);
});

it("telefonda sipariş kalıcı kaydedilemiyorsa ödeme penceresini açmaz", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  try {
    await start("topup");
    expect(h.buy).not.toHaveBeenCalled();
    expect(h.toast.error).toHaveBeenCalledWith(expect.stringContaining("Ödeme başlatılmadı"));
  } finally {
    write.mockRestore();
  }
});

it("mağaza çağrısında kesinti olursa önceden yazılan işlemi geri yükler", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  h.buy.mockRejectedValueOnce(new Error("interrupted"));
  const view = await start("topup");
  expect(loadStoreIntent(student)?.productId).toBe("ek_kredi_200");
  h.recover.mockResolvedValueOnce(transactionId);
  h.status.mockResolvedValueOnce(Response.json({ state: "credits" }));
  await act(async () => { fireEvent.click(view.getByRole("button", { name: "Tekrar kontrol et" })); });
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.credit).toHaveBeenCalledOnce();
  expect(loadStoreIntent(student)).toBeNull();
});

it.each(["ios", "android"] as const)("onaydan sonra kapanışta ders seçimi korunur, işlem ve özel soru geri gelmez · %s", async platform => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
  const path = "/tahta?hazirlik=22222222-2222-4222-8222-222222222222&dugum=33333333-3333-4333-8333-333333333333";
  const view = render(<NativeSubscriptionScreen platform={platform} offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId={student} currentPlan="Sigma" returnTo={path + "&soru=gizli-soru&kaynak=cozum"} />);
  h.status.mockResolvedValueOnce(Response.json({ state: "pending" }))
    .mockResolvedValueOnce(Response.json({ state: "credits" }));
  await act(async () => { fireEvent.click(view.container.querySelector("[data-product]")!); });
  expect(loadStoreReturn(student)).toBeNull();
  await advance();
  expect(view.getByText("Ödemen onaylandı")).toBeTruthy();
  expect(view.getByRole("link", { name: "Derse devam et" }).getAttribute("href")).toBe(path);
  expect(loadStoreIntent(student)).toBeNull();
  expect(loadStoreReturn(student)).toBe(path);
  expect(JSON.stringify(localStorage)).not.toContain("gizli-soru");
  expect(JSON.stringify(localStorage)).not.toContain(transactionId);
  view.unmount();
  const other = mount(null, "other-" + student);
  expect(other.queryByText("Derse devam et")).toBeNull();
  other.unmount();
  const opened = mount();
  expect(opened.queryByText("Ödemen onaylandı")).toBeNull();
  expect(opened.queryByText("Tekrar kontrol et")).toBeNull();
  expect(opened.queryByText("Kaldığın ders")).toBeTruthy();
  const resume = opened.getByRole("link", { name: "Derse devam et" });
  expect(resume.getAttribute("href")).toBe(path);
  resume.addEventListener("click", event => event.preventDefault());
  fireEvent.click(resume);
  expect(loadStoreReturn(student)).toBeNull();
  opened.unmount();
  expect(mount().queryByText("Derse devam et")).toBeNull();
  expect(h.buy).toHaveBeenCalledOnce();
  expect(h.credit).toHaveBeenCalledOnce();
  expect(h.status).toHaveBeenCalledTimes(2);
  expect(h.recover).not.toHaveBeenCalled();
});

it.each(["refunded", "cancelled", "expired"])("iade, iptal ve süresi dolmuş dönüş yeni bir derse bağlanmaz · %s", async outcome => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  const view = render(<NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables}
    billing={{ live: true, apiKey: "test" }} userId={student} currentPlan="Sigma" returnTo="/deneme-sinavlari/p/dugum/n" />);
  if (outcome === "cancelled") h.buy.mockResolvedValueOnce("cancelled");
  h.status.mockResolvedValueOnce(Response.json({ state: outcome === "expired" ? "credits" : "refunded" }));
  await act(async () => { fireEvent.click(view.container.querySelector("[data-product]")!); });
  view.unmount();
  if (outcome === "expired") {
    expect(loadStoreReturn(student)).toBe("/deneme-sinavlari/p/dugum/n");
    vi.advanceTimersByTime(7_200_001);
  }
  expect(loadStoreReturn(student)).toBeNull();
  expect(loadStoreIntent(student)).toBeNull();
  expect(mount().queryByText("Derse devam et")).toBeNull();
  expect(h.credit).toHaveBeenCalledTimes(outcome === "expired" ? 1 : 0);
});

it("satın alma öncesi kalıcı kaydı bekler, kapanışta bellekteki kopya olmasa da aynı ürünü denetler", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  const { claimAttempt } = await import("@/lib/billing/pending-store");
  const item = { productId: "ek_kredi_200", kind: "consumable" as const, startedAt: Date.now(),
    returnTo: "/deneme-sinavlari/ilk/dugum/konu?private=gizli" };
  const first = await claimAttempt(student, item);
  expect(first.created).toBe(true);
  expect(JSON.stringify(journal.get(student))).not.toContain("gizli");
  expect(loadStoreIntent(student)).toBeNull();
  const view = await start("buy");
  expect(h.buy).not.toHaveBeenCalled();
  expect(h.recover).not.toHaveBeenCalled();
  expect(loadStoreIntent(student)?.productId).toBe(item.productId);
  h.recover.mockResolvedValueOnce(transactionId);
  h.status.mockResolvedValueOnce(Response.json({ state: "credits" }));
  await act(async () => { fireEvent.click(view.getByRole("button", { name: "Tekrar kontrol et" })); });
  expect(h.buy).not.toHaveBeenCalled();
  expect(h.recover).toHaveBeenCalledWith(student, item.productId, item.kind, item.startedAt);
  expect(h.credit).toHaveBeenCalledOnce();
  expect(loadStoreReturn(student)).toBe("/deneme-sinavlari/ilk/dugum/konu");
});

it("aynı ürün için eski kapatma yeni girişimi silmez, başka hesap ve iki saat sınırı kilidi aşmaz", async () => {
  const { claimAttempt, closeAttempt, pendingAttempt } = await import("@/lib/billing/pending-store");
  const item = { productId: "ek_kredi_200", kind: "consumable" as const, startedAt: Date.now(), returnTo: null };
  const first = await claimAttempt(student, item);
  expect(first.created).toBe(true);
  expect(await pendingAttempt("other")).toBeNull();
  vi.advanceTimersByTime(7_200_001);
  expect(await claimAttempt(student, item)).toEqual({ created: false, intent: first.intent });
  expect(await closeAttempt(student, first.intent.attemptId)).toBe(true);
  const second = await claimAttempt(student, { ...item, startedAt: Date.now() });
  expect(second.created).toBe(true);
  expect(second.intent.attemptId).not.toEqual(first.intent.attemptId);
  expect(await closeAttempt(student, first.intent.attemptId)).toBe(false);
  expect(await pendingAttempt(student)).toEqual(second.intent);
});

it("okunamayan mevcut girişimi ezmez veya ödeme başlatmaz", async () => {
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  journal.set(student, { incomplete: true });
  await start("topup");
  expect(h.buy).not.toHaveBeenCalled();
  expect(journal.get(student)).toEqual({ incomplete: true });
  expect(h.toast.error).toHaveBeenCalledWith(expect.stringContaining("Ödeme başlatılmadı"));
});
