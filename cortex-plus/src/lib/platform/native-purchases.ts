import { isNativeApp } from "@/lib/platform/native";
import { trialDaysFromIntro, trialDaysFromPhase } from "@/lib/billing/store-trial";

/**
 * Mağaza satın alması (4 Aralık 2026, RevenueCat). Yalnız uygulamada ve satın alma açıkken (`storeBillingFor`)
 * çağrılır; eklenti ihtiyaç anında yüklenir, web paketine girmez.
 *
 * RevenueCat öğrencinin Supabase kimliğiyle kurulur: mağazanın bildirimi (`/api/webhooks/revenuecat`) bu kimlikle
 * gelir ve plan ile kredi web'deki ödemeyle aynı cüzdana yazılır. Kredi ve plan **yalnız sunucuda** yazılır; buradaki
 * sonuç yalnız ekranın ne diyeceğini belirler.
 */

export type StorePurchaseKind = "subscription" | "consumable";
export type StorePurchaseOutcome = "purchased" | "cancelled" | "unavailable" | "failed";

let configuredFor: string | null = null;

async function plugin() {
  return import("@revenuecat/purchases-capacitor");
}

export async function ensureStorePurchases(apiKey: string, appUserId: string): Promise<boolean> {
  if (!isNativeApp() || !apiKey || !appUserId) return false;
  try {
    const { Purchases } = await plugin();
    const { isConfigured } = await Purchases.isConfigured();
    if (!isConfigured) await Purchases.configure({ apiKey, appUserID: appUserId });
    else if (configuredFor !== appUserId) await Purchases.logIn({ appUserID: appUserId });
    configuredFor = appUserId;
    return true;
  } catch {
    return false;
  }
}

/** Google Play abonelik kimliği temel plan ekiyle döner (`plus_monthly:aylik`); ikisi de aynı ürün. */
export function matchesStoreProduct(identifier: string, productId: string): boolean {
  return identifier === productId || identifier.startsWith(`${productId}:`);
}

export async function buyStoreProduct(productId: string, kind: StorePurchaseKind): Promise<StorePurchaseOutcome> {
  if (!configuredFor) return "unavailable";
  try {
    const { Purchases, PRODUCT_CATEGORY } = await plugin();
    const { products } = await Purchases.getProducts({
      productIdentifiers: [productId],
      type: kind === "subscription" ? PRODUCT_CATEGORY.SUBSCRIPTION : PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    });
    const product = products.find((item) => matchesStoreProduct(item.identifier, productId));
    if (!product) return "unavailable";
    await Purchases.purchaseStoreProduct({ product });
    return "purchased";
  } catch (error) {
    if (error && typeof error === "object" && (error as { userCancelled?: boolean | null }).userCancelled) return "cancelled";
    return "failed";
  }
}

/**
 * Mağaza bu hesaba ücretsiz deneme sunuyor mu (L-2, 11 Aralık 2026)? Sunuyorsa denemenin gün sayısı, bilinmiyorsa ya da
 * sunmuyorsa null: ekran o zaman "ücretsiz" kelimesini yazmaz. Google Play yalnız hesabın uygun olduğu teklifleri döndürür
 * (varsayılan teklifin ücretsiz evresi); App Store'da tanıtım fiyatı 0 olmalı ve hesap uygun olmalı (bilinmiyorsa uygun
 * sayılmaz).
 */
export async function storeTrialDays(productId: string): Promise<number | null> {
  if (!configuredFor) return null;
  try {
    const { Purchases, PRODUCT_CATEGORY, INTRO_ELIGIBILITY_STATUS } = await plugin();
    const { products } = await Purchases.getProducts({ productIdentifiers: [productId], type: PRODUCT_CATEGORY.SUBSCRIPTION });
    const product = products.find((item) => matchesStoreProduct(item.identifier, productId));
    if (!product) return null;
    const playDays = trialDaysFromPhase(product.defaultOption?.freePhase?.billingPeriod);
    if (playDays) return playDays;
    const introDays = trialDaysFromIntro(product.introPrice);
    if (!introDays) return null;
    const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: [product.identifier] });
    return eligibility[product.identifier]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE ? introDays : null;
  } catch {
    return null;
  }
}

/**
 * G4 (17 Aralık 2026, App Store 3.1.2): ürünlerin fiyatı mağazanın kendi metniyle (RevenueCat `priceString`, öğrencinin
 * mağaza ülkesi ve para birimiyle). Mağazaya ulaşılamazsa boş: ekran veritabanındaki fiyatı gösterir.
 */
export async function storePriceStrings(
  items: ReadonlyArray<{ productId: string; kind: StorePurchaseKind }>,
): Promise<Record<string, string>> {
  if (!configuredFor || !items.length) return {};
  try {
    const { Purchases, PRODUCT_CATEGORY } = await plugin();
    const out: Record<string, string> = {};
    for (const kind of ["subscription", "consumable"] as const) {
      const wanted = items.filter((item) => item.kind === kind).map((item) => item.productId);
      if (!wanted.length) continue;
      const { products } = await Purchases.getProducts({
        productIdentifiers: wanted,
        type: kind === "subscription" ? PRODUCT_CATEGORY.SUBSCRIPTION : PRODUCT_CATEGORY.NON_SUBSCRIPTION,
      });
      for (const productId of wanted) {
        const product = products.find((item) => matchesStoreProduct(item.identifier, productId));
        if (product?.priceString) out[productId] = product.priceString;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Mağazadaki satın alımları RevenueCat'e yeniden bildirir; sonucu sunucu okur (`restoreAccountPurchases`). */
export async function restoreStorePurchases(): Promise<boolean> {
  if (!configuredFor) return false;
  try {
    const { Purchases } = await plugin();
    await Purchases.restorePurchases();
    return true;
  } catch {
    return false;
  }
}

/** Çıkışta ve hesap silinince: sonraki satın alma başka bir hesaba yazılmasın. */
export async function logOutStorePurchases(): Promise<void> {
  configuredFor = null;
  if (!isNativeApp()) return;
  try {
    const { Purchases } = await plugin();
    const { isConfigured } = await Purchases.isConfigured();
    if (isConfigured) await Purchases.logOut();
  } catch {
    /* anonim kullanıcıda RevenueCat çıkışı reddeder; zararsız */
  }
}

export const STORE_PURCHASE_COPY = {
  processing: "Satın alma alındı; hesabına işleniyor…",
  subscriptionDone: "Planın açıldı. İyi çalışmalar!",
  creditsDone: "Ek Kredi hesabına eklendi.",
  pending: "Satın alma alındı. Mağaza onayı birkaç dakika sürebilir; planın kendiliğinden açılacak.",
  trialDone: "Plus denemen açıldı. İyi çalışmalar!",
  cancelled: "Satın alma iptal edildi; ücret alınmadı.",
  unavailable: "Bu ürün şu an mağazada görünmüyor. Biraz sonra yeniden dene.",
  failed:
    "Satın alma tamamlanamadı. Mağaza ücret aldıysa hakkın birkaç dakika içinde kendiliğinden açılır; açılmazsa «Satın Alımları Geri Yükle»ye dokun.",
} as const;
