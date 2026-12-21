import { beforeEach, expect, it, vi } from "vitest";
import {
  buyStoreProduct, ensureStorePurchases, logOutStorePurchases, restoreStorePurchases,
} from "@/lib/platform/native-purchases";

const store = vi.hoisted(() => ({
  isConfigured: vi.fn(async () => ({ isConfigured: false })),
  configure: vi.fn(), purchaseStoreProduct: vi.fn(), getProducts: vi.fn(), restorePurchases: vi.fn(),
}));
vi.mock("@revenuecat/purchases-capacitor", () => ({
  Purchases: store,
  PURCHASES_ERROR_CODE: {
    PURCHASE_CANCELLED_ERROR: "1", PAYMENT_PENDING_ERROR: "20", NETWORK_ERROR: "10", PURCHASE_NOT_ALLOWED_ERROR: "3",
    PRODUCT_ALREADY_PURCHASED_ERROR: "6", UNSUPPORTED_ERROR: "24",
  },
  PRODUCT_CATEGORY: { SUBSCRIPTION: "subscription", NON_SUBSCRIPTION: "consumable" },
}));
vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => true }));

beforeEach(async () => {
  vi.resetAllMocks();
  await logOutStorePurchases();
  await ensureStorePurchases("sample", "student");
  store.getProducts.mockResolvedValue({ products: [{ identifier: "plus_monthly:aylik" }] });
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
    return { products: [{ identifier: "plus_monthly" }] };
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
  store.getProducts.mockResolvedValue({ products: [{ identifier: "ek_kredi_200" }] });
  expect(await buyStoreProduct("ek_kredi_200", "consumable")).toEqual({ transactionId: null });
});
