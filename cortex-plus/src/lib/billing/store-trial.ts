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
const TRIAL_CANCELLATION = "Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.";

/** Kısa tarih, Türkiye saatiyle: "13 Ara". Zaman çizgisinde mono büyük harfle yazılır. */
export function trialDateLabel(at: Date): string {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" }).format(at);
}

export type TrialStop = { key: "today" | "reminder" | "end"; label: string; date: string; title: string; body: string };

/** Deneme teklifinde tahmini hatırlatma aralığı gösterilir. Gerçek bitiş saatini mağaza belirler. */
export function trialTimeline(start: Date, priceKurus: number, days: number = STORE_TRIAL_DAYS, storePrice?: string): TrialStop[] {
  const end = start.getTime() + days * DAY_MS;
  const reminderDate = (hours: number) => trialDateLabel(new Date(Math.max(start.getTime(), end - hours * 3_600_000)));
  const first = reminderDate(TRIAL_END_WINDOW_HOURS.to);
  const last = reminderDate(TRIAL_END_WINDOW_HOURS.from);
  return [
    {
      key: "today",
      label: "BAŞLANGIÇ",
      date: trialDateLabel(start),
      title: "Plus açılır",
      body: `${storeTrialCredits(days)} Paket Kredisi hesabına gelir; her özellik kredinle açık.`,
    },
    {
      key: "reminder",
      label: "HATIRLATMA",
      date: first === last ? first : `${first} – ${last}`,
      title: "Bildirim ve e-posta",
      body: "Hatırlatma gecikebilir. İptal için bildirimi bekleme.",
    },
    {
      key: "end",
      label: `${days}. GÜN`,
      date: trialDateLabel(new Date(end)),
      title: "Deneme biter",
      body: `Devam edersen ${storePrice || formatTryWhole(priceKurus)} / ay başlar. ${TRIAL_CANCELLATION}`,
    },
  ];
}

/** "3 gün ücretsiz dene" düğmesi; abonelik ekranında ve teklif ekranında aynı söz. */
export const TRIAL_CTA = `${STORE_TRIAL_DAYS} gün ücretsiz dene`;

/** Deneme sonrası fiyat ve iptal kuralı (ekranda düğmenin hemen altında, aynı okunurlukta). */
export function trialPriceLine(priceKurus: number, storePrice?: string | null): string {
  return `Sonra ${storePrice || formatTryWhole(priceKurus)} / ay. ${TRIAL_CANCELLATION}`;
}

/** Teklif ekranının fiyat kartı. */
export function trialPriceCard(priceKurus: number, storePrice?: string): { title: string; body: string } {
  return {
    title: `${STORE_TRIAL_DAYS} gün ücretsiz, sonra ${storePrice || formatTryWhole(priceKurus)} / ay`,
    body: TRIAL_CANCELLATION,
  };
}

export const TRIAL_OFFER_TITLE = { lead: `${STORE_TRIAL_DAYS} gün ücretsiz Plus.`, accent: "Sürpriz yok." } as const;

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
 * İlk tur bitişe 37 saat kala açılır. Gündüz turları arasındaki en uzun boşluk 10,5 saattir.
 * Eski denemeler ve geciken işler için alt sınır 18 saatte kalır. Bu pencere teslim garantisi değildir.
 */
export const TRIAL_END_WINDOW_HOURS = { from: 18, to: 37 } as const;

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
export function trialEndNotice(endsAt: string | Date): { title: string; body: string } {
  const end = typeof endsAt === "string" ? new Date(endsAt) : endsAt;
  const when = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(end);
  // Hesaba özgü mağaza fiyatı sunucuda bilinmiyor. Web fiyatını yenileme tutarı olarak göstermeyiz.
  return {
    title: "Plus denemen bitiyor",
    body: `Deneme bitişi: ${when} (Türkiye saati). ${TRIAL_CANCELLATION} Aylık ücreti mağazanın abonelik ayarlarında görebilirsin.`,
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
