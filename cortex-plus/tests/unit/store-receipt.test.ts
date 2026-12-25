import { beforeEach, expect, it, vi } from "vitest";
import {
  buyStoreProduct, ensureStorePurchases, logOutStorePurchases, restoreStorePurchases, storePriceStrings, storeTrialQuote,
} from "@/lib/platform/native-purchases";

const store = vi.hoisted(() => ({
  isConfigured: vi.fn(async () => ({ isConfigured: false })),
  configure: vi.fn(), checkTrialOrIntroductoryPriceEligibility: vi.fn(), purchaseStoreProduct: vi.fn(), getProducts: vi.fn(), restorePurchases: vi.fn(),
}));
vi.mock("@revenuecat/purchases-capacitor", () => ({
  Purchases: store,
  INTRO_ELIGIBILITY_STATUS: { INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2 },
  PURCHASES_ERROR_CODE: {
    PURCHASE_CANCELLED_ERROR: "1", PAYMENT_PENDING_ERROR: "20", NETWORK_ERROR: "10", PURCHASE_NOT_ALLOWED_ERROR: "3",
    PRODUCT_ALREADY_PURCHASED_ERROR: "6", UNSUPPORTED_ERROR: "24",
  },
  PRODUCT_CATEGORY: { SUBSCRIPTION: "subscription", NON_SUBSCRIPTION: "consumable" },
}));
vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => true }));

const monthly = {
  identifier: "plus_monthly:aylik", priceString: "₺599", productCategory: "SUBSCRIPTION",
  productType: "AUTO_RENEWABLE_SUBSCRIPTION", subscriptionPeriod: "P1M",
};
const pass = {
  identifier: "sinav_haftasi", priceString: "₺349", productCategory: "NON_SUBSCRIPTION",
  productType: "CONSUMABLE", subscriptionPeriod: null,
};

beforeEach(async () => {
  vi.resetAllMocks();
  await logOutStorePurchases();
  await ensureStorePurchases("sample", "student");
  store.getProducts.mockResolvedValue({ products: [monthly] });
});

it.each(["GPA.3312-4455-6677-88990", "2000000123456789"])("yalnızca ilgili ürünün ham işlem kimliğini geçirir · %s", async id => {
  store.purchaseStoreProduct.mockResolvedValue({
    transaction: { transactionIdentifier: id, productIdentifier: "plus_monthly:aylik",
      purchaseToken: "not-sent", originalJson: "not-sent", signature: "not-sent" },
    customerInfo: { originalAppUserId: "not-sent" },
  });
  expect(await buyStoreProduct("plus_monthly", "subscription")).toEqual({ transactionId: id });
});

it.each([
  { transactionIdentifier: "A1", productIdentifier: "sigma_monthly" },
  { transactionIdentifier: "", productIdentifier: "plus_monthly" },
  { purchaseToken: "other", productIdentifier: "plus_monthly" },
  null,
])("bozuk veya başka ürünün makbuzu teslimi açamaz · %#", async transaction => {
  store.purchaseStoreProduct.mockResolvedValue({ transaction });
  expect(await buyStoreProduct("plus_monthly", "subscription")).toEqual({ transactionId: null });
});

it("ürünü okurken çıkış yapılırsa ödeme ekranı açılmaz", async () => {
  store.getProducts.mockImplementationOnce(async () => {
    await logOutStorePurchases();
    return { products: [monthly] };
  });
  expect(await buyStoreProduct("plus_monthly", "subscription")).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("mağaza iptalini, onay bekleyen işlemi ve kesin reddi ayırır", async () => {
  store.purchaseStoreProduct.mockRejectedValueOnce({ code: "1" }).mockRejectedValueOnce({ userCancelled: true })
    .mockRejectedValueOnce({ code: "20" }).mockRejectedValueOnce({ code: "3" });
  for (const outcome of ["cancelled", "cancelled", { transactionId: null }, "failed"]) {
    expect(await buyStoreProduct("plus_monthly", "subscription")).toEqual(outcome);
  }
});

it("mağazaya ulaşamamak, boş hesap ve bulunan abonelik ayrılır", async () => {
  store.restorePurchases.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({})
    .mockResolvedValueOnce({ customerInfo: { activeSubscriptions: [] } })
    .mockResolvedValueOnce({ customerInfo: { activeSubscriptions: ["plus_monthly"] } });
  for (const result of [false, false, "empty", true]) expect(await restoreStorePurchases()).toBe(result);
});

it.each([{ code: "10" }, new Error("offline")])("satın alma çağrısı sırasında kopan bağlantı kesin ret değildir · %#", async error => {
  store.purchaseStoreProduct.mockRejectedValueOnce(error);
  expect(await buyStoreProduct("plus_monthly", "subscription")).toEqual({ transactionId: null });
});

it("mağaza açılmadan ürün sorgusu başarısızsa yeni deneme engellenmez", async () => {
  store.getProducts.mockRejectedValueOnce(new Error("offline"));
  expect(await buyStoreProduct("plus_monthly", "subscription")).toBe("failed");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("desteklenmeyen işlem ve mevcut abonelik, numarasız Ek Kredi siparişinden ayrılır", async () => {
  store.purchaseStoreProduct.mockRejectedValueOnce({ code: "24" }).mockRejectedValue({ code: "6" });
  expect(await buyStoreProduct("plus_monthly", "subscription")).toBe("unavailable");
  expect(await buyStoreProduct("plus_monthly", "subscription")).toBe("owned");
  store.getProducts.mockResolvedValue({ products: [{ ...pass, identifier: "ek_kredi_200" }] });
  expect(await buyStoreProduct("ek_kredi_200", "consumable")).toEqual({ transactionId: null });
});

it.each(["CONSUMABLE", "NON_RENEWABLE_SUBSCRIPTION"])("Go yalnızca doğrulanmış tek seferlik ürünle açılır · %s", async productType => {
  const product = { ...pass, productType };
  store.getProducts.mockResolvedValue({ products: [product] });
  store.purchaseStoreProduct.mockResolvedValue({
    transaction: { transactionIdentifier: "order1", productIdentifier: pass.identifier },
  });
  expect(await storePriceStrings([{ productId: pass.identifier, kind: "pass" }])).toEqual({ sinav_haftasi: "₺349" });
  expect(await buyStoreProduct(pass.identifier, "pass")).toEqual({ transactionId: "order1" });
  expect(store.getProducts).toHaveBeenLastCalledWith({ type: "consumable", productIdentifiers: [pass.identifier] });
  expect(store.purchaseStoreProduct).toHaveBeenCalledOnce();
  expect(store.purchaseStoreProduct).toHaveBeenCalledWith({ product });
});

it.each([
  { productCategory: "SUBSCRIPTION" }, { productCategory: null }, { productType: "UNKNOWN" },
  { productType: "AUTO_RENEWABLE_SUBSCRIPTION" }, { productType: "NON_CONSUMABLE" }, { subscriptionPeriod: "P1W" },
  { identifier: "sinav_haftasi:haftalik" }, { defaultOption: {} }, { priceString: "" },
])("mağaza türü veya fiyatı doğrulanamayan Go ücret alınmadan durur · %j", async change => {
  store.getProducts.mockResolvedValue({ products: [{ ...pass, ...change }] });
  expect(await storePriceStrings([{ productId: pass.identifier, kind: "pass" }])).toEqual({});
  expect(await buyStoreProduct(pass.identifier, "pass")).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("yanlış türde çağrı ve değişen mağaza ürünü ödeme başlatamaz", async () => {
  expect(await buyStoreProduct(pass.identifier, "subscription")).toBe("unavailable");
  expect(await buyStoreProduct(pass.identifier, "consumable")).toBe("unavailable");
  expect(await buyStoreProduct("plus_monthly", "pass")).toBe("unavailable");
  expect(store.getProducts).not.toHaveBeenCalled();
  store.getProducts.mockResolvedValueOnce({ products: [pass] })
    .mockResolvedValueOnce({ products: [{ ...monthly, identifier: pass.identifier }] })
    .mockResolvedValueOnce({ products: [{ ...monthly, subscriptionPeriod: "P1Y" }] });
  expect(await storePriceStrings([{ productId: pass.identifier, kind: "pass" }])).toEqual({ sinav_haftasi: "₺349" });
  expect(await buyStoreProduct(pass.identifier, "pass")).toBe("unavailable");
  expect(await buyStoreProduct("plus_monthly", "subscription")).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("geri yükleme yalnız en son Go işlemini denetler, Ek Kredi veya eski fiş yeni hak sayılmaz", async () => {
  const go = { productIdentifier: pass.identifier, transactionIdentifier: "latest", purchaseDate: new Date().toISOString(), purchaseToken: "private" };
  const old = { ...go, transactionIdentifier: "old", purchaseDate: new Date(Date.now() - 8 * 86_400_000).toISOString() };
  const credits = { ...go, productIdentifier: "ek_kredi_200" };
  store.restorePurchases.mockResolvedValueOnce({ customerInfo: { activeSubscriptions: [], nonSubscriptionTransactions: [go, old, credits] } })
    .mockResolvedValueOnce({ customerInfo: { activeSubscriptions: [], nonSubscriptionTransactions: [old, credits] } });
  expect(await restoreStorePurchases()).toEqual({ passTransaction: "latest" });
  expect(await restoreStorePurchases()).toBe("empty");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("ekranda gösterilen fiyat değiştiyse mağaza ödeme penceresi açılmaz", async () => {
  expect(await buyStoreProduct("plus_monthly", "subscription", { priceString: "₺549" })).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("Play deneme süresi ve yerel fiyat aynı üründen gelir, teklif kalktıysa işlem başlamaz", async () => {
  const freePhase = { billingPeriod: { unit: "DAY", value: 3 } };
  store.getProducts.mockResolvedValueOnce({ products: [{ ...monthly, defaultOption: { freePhase } }] });
  expect(await storeTrialQuote("plus_monthly", "student")).toEqual({ days: 3, priceString: "₺599" });
  expect(await buyStoreProduct("plus_monthly", "subscription", { priceString: "₺599", trial: true })).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("Apple hesabı veya deneme uygunluğu değiştiğinde eski teklif satın alınamaz", async () => {
  const introPrice = { price: 0, periodUnit: "DAY", periodNumberOfUnits: 3, cycles: 1 };
  store.getProducts.mockResolvedValue({ products: [{ ...monthly, identifier: "plus_monthly", priceString: "€14,99", introPrice }] });
  store.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({ plus_monthly: { status: 2 } })
    .mockResolvedValueOnce({ plus_monthly: { status: 1 } });
  expect(await storeTrialQuote("plus_monthly", "other")).toBeNull();
  expect(await storeTrialQuote("plus_monthly", "student")).toEqual({ days: 3, priceString: "€14,99" });
  expect(await buyStoreProduct("plus_monthly", "subscription", { priceString: "€14,99", trial: true })).toBe("unavailable");
  expect(store.purchaseStoreProduct).not.toHaveBeenCalled();
});
