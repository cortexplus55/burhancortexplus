// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/*
  Mobil mağaza hazırlığı, ekranlar (4 Aralık 2026): abonelik ekranında satın alma düğmeleri sunucunun kararıyla açılır
  ve RevenueCat'i öğrencinin kimliğiyle kurar; uygulamada Apple ve Google ile giriş anahtarla açılır (önce Apple);
  kırpma ekranı. Misafir karşılamasının yerini 6 Aralık 2026'da ilk açılış akışı aldı (`mobil-ilk-acilis-v2.test.tsx`).
*/

const native = vi.hoisted(() => ({ value: true }));
const purchases = vi.hoisted(() => ({
  ensure: vi.fn(async () => true),
  buy: vi.fn(async () => "cancelled" as const),
  restore: vi.fn(async () => true),
}));
const config = vi.hoisted(() => ({ nativeOAuth: false }));

// jsdom'da IndexedDB yok. Gerçek sipariş kodunu çalıştır, yalnız veritabanı
// olaylarını canlandır. Disk ve süreç kesintisi tests/local/store-restart.mjs'de.
function installJournal() {
  const rows = new Map<string, unknown>();
  const writes: { commit: () => void; abort: () => void }[] = [];
  const db = {
    close: () => undefined,
    transaction: (_name: string, mode: string, options: IDBTransactionOptions) => {
      expect(mode).toBe("readwrite");
      expect(options.durability).toBe("strict");
      const events: { oncomplete?: () => void; onabort?: () => void } = {};
      let dirty = false;
      return Object.assign(events, {
        durability: options.durability,
        objectStore: () => ({
          get: (user: string) => {
            const read: { result: unknown; onsuccess?: () => void } = { result: rows.get(user) };
            queueMicrotask(() => {
              read.onsuccess?.();
              if (!dirty) events.oncomplete?.();
            });
            return read;
          },
          put: (value: unknown, user: string) => {
            dirty = true;
            writes.push({
              commit: () => { rows.set(user, value); events.oncomplete?.(); },
              abort: () => events.onabort?.(),
            });
          },
        }),
      });
    },
  };
  vi.stubGlobal("indexedDB", {
    open: () => {
      const req: { result: typeof db; onsuccess?: () => void } = { result: db };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  });
  return { rows, writes };
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: vi.fn() }),
  usePathname: () => "/kayit",
}));
vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.value, triggerHaptic: async () => undefined };
});
vi.mock("@/lib/platform/native-purchases", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native-purchases")>();
  return {
    ...actual,
    ensureStorePurchases: purchases.ensure,
    buyStoreProduct: purchases.buy,
    restoreStorePurchases: purchases.restore,
  };
});
vi.mock("@/lib/platform/mobile-config-client", () => ({
  loadMobileConfig: async () => ({ nativeOAuth: config.nativeOAuth }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  native.value = true;
  config.nativeOAuth = false;
  try {
    window.localStorage.clear();
  } catch {
    /* jsdom */
  }
});

describe("abonelik ekranı: mağaza satın alması", async () => {
  const { NativeSubscriptionScreen } = await import("@/components/billing/native-subscription-screen");
  const { storeOffersFromPlans, storeConsumableOffers } = await import("@/lib/billing/store-products");
  const offers = storeOffersFromPlans([
    { slug: "plus-haftalik", price_try: 34900, active: true },
    { slug: "plus-aylik", price_try: 59900, active: true },
    { slug: "sigma-aylik", price_try: 199900, active: true },
  ]);
  const consumables = storeConsumableOffers([
    { slug: "ek-kredi-200", price_try: 19900, active: true },
    { slug: "ek-kredi-600", price_try: 59900, active: true },
  ]);

  it("kapalıyken düğmeler kapalı ve nedeni yazılı; planların Paket Kredisi görünür", () => {
    render(<NativeSubscriptionScreen platform="android" offers={offers} consumables={consumables} currentPlan={null} />);
    expect(screen.getByRole("button", { name: /Plus · ₺599/ }).hasAttribute("disabled")).toBe(true);
    const text = document.body.textContent ?? "";
    expect(text).toContain("350 Paket Kredisi");
    expect(text).toContain("600 Paket Kredisi");
    expect(text).toContain("2.200 Paket Kredisi");
    expect(text).toMatch(/mağaza bağlantısı tamamlanınca açılır/);
  });

  it("açıkken RevenueCat öğrencinin kimliğiyle kurulur, abonelik ve Ek Kredi kendi ürün kimliğiyle alınır", async () => {
    const { rows, writes } = installJournal();
    render(
      <NativeSubscriptionScreen
        platform="ios"
        offers={offers}
        consumables={consumables}
        currentPlan={null}
        billing={{ live: true, apiKey: "appl_test" }}
        userId="user-1"
      />,
    );
    const buy = screen.getByRole("button", { name: /Plus · ₺599/ });
    expect(buy.hasAttribute("disabled")).toBe(true);
    await waitFor(() => expect(buy.hasAttribute("disabled")).toBe(false));
    fireEvent.click(buy);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(purchases.buy).not.toHaveBeenCalled();
    writes[0].abort();
    await waitFor(() => expect(buy.hasAttribute("disabled")).toBe(false));
    expect(purchases.buy).not.toHaveBeenCalled();
    expect(rows.size).toBe(0);
    fireEvent.click(buy);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(purchases.buy).not.toHaveBeenCalled();
    writes[1].commit();
    await waitFor(() => expect(purchases.buy).toHaveBeenCalledWith("plus_monthly", "subscription"));
    expect(purchases.ensure).toHaveBeenCalledWith("appl_test", "user-1");
    expect(rows.get("user-1")).toMatchObject({ productId: "plus_monthly", attemptId: expect.any(String) });
    await waitFor(() => expect(writes).toHaveLength(3));
    writes[2].commit(); // Mağazada kesin iptalin kaydı.
    await waitFor(() => expect(screen.getByRole("button", { name: /600 Ek Kredi/ }).hasAttribute("disabled")).toBe(false));
    expect(rows.get("user-1")).toMatchObject({ closed: true });
    fireEvent.click(screen.getByRole("button", { name: /600 Ek Kredi/ }));
    await waitFor(() => expect(writes).toHaveLength(4));
    expect(purchases.buy).toHaveBeenCalledTimes(1);
    writes[3].commit();
    await waitFor(() => expect(purchases.buy).toHaveBeenCalledWith("ek_kredi_600", "consumable"));
    expect(rows.get("user-1")).toMatchObject({ productId: "ek_kredi_600" });
    await waitFor(() => expect(writes).toHaveLength(5));
    writes[4].commit();
    await waitFor(() => expect(buy.hasAttribute("disabled")).toBe(false));
    expect(purchases.buy).toHaveBeenCalledTimes(2);
  });

  it("kurucu hesabında satın alma kapalı", () => {
    render(
      <NativeSubscriptionScreen platform="ios" offers={offers} currentPlan={null} founder billing={{ live: true, apiKey: "k" }} userId="u" />,
    );
    expect(screen.getByRole("button", { name: /Plus · ₺599/ }).hasAttribute("disabled")).toBe(true);
  });
});

describe("uygulamada Apple ve Google ile giriş (10 Aralık 2026: tek bileşen)", async () => {
  const { SocialSignInButtons } = await import("@/components/auth/social-sign-in-buttons");
  const { SOCIAL_SIGN_IN_COPY, signInProviders } = await import("@/lib/auth/sign-in-providers");

  it("anahtar kapalıyken uygulamada hiçbir sağlayıcı düğmesi yok (sayfa bugünkü notu gösterir)", () => {
    expect(signInProviders({ platform: "ios", enabled: { google: true, apple: true }, nativeOAuth: false })).toEqual([]);
  });

  it("iPhone'da Apple önce, Google sonra; ikisi de 48 px", async () => {
    render(<SocialSignInButtons providers={["apple", "google"]} next="/ogretmen" />);
    const buttons = await screen.findAllByRole("button");
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([SOCIAL_SIGN_IN_COPY.apple, SOCIAL_SIGN_IN_COPY.google]);
    for (const button of buttons) expect(button.className).toContain("min-h-12");
  });

  it("kayıtta onaylar eksikse başlamaz", async () => {
    const prepare = vi.fn(() => false);
    render(<SocialSignInButtons providers={["apple", "google"]} next="/kayit/tamamla" prepare={prepare} />);
    fireEvent.click(await screen.findByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }));
    expect(prepare).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }).hasAttribute("disabled")).toBe(false);
  });
});

describe("kırpma ekranı", async () => {
  const { PhotoCropper, CROP_COPY } = await import("@/components/learning/photo-cropper");

  it("kırpma: pencere, çerçeve ve üç eylem; 'Tamamını kullan' dosyayı olduğu gibi verir", () => {
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:x", revokeObjectURL: () => undefined });
    const file = new File(["x"], "soru.jpg", { type: "image/jpeg" });
    const onDone = vi.fn();
    render(<PhotoCropper file={file} onDone={onDone} onCancel={() => undefined} />);
    expect(screen.getByRole("dialog", { name: CROP_COPY.title })).toBeTruthy();
    expect(screen.getByTestId("crop-frame")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: CROP_COPY.whole }));
    expect(onDone).toHaveBeenCalledWith(file);
  });
});
