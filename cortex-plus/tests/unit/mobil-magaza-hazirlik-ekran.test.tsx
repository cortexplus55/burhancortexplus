// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/*
  Mobil mağaza hazırlığı, ekranlar (4 Aralık 2026): abonelik ekranında satın alma düğmeleri sunucunun kararıyla açılır
  ve RevenueCat'i öğrencinin kimliğiyle kurar; uygulamada Apple ve Google ile giriş anahtarla açılır (önce Apple);
  kırpma ekranı; misafir karşılaması yalnız uygulamada.
*/

const native = vi.hoisted(() => ({ value: true }));
const purchases = vi.hoisted(() => ({
  ensure: vi.fn(async () => true),
  buy: vi.fn(async () => "cancelled" as const),
  restore: vi.fn(async () => true),
}));
const config = vi.hoisted(() => ({ nativeOAuth: false }));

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
    expect(buy.hasAttribute("disabled")).toBe(false);
    fireEvent.click(buy);
    await waitFor(() => expect(purchases.buy).toHaveBeenCalledWith("plus_monthly", "subscription"));
    expect(purchases.ensure).toHaveBeenCalledWith("appl_test", "user-1");
    await waitFor(() => expect(screen.getByRole("button", { name: /600 Ek Kredi/ }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: /600 Ek Kredi/ }));
    await waitFor(() => expect(purchases.buy).toHaveBeenCalledWith("ek_kredi_600", "consumable"));
  });

  it("kurucu hesabında satın alma kapalı", () => {
    render(
      <NativeSubscriptionScreen platform="ios" offers={offers} currentPlan={null} founder billing={{ live: true, apiKey: "k" }} userId="u" />,
    );
    expect(screen.getByRole("button", { name: /Plus · ₺599/ }).hasAttribute("disabled")).toBe(true);
  });
});

describe("uygulamada Apple ve Google ile giriş", async () => {
  const { NativeSocialSignIn, NATIVE_SIGN_IN_COPY } = await import("@/components/auth/native-social-sign-in");

  it("anahtar kapalıyken bugünkü not (e-posta ile giriş)", async () => {
    render(<NativeSocialSignIn next="/ogretmen" />);
    await waitFor(() => expect(screen.getByRole("note").textContent).toMatch(/e-posta ve şifrenle/));
  });

  it("açıkken Apple önce, Google sonra; ikisi de 44 px dokunma alanı sınıfıyla", async () => {
    config.nativeOAuth = true;
    render(<NativeSocialSignIn next="/ogretmen" />);
    const buttons = await screen.findAllByRole("button");
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([NATIVE_SIGN_IN_COPY.apple, NATIVE_SIGN_IN_COPY.google]);
    for (const button of buttons) expect(button.className).toContain("min-h-11");
  });

  it("kayıtta onaylar eksikse başlamaz", async () => {
    config.nativeOAuth = true;
    const prepare = vi.fn(() => false);
    render(<NativeSocialSignIn next="/kayit/tamamla" prepare={prepare} />);
    fireEvent.click(await screen.findByRole("button", { name: NATIVE_SIGN_IN_COPY.apple }));
    expect(prepare).toHaveBeenCalled();
  });
});

describe("kırpma ekranı ve misafir karşılaması", async () => {
  const { PhotoCropper, CROP_COPY } = await import("@/components/learning/photo-cropper");
  const { NativeGuestIntro, GUEST_INTRO_COPY, GUEST_INTRO_SLIDES, GUEST_INTRO_KEY } = await import("@/components/native/native-guest-intro");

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

  it("misafir karşılaması: üç ekran, sonda kayıt, giriş ve örnek ders; bir kez", () => {
    render(<NativeGuestIntro />);
    expect(screen.getByRole("heading", { name: GUEST_INTRO_SLIDES[0].title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: GUEST_INTRO_COPY.next }));
    fireEvent.click(screen.getByRole("button", { name: GUEST_INTRO_COPY.next }));
    expect(screen.getByRole("heading", { name: GUEST_INTRO_SLIDES[2].title })).toBeTruthy();
    expect(screen.getByRole("button", { name: GUEST_INTRO_COPY.start })).toBeTruthy();
    expect(screen.getByRole("button", { name: GUEST_INTRO_COPY.login })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: GUEST_INTRO_COPY.sample }));
    expect(window.localStorage.getItem(GUEST_INTRO_KEY)).toBe("1");
    cleanup();
    render(<NativeGuestIntro />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("web'de karşılama hiç çizilmez", () => {
    native.value = false;
    render(<NativeGuestIntro />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
