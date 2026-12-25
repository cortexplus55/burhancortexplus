// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/*
  Mağaza denemesi, ekranlar (11 Aralık 2026, L-2): deneme teklifi ekranı (onaylı tasarım), abonelik ekranındaki Pro
  kartı ("ücretsiz" yalnız mağaza sunuyorsa) ve "Yetersiz Kredi" penceresindeki teklif düğmesi. Kurallar
  `magaza-deneme.test.ts`'te.
*/

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/ogretmen" }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("deneme teklifi ekranı", async () => {
  const { TrialOfferScreen } = await import("@/components/billing/trial-offer-screen");
  const props = () => ({
    priceKurus: 59900,
    start: new Date("2026-12-11T09:00:00+03:00"),
    balance: 25,
    onStart: vi.fn(),
    onContinue: vi.fn(),
    onRestore: vi.fn(),
    onClose: vi.fn(),
  });

  it("başlık, üç durak gerçek tarihleriyle, fiyat kartı, iki düğme ve üç bağlantı", () => {
    const p = props();
    render(<TrialOfferScreen {...p} />);
    const dialog = screen.getByRole("dialog", { name: /3 gün ücretsiz Pro\. Sürpriz yok\./ });
    expect(dialog.textContent).toContain("Pro açılır");
    expect(dialog.textContent).not.toMatch(/Plus|Sigma|Sınav Haftası/);
    expect(dialog.querySelector("h1 em")?.textContent).toBe("Sürpriz yok.");
    expect([...dialog.querySelectorAll(".cx-trial-when")].map((node) => node.textContent)).toEqual([
      "BUGÜN · 11 ARA",
      "2. GÜN · 13 ARA",
      "3. GÜN · 14 ARA",
    ]);
    expect(screen.getByText("60 Paket Kredisi hesabına gelir; her özellik kredinle açık.")).toBeTruthy();
    expect(screen.getByText("3 gün ücretsiz, sonra ₺599 / ay")).toBeTruthy();
    expect(screen.getByRole("button", { name: "3 gün ücretsiz dene" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "25 Kredi ile devam et" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Satın alımları geri yükle" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kullanım Şartları" }).getAttribute("href")).toBe("/kullanim-kosullari");
    expect(screen.getByRole("link", { name: "Gizlilik" }).getAttribute("href")).toBe("/gizlilik");
    // Önceden seçili kutu ya da geri sayım yok.
    expect(dialog.querySelector('input[type="checkbox"]')).toBeNull();
    expect(dialog.textContent).not.toMatch(/\d+:\d{2}|son \d+ saat|kaçırma/i);
  });

  it("deneme kartında ve bitiş satırında aynı mağaza fiyatı gösterilir, iptal süresi çelişmez", () => {
    render(<TrialOfferScreen {...props()} storePrice="€14,99" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('[data-stop="end"]')?.textContent).toContain("€14,99 / ay");
    expect(dialog.querySelector(".cx-trial-card-title")?.textContent).toContain("€14,99 / ay");
    expect(dialog.textContent).toContain("en az 24 saat önce");
    expect(dialog.textContent).not.toMatch(/₺599|o güne kadar iptal/);
  });

  it("odak kapat düğmesinde açılır; Esc ve kapat kapatır; düğmeler çağıranın işini yapar", () => {
    const p = props();
    render(<TrialOfferScreen {...p} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Kapat" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(p.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "3 gün ücretsiz dene" }));
    expect(p.onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "25 Kredi ile devam et" }));
    expect(p.onContinue).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Satın alımları geri yükle" }));
    expect(p.onRestore).toHaveBeenCalledTimes(1);
  });

  it("bakiye bilinmiyorsa sayı uydurulmaz; mağaza açılırken düğme kapalı", () => {
    render(<TrialOfferScreen {...props()} balance={null} busy />);
    expect(screen.getByRole("button", { name: "Şimdi değil" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mağaza açılıyor…" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("abonelik ekranı: 'ücretsiz' yalnız sunulan denemede", async () => {
  const { NativeSubscriptionScreen } = await import("@/components/billing/native-subscription-screen");
  const { storeOffersFromPlans } = await import("@/lib/billing/store-products");
  const offers = storeOffersFromPlans([
    { slug: "plus-haftalik", price_try: 34900, active: true },
    { slug: "plus-aylik", price_try: 59900, active: true },
    { slug: "sigma-aylik", price_try: 199900, active: true },
  ]);
  const live = { live: true, apiKey: "test" };
  const user = "00000000-0000-4000-8000-000000000001";

  it.each([0, 3])("önizleme (%i gün) yanıt verir, mağazaya bağlanmaz ve işlem başlatmaz", async (days) => {
    const purchases = await import("@/lib/platform/native-purchases");
    const { toast } = await import("sonner");
    const ensure = vi.spyOn(purchases, "ensureStorePurchases").mockResolvedValue(true);
    const buy = vi.spyOn(purchases, "buyStoreProduct").mockResolvedValue("cancelled");
    const restore = vi.spyOn(purchases, "restoreStorePurchases").mockResolvedValue("empty");
    const feedback = vi.spyOn(toast, "error").mockReturnValue("preview");
    render(<NativeSubscriptionScreen platform="android" offers={offers} currentPlan={null} billing={live} userId={user} trialDaysPreview={days} />);
    fireEvent.click(screen.getByRole("button", { name: days ? "3 gün ücretsiz dene" : /Pro .*ile başla/ }));
    fireEvent.click(screen.getByRole("button", { name: "Satın Alımları Geri Yükle" }));
    expect(feedback).toHaveBeenCalledTimes(2);
    expect(feedback).toHaveBeenCalledWith(purchases.STORE_PURCHASE_COPY.unavailable);
    expect(ensure).not.toHaveBeenCalled();
    expect(buy).not.toHaveBeenCalled();
    expect(restore).not.toHaveBeenCalled();
  });

  it("mağaza denemeyi sunuyorsa Pro kartında '3 gün ücretsiz dene' ve hemen altında fiyat ve iptal kuralı; düğme aynı söz", () => {
    render(<NativeSubscriptionScreen platform="ios" offers={offers} currentPlan={null} billing={live} userId={user} trialDaysPreview={3} />);
    expect(screen.getByTestId("store-trial").textContent).toBe("3 gün ücretsiz dene");
    expect(screen.getByText("Sonra ₺599 / ay. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "3 gün ücretsiz dene" })).toHaveLength(1);
  });

  it("sunulmuyorsa, satın alma kapalıysa ya da hesap zaten Plus'taysa 'ücretsiz' kelimesi yok", () => {
    for (const element of [
      <NativeSubscriptionScreen key="a" platform="ios" offers={offers} currentPlan={null} billing={live} userId={user} trialDaysPreview={0} />,
      <NativeSubscriptionScreen key="b" platform="ios" offers={offers} currentPlan={null} trialDaysPreview={3} />,
      <NativeSubscriptionScreen key="c" platform="ios" offers={offers} currentPlan="Plus" billing={live} userId={user} trialDaysPreview={3} />,
      <NativeSubscriptionScreen key="d" platform="android" offers={offers} currentPlan={null} billing={live} userId={user} trialDaysPreview={7} />,
    ]) {
      const { container, unmount } = render(element);
      // Hesabın plan adı ("Şu anki planın: Ücretsiz") deneme sözü değil; onun dışında kelime hiç geçmez.
      container.querySelector('[data-testid="store-current-plan"]')?.remove();
      expect(container.textContent).not.toMatch(/ücretsiz/i);
      unmount();
    }
  });
});

describe("Yetersiz Kredi penceresinden teklif", async () => {
  const { InsufficientCreditsDialog } = await import("@/components/credits/insufficient-credits-dialog");
  const store = await import("@/lib/billing/trial-offer-store");

  it("teklif yoksa düğme yok; varsa düğme pencereyi kapatıp teklifi açar", () => {
    store.resetTrialOfferStore();
    const onClose = vi.fn();
    const first = render(<InsufficientCreditsDialog shortfall={{ required: 5, available: 1, deficit: 4 }} onClose={onClose} />);
    expect(screen.queryByTestId("credit-trial-offer")).toBeNull();
    first.unmount();

    act(() => {
      store.setTrialOfferInfo({ productId: "plus_monthly", priceKurus: 59900, storePrice: "₺649,99", days: 3, credits: 60, apiKey: "k", userId: "u" });
    });
    render(<InsufficientCreditsDialog shortfall={{ required: 5, available: 1, deficit: 4 }} onClose={onClose} />);
    fireEvent.click(screen.getByTestId("credit-trial-offer"));
    expect(onClose).toHaveBeenCalled();
    expect(store.getTrialOfferState()).toMatchObject({ open: true, source: "credits" });
    act(() => store.resetTrialOfferStore());
  });
});

it("deneme penceresi mağazanın yerel teklifini kullanır ve kapanan oturumun bilgisini saklamaz", async () => {
  const native = await import("@/lib/platform/use-native-app");
  const purchases = await import("@/lib/platform/native-purchases");
  const offers = await import("@/lib/billing/trial-offer-store");
  const { TrialOfferHost } = await import("@/components/billing/trial-offer-host");
  vi.spyOn(native, "useNativeApp").mockReturnValue(true);
  vi.spyOn(purchases, "ensureStorePurchases").mockResolvedValue(true);
  vi.spyOn(purchases, "storeTrialQuote").mockResolvedValue({ days: 3, priceString: "€14,99" });
  const buy = vi.spyOn(purchases, "buyStoreProduct").mockResolvedValue("cancelled");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    offer: { productId: "plus_monthly", priceKurus: 59900, days: 3, credits: 60 },
    apiKey: "test", userId: "student", auto: false,
  })));
  const host = render(<TrialOfferHost />);
  await waitFor(() => expect(offers.getTrialOfferState().info?.storePrice).toBe("€14,99"));
  act(() => { offers.openTrialOffer("credits"); });
  expect(await screen.findByText("3 gün ücretsiz, sonra €14,99 / ay")).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "3 gün ücretsiz dene" })); });
  expect(buy).toHaveBeenCalledWith("plus_monthly", "subscription", { priceString: "€14,99", trial: true });
  host.unmount();
  expect(offers.getTrialOfferState()).toMatchObject({ info: null, open: false });
});
