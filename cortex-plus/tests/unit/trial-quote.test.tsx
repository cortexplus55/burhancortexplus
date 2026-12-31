// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrialOfferHost } from "@/components/billing/trial-offer-host";
import { getTrialOfferState, openTrialOffer, setTrialOfferInfo } from "@/lib/billing/trial-offer-store";

const h = vi.hoisted(() => ({ quote: vi.fn(), purchase: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/ogretmen" }));
vi.mock("@/lib/platform/use-native-app", () => ({ useNativeApp: () => true }));
vi.mock("@/lib/platform/native-purchases", () => ({ ensureStorePurchases: async () => true, storeTrialQuote: h.quote }));
vi.mock("@/components/billing/use-store-checkout", () => ({ useStoreCheckout: () => ({ buy: h.purchase }) }));
vi.mock("@/lib/ui/use-auto-layer", () => ({ useAutoLayer: () => ({ granted: false, release: () => {} }) }));
vi.mock("@/lib/credits/wallet-store", () => ({ useCreditWallet: () => ({ summary: null }) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    userId: "student", apiKey: "local", auto: false,
    offer: { productId: "plus_monthly", priceKurus: 59900, days: 3, credits: 60 },
  })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setTrialOfferInfo(null);
});

it("135 • teklif mağaza fiyatını gösterir ve kullanıcı değişince eski ekranı kapatır", async () => {
  h.quote.mockResolvedValue({ days: 3, price: "€12,99" });
  const { unmount } = render(<TrialOfferHost />);
  await waitFor(() => expect(getTrialOfferState().info?.storePrice).toBe("€12,99"));
  expect(h.quote).toHaveBeenCalledWith("plus_monthly", "student");
  act(() => { openTrialOffer("credits"); });
  const dialog = await screen.findByRole("dialog", {}, { timeout: 5000 });
  expect(dialog.textContent?.match(/€12,99/g)).toHaveLength(2);
  expect(dialog.textContent).not.toContain("₺599");
  const previous = getTrialOfferState().info!;
  act(() => setTrialOfferInfo({ ...previous, userId: "another", storePrice: "€8,99" }));
  expect(getTrialOfferState()).toMatchObject({ open: false, source: null });
  expect(screen.queryByRole("dialog")).toBeNull();
  unmount();
  expect(getTrialOfferState().info).toBeNull();
  expect(h.purchase).not.toHaveBeenCalled();
});
it.each([null, { days: 7, price: "$5" }, { days: 3, price: " " }])(
  "135 • geçersiz süre veya doğrulanamayan ücretle deneme açılmaz · %#", async quote => {
    h.quote.mockResolvedValue(quote);
    render(<TrialOfferHost />);
    await waitFor(() => expect(h.quote).toHaveBeenCalled());
    expect(getTrialOfferState().info).toBeNull();
    expect(openTrialOffer("credits")).toBe(false);
    expect(h.purchase).not.toHaveBeenCalled();
  },
);
