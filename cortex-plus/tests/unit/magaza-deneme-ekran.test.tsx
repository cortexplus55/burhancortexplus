// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Mağaza denemesi, ekranlar (11 Aralık 2026, L-2): deneme teklifi ekranı (onaylı tasarım), abonelik ekranındaki Plus
  kartı ("ücretsiz" yalnız mağaza sunuyorsa) ve "Yetersiz Kredi" penceresindeki teklif düğmesi. Kurallar
  `magaza-deneme.test.ts`'te.
*/

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/ogretmen" }));

afterEach(() => {
  cleanup();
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

  it("takvim ve fiyat kartı mağazanın aynı yenileme fiyatını gösterir", () => {
    render(<TrialOfferScreen {...props()} storePrice="€12,99" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('[data-stop="end"]')?.textContent).toContain("€12,99 / ay");
    expect(dialog.querySelector(".cx-trial-card")?.textContent).toContain("€12,99 / ay");
    expect(dialog.textContent).not.toContain("₺599");
  });

  it("başlık, üç durak gerçek tarihleriyle, fiyat kartı, iki düğme ve üç bağlantı", () => {
    const p = props();
    render(<TrialOfferScreen {...p} />);
    const dialog = screen.getByRole("dialog", { name: /3 gün ücretsiz Plus\. Sürpriz yok\./ });
    expect(dialog.querySelector("h1 em")?.textContent).toBe("Sürpriz yok.");
    expect([...dialog.querySelectorAll(".cx-trial-when")].map((node) => node.textContent)).toEqual([
      "BAŞLANGIÇ · 11 ARA",
      "HATIRLATMA · 12 ARA – 13 ARA",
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

  it("mağaza denemeyi sunuyorsa Plus kartında '3 gün ücretsiz dene' ve hemen altında fiyat ve iptal kuralı; düğme aynı söz", () => {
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
      store.setTrialOfferInfo({ productId: "plus_monthly", priceKurus: 59900, days: 3, credits: 60, apiKey: "k", userId: "u" });
    });
    render(<InsufficientCreditsDialog shortfall={{ required: 5, available: 1, deficit: 4 }} onClose={onClose} />);
    fireEvent.click(screen.getByText("Kredi al"));
    fireEvent.click(screen.getByTestId("credit-trial-offer"));
    expect(onClose).toHaveBeenCalled();
    expect(store.getTrialOfferState()).toMatchObject({ open: true, source: "credits" });
    act(() => store.resetTrialOfferStore());
  });
});
