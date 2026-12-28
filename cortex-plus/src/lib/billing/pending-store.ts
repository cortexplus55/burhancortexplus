import { storePurchaseKind, type StorePurchaseKind } from "./store-products";
import { RECENT_PAYMENT_WINDOW_MS } from "@/lib/payments/activation";
import { isNativeApp } from "@/lib/platform/native";

// Yalnız mağaza ekranını yeniden açmak için. Fiş, işlem numarası, satın alma
// anahtarı, öğrenci metni ve adresin sorgu bölümü saklanmaz. Hak sunucuda doğrulanır.
export type StoreIntent = {
  productId: string; kind: StorePurchaseKind; startedAt: number; returnTo: string | null;
};
function key(user: string) { return "cp.store.wait.v1." + user; }
function lesson(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.split(/[?#]/,1)[0];
  return /^\/(?:deneme-sinavlari|ogretmen|ders|araclar|konu|dersler|bilge|kutuphane)(?:\/[a-zA-Z0-9_-]{1,90}){0,8}$/.test(path) ? path : null;
}
export function saveStoreIntent(user: string, intent: StoreIntent | null) {
  if (!user || !isNativeApp()) return;
  try {
    if (!intent) { localStorage.removeItem(key(user)); return; }
    const { productId, kind, startedAt, returnTo } = intent;
    localStorage.setItem(key(user), JSON.stringify({ productId, kind, startedAt, returnTo: lesson(returnTo) }));
  } catch { /* Depolama kapalıysa açık oturumun bellek koruması sürer. */ }
}
export function loadStoreIntent(user: string): StoreIntent | null {
  if (!user || !isNativeApp()) return null;
  try {
    const raw = localStorage.getItem(key(user));
    if (!raw) return null;
    const value = JSON.parse(raw);
    const { productId, kind, startedAt, returnTo } = value;
    const age = Date.now() - startedAt;
    if (typeof productId === "string" && kind && storePurchaseKind(productId) === kind &&
        Number.isSafeInteger(startedAt) && age >= 0 && age < RECENT_PAYMENT_WINDOW_MS) {
      return { productId, kind, startedAt, returnTo: lesson(returnTo) };
    }
  } catch { /* Geçersiz kayıt kesinlikle bir işlem açmaz. */ }
  saveStoreIntent(user, null);
  return null;
}
