import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";
import { STORE_TRIAL_DAYS, STORE_TRIAL_PLAN_SLUG, WELCOME_CREDITS, storeTrialCredits } from "@/lib/credits/config";
import { formatTryWhole } from "@/lib/format";

/**
 * Mağaza aboneliğinin ücretsiz denemesi (11 Aralık 2026, L-2): saf kurallar ve metinler. Abonelik ekranı, deneme teklifi
 * ekranı ve testler aynı yerden okur. Gün sayısı ve deneme kredisi `config.ts`'ten (`STORE_TRIAL_DAYS`,
 * `storeTrialCredits`), fiyat `plans` tablosundan (çağıran verir).
 *
 * "Ücretsiz" sözü yalnız mağaza o hesap için ücretsiz denemeyi GERÇEKTEN sunuyorsa yazılır: App Store'da tanıtım fiyatı 0
 * ve hesap uygun (RevenueCat `checkTrialOrIntroductoryPriceEligibility` → ELIGIBLE; bilinmiyorsa sunulmuyor sayılır),
 * Google Play'de varsayılan teklifin ücretsiz evresi (Play yalnız uygun teklifleri döndürür). Mağazadaki deneme süresi
 * bizim yazdığımız süreyle aynı değilse de sunulmuyor sayılır: ekran yanlış süre vaat etmesin.
 */

/** RevenueCat `Period` (Google Play ücretsiz evresi). */
export type TrialPeriodLike = { unit?: string | null; value?: number | null } | null | undefined;
/** RevenueCat `PurchasesIntroPrice` (App Store tanıtım fiyatı). */
export type IntroPriceLike =
  | { price?: number | null; periodUnit?: string | null; periodNumberOfUnits?: number | null; cycles?: number | null }
  | null
  | undefined;

function unitDays(unit: string | null | undefined): number | null {
  switch ((unit ?? "").toUpperCase()) {
    case "DAY":
      return 1;
    case "WEEK":
      return 7;
    default:
      return null;
  }
}

/** Google Play ücretsiz evresinin gün sayısı (ay ve yıl gün sayısına çevrilmez: deneme olarak sunulmaz). */
export function trialDaysFromPhase(period: TrialPeriodLike): number | null {
  const per = unitDays(period?.unit);
  const value = period?.value;
  if (!per || typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return per * value;
}

/** App Store tanıtım fiyatı ücretsizse gün sayısı; ücretliyse (indirim) null. */
export function trialDaysFromIntro(intro: IntroPriceLike): number | null {
  if (!intro || intro.price !== 0) return null;
  const per = unitDays(intro.periodUnit);
  const units = intro.periodNumberOfUnits;
  const cycles = typeof intro.cycles === "number" && intro.cycles > 0 ? intro.cycles : 1;
  if (!per || typeof units !== "number" || !Number.isFinite(units) || units <= 0) return null;
  return per * units * cycles;
}

/** Mağazanın sunduğu deneme bizim yazdığımız süreyle aynı mı (yanlış süre vaat edilmesin). */
export function offersStoreTrial(days: number | null | undefined): boolean {
  return days === STORE_TRIAL_DAYS;
}

export function isStoreTrialPlan(slug: string | null | undefined): boolean {
  return slug === STORE_TRIAL_PLAN_SLUG;
}

const DAY_MS = 86_400_000;

/** Kısa tarih, Türkiye saatiyle: "13 Ara". Zaman çizgisinde mono büyük harfle yazılır. */
export function trialDateLabel(at: Date): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" }).format(at);
}

export type TrialStop = { key: "today" | "reminder" | "end"; label: string; date: string; title: string; body: string };

/**
 * Deneme teklifinin zaman çizgisi: bugün başlar, bitişten bir gün önce hatırlatırız, son gün biter. Gün etiketleri
 * başlangıçtan sayılır ("2. GÜN" başlangıçtan 2 gün sonra, hatırlatma bitişten ~24 saat önce), yanlarında gerçek tarih.
 */
export function trialTimeline(start: Date, priceKurus: number, days: number = STORE_TRIAL_DAYS, storePrice?: string): TrialStop[] {
  const reminderDay = Math.max(1, days - 1);
  const at = (offset: number) => trialDateLabel(new Date(start.getTime() + offset * DAY_MS));
  return [
    {
      key: "today",
      label: "BUGÜN",
      date: at(0),
      title: `${PLAN_DISPLAY_NAMES.plus} açılır`,
      body: `${storeTrialCredits(days)} Paket Kredisi hesabına gelir; her özellik kredinle açık.`,
    },
    {
      key: "reminder",
      label: `${reminderDay}. GÜN`,
      date: at(reminderDay),
      title: "Sana haber veririz",
      body: "Bildirim ve e-posta: Denemen yarın bitiyor.",
    },
    {
      key: "end",
      label: `${days}. GÜN`,
      date: at(days),
      title: "Deneme biter",
      body: `İptal etmezsen aylık aboneliğin ${storePrice || formatTryWhole(priceKurus)} / ay üzerinden otomatik başlar.`,
    },
  ];
}

/** "3 gün ücretsiz dene" düğmesi; abonelik ekranında ve teklif ekranında aynı söz. */
export const TRIAL_CTA = `${STORE_TRIAL_DAYS} gün ücretsiz dene`;

/** Deneme sonrası fiyat ve iptal kuralı (ekranda düğmenin hemen altında, aynı okunurlukta). */
export function trialPriceLine(priceKurus: number, storePrice?: string | null): string {
  return `Sonra ${storePrice || formatTryWhole(priceKurus)} / ay. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.`;
}

/** Teklif ekranının fiyat kartı. */
export function trialPriceCard(priceKurus: number, storePrice?: string): { title: string; body: string } {
  return {
    title: `${STORE_TRIAL_DAYS} gün ücretsiz, sonra ${storePrice || formatTryWhole(priceKurus)} / ay`,
    body: "Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.",
  };
}

export const TRIAL_OFFER_TITLE = { lead: `${STORE_TRIAL_DAYS} gün ücretsiz ${PLAN_DISPLAY_NAMES.plus}.`, accent: "Sürpriz yok." } as const;

/**
 * İkinci düğme: krediyle devam. Bakiye biliniyorsa onu yazar (kayıttan hemen sonra hoş geldin hediyesi kadardır); bilinmiyorsa
 * sayı uydurulmaz.
 */
export function continueWithCreditsLabel(balance: number | null | undefined): string {
  if (typeof balance === "number" && Number.isFinite(balance) && balance > 0) return `${Math.floor(balance)} Kredi ile devam et`;
  return "Şimdi değil";
}

/** Kayıttan hemen sonraki bakiye (hoş geldin hediyesi); teklif ekranının örnek fikstürü bunu kullanır. */
export const TRIAL_OFFER_DEFAULT_BALANCE = WELCOME_CREDITS;

/**
 * Bitiş hatırlatmasının penceresi (saat): bitişe 18–30 saat kalan deneme. İş yalnız gündüz koşar (08:00–22:00); 12 saatlik
 * pencere 10 saatlik geceden uzun olduğu için her bitiş saatine en az bir gündüz turu düşer ("~24 saat önce").
 */
export const TRIAL_END_WINDOW_HOURS = { from: 18, to: 30 } as const;

/**
 * Deneme bittiğinde mağaza aboneliği başlatmazsa (iptal ya da ödeme alınamadı) dönemin kapanması için beklenen süre: ücretli
 * döneme geçiş bildirimi (`RENEWAL`) birkaç dakika gecikebilir; bu sürede erişim kesilmez, "ücret alınmadı" denmez.
 */
export const STORE_TRIAL_RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;

/** Deneme bitti (ücretliye geçmedi): kodla açılan denemenin "ücretsize dönersin" cümlesi değil. */
export function storeTrialEndedNotice(cancelled: boolean): { title: string; body: string } {
  return cancelled
    ? {
        title: "Plus denemen bitti",
        body: "Denemeyi iptal ettiğin için ücret alınmadı. Hazırlıkların ve ilerlemen yerinde; kredinle devam edebilirsin.",
      }
    : {
        title: "Plus denemen bitti",
        body: "Mağaza aboneliği başlatmadı. Hazırlıkların ve ilerlemen yerinde; kredinle devam edebilir, istediğin an Abonelik sayfasından Plus'ı başlatabilirsin.",
      };
}

/** Bitiş hatırlatması (uygulama içi + telefon + e-posta). */
export function trialEndNotice(endsAt: string | Date, priceKurus: number | null): { title: string; body: string } {
  const end = typeof endsAt === "string" ? new Date(endsAt) : endsAt;
  const when = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(end);
  const price = typeof priceKurus === "number" && priceKurus > 0 ? `${formatTryWhole(priceKurus)} / ay` : "aylık ücret";
  return {
    title: "Plus denemen yarın bitiyor",
    body: `Deneme bitişi: ${when}. Devam edersen ${price} başlar; istemezsen bugün mağazanın abonelik ayarlarından iptal et, ücret alınmaz.`,
  };
}

/* ───────────── Deneme teklifi ekranının kapısı ───────────── */

/** "Kayıttan sonra bir kez": hesap bu kadar günden yeniyse teklif kendiliğinden açılabilir. */
export const TRIAL_OFFER_NEW_ACCOUNT_DAYS = 7;

/**
 * Teklif ekranının kendiliğinden açılabileceği sayfalar: ana sekmeler. Ders, test, sesli görüşme ve kurulum bunların alt
 * yollarında (`/deneme-sinavlari/<id>/dugum/...`) ya da başka yollarda olduğu için orada açılmaz.
 */
export const TRIAL_OFFER_PATHS: readonly string[] = ["/ogretmen", "/deneme-sinavlari", "/profil", "/dokumanlar", "/araclar"];

export function trialOfferPathAllowed(pathname: string | null | undefined): boolean {
  const path = (pathname ?? "").split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  return TRIAL_OFFER_PATHS.includes(path);
}

/** Sunucunun kararı: hesap teklife uygun mu (mağazanın kendi uygunluğu ayrıca cihazda sorulur). */
export function trialOfferAccountState(input: {
  createdAt: string | null | undefined;
  now: Date;
  premium: boolean;
  founder: boolean;
  hadStoreTrial: boolean;
}): { offer: boolean; auto: boolean } {
  if (input.founder || input.premium) return { offer: false, auto: false };
  const created = input.createdAt ? Date.parse(input.createdAt) : Number.NaN;
  const fresh = Number.isFinite(created) && input.now.getTime() - created <= TRIAL_OFFER_NEW_ACCOUNT_DAYS * DAY_MS;
  return { offer: true, auto: fresh && !input.hadStoreTrial };
}

/** Teklif bu hesaba bu cihazda kendiliğinden gösterildi mi (gösterilince yazılır; reddedene bir daha açılmaz). */
export function trialOfferSeenKey(userId: string): string {
  return `cp.native.trial-offer.v1:${userId}`;
}
