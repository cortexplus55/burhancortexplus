import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";

/**
 * Mağaza satın almasının durumu (26 Kasım 2026, mağaza uyumluluğu). Uygulama içi satın alma Aşama 2'de açılır:
 * RevenueCat bağlantısı ve sunucunun mağaza bildirimini işleyen ucu (`/api/webhooks/revenuecat`) ayrı PR'da gelir,
 * çünkü plan etkinleştirme mantığına dokunur (`docs/delivery/MOBIL-UYGULAMA.md`, "Aşama 2").
 *
 * `STORE_BILLING_LIVE` kod varsayılanıdır (`false`): ortam anahtarı yokken abonelik ekranı satın alma düğmesini
 * kapalı gösterir ve nedenini yazar; uygulamada hiçbir yolla ödeme başlamaz. 4 Aralık 2026'dan beri canlıda açma kararı
 * ortam değişkenleriyle (`store-billing-config.ts`: `MOBILE_STORE_BILLING=on` + webhook sırrı + platformun RevenueCat
 * anahtarı); RevenueCat ve `/api/webhooks/revenuecat` hazır. Mağaza ücret alıp planı açmayan bir durum oluşmasın diye
 * anahtar, webhook sandbox'ta doğrulanmadan açılmaz. Bekçi: `tests/unit/magaza-uyumluluk.test.tsx`,
 * `tests/unit/mobil-magaza-hazirlik.test.ts`.
 */
export const STORE_BILLING_LIVE = false;

/** Satın alma kapalıyken düğmenin altında yazan cümle. */
export const STORE_BILLING_CLOSED_NOTE =
  "Uygulama içinden satın alma, mağaza bağlantısı tamamlanınca açılır. Hesabında etkin bir plan varsa uygulamada da açıktır.";

/** "Satın Alımları Geri Yükle"nin sonucu: hesabın planı sunucudan yeniden okunur. */
export type RestoreOutcome =
  | { kind: "active"; plan: string }
  | { kind: "none" }
  | { kind: "failed" };

type StatusBody = { plus?: unknown; plan?: unknown; badge?: unknown };

/**
 * Geri yükleme: hesabın planını sunucudan okur (`/api/payments/status`, yalnız okur). Mağaza satın alması açıldığında
 * (Aşama 2) mağazanın geri yükleme çağrısı bundan önce koşar; sunucu mağaza bildirimini aynı hesaba yazdığı için sonuç
 * yine bu okumadan gelir.
 */
export async function restoreAccountPurchases(fetcher: typeof fetch = fetch): Promise<RestoreOutcome> {
  try {
    const response = await fetcher("/api/payments/status", { cache: "no-store" });
    if (!response.ok) return { kind: "failed" };
    const body = (await response.json()) as StatusBody;
    if (body.plus === true) {
      // Go da eski sistemde Plus rozeti taşır. Özgün haftalık adı rozete ezdirme.
      const plan = body.plan === "Sınav Haftası" ? body.plan :
        typeof body.badge === "string" && body.badge ? body.badge : typeof body.plan === "string" ? body.plan : "Plus";
      return { kind: "active", plan };
    }
    return body.plus === false ? { kind: "none" } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** Sunucu ve eski sürümlerden gelen adları yalnız mağaza arayüzünde güncelle. */
export function storePlanName(name: string): string {
  if (name === "Sınav Haftası") return PLAN_DISPLAY_NAMES.week;
  if (name === "Plus") return PLAN_DISPLAY_NAMES.plus;
  if (name === "Sigma") return PLAN_DISPLAY_NAMES.sigma;
  return name;
}

export function restoreMessage(outcome: RestoreOutcome): string {
  if (outcome.kind === "active") return `Hesabında ${storePlanName(outcome.plan)} açık.`;
  if (outcome.kind === "none") return "Bu hesapta geri yüklenecek etkin bir abonelik bulunamadı.";
  return "Satın alımlar şu an kontrol edilemedi. Bağlantını kontrol edip yeniden dene.";
}
