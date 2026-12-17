import { revalidatePath } from "next/cache";

/**
 * Durağan (ISR) sayfaların anında tazelenmesi (V1, 17 Aralık 2026). Bu sayfalar artık 3600 sn önbellekte durur
 * (önce 60/300 sn); veri yönetimden değişince beklemeden yeniden çizilsinler diye değişikliği yazan eylem bunları
 * çağırır. Kullanıcıya özel sayfa listede yok.
 */

/** Plan fiyatı ya da kredisi okuyan durağan sayfalar (ana sayfa, sınav açılış sayfaları, llms metinleri). */
export const PRICE_STATIC_PATHS = [
  "/",
  "/yks-hazirlik",
  "/lgs-hazirlik",
  "/kpss-hazirlik",
  "/tus-hazirlik",
  "/llms.txt",
  "/llms-full.txt",
] as const;

/** `ui.v2.giris` bayrağını derlemede okuyan durağan düzenler. */
export const AUTH_STATIC_LAYOUTS = ["/giris", "/kayit", "/sifremi-unuttum"] as const;

function revalidateAll(paths: readonly string[], type?: "layout") {
  for (const path of paths) {
    try {
      if (type) revalidatePath(path, type);
      else revalidatePath(path);
    } catch {
      // İstek bağlamı dışında (test, betik) çağrılırsa sessiz geç: önbellek süresi yine dolar.
    }
  }
}

export function revalidatePriceStaticPages() {
  revalidateAll(PRICE_STATIC_PATHS);
}

export function revalidateAuthStaticPages() {
  revalidateAll(AUTH_STATIC_LAYOUTS, "layout");
}
