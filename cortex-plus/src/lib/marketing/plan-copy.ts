import {
  PLAN_CREDIT_GRANTS,
  REWARD_CREDITS,
  TOPUP_PACKS,
  WELCOME_CREDITS,
  creditLabel,
  type PlanCreditGrant,
} from "@/lib/credits/config";
import {
  CREDIT_POOLS_SENTENCE,
  NO_FEATURE_LOCK_SENTENCE,
  PLAN_OFFER_LABELS,
  TOPUP_OFFER_LINE,
  WELCOME_PLAN_LABEL,
  listWithAnd,
  planOfferLabel,
  planPeriodWord,
} from "@/lib/billing/free-tier-copy";

/**
 * Bütün kamu ve yasal sayfaların TEK paket metni (Merkezi Kredi, 3 Aralık 2026; önce Faz 5 §4 kota metni).
 *
 * Ana sayfa (`/`), `/fiyatlandirma`, `/pay`, `/ozellikler`, `/yardim`, Kullanım Koşulları ve satış sözleşmeleri paketin
 * "ne verdiğini" yalnız buradan okur. Sayılar elle yazılmaz: Paket Kredisi, gün ve liste fiyatı `config.ts`
 * (`PLAN_CREDIT_GRANTS`, TEK KAYNAK). Paket metni adet vaadi taşımaz ("ayda ~N ders" yazılmaz): öğrenci paketin
 * kredisini ve "Hangi özellik kaç kredi?" tablosunu görür. İstemci de okuduğu için `server-only` yok.
 */

export type PlanCopyId = "plus" | "week" | "sigma";

export type PlanCopy = {
  id: PlanCopyId;
  /** Kartta ve sözleşmede görünen ad. */
  name: string;
  /** Dönemin cümle içi adı: "ay" ya da "7 gün". */
  period: string;
  /** Paket Kredisi. */
  credits: number;
  /** Dönemin gün sayısı. */
  days: number;
  /** "600 Kredi" */
  line: string;
  /** "Ayda 600 Kredi" ya da "7 günde 350 Kredi" */
  periodLine: string;
  /** "Ayda 600 Paket Kredisi" ya da "7 günde 350 Paket Kredisi" */
  packageLine: string;
  /** "Plus (₺599 / ay · 600 Kredi)" (liste fiyatıyla; canlı fiyatı okuyan sayfa `planOfferLabel` ile yazar). */
  offerLabel: string;
};

/** Haftalık paketin satıştaki adı (ana sayfa, fiyat sayfası ve sözleşme aynı adı kullanır). */
export const WEEKLY_PLAN_NAME = "Sınav Haftası (7 Günlük Plus)";

function grantFor(slug: string): PlanCreditGrant {
  const grant = PLAN_CREDIT_GRANTS.find((plan) => plan.slug === slug);
  if (!grant) throw new Error(`plan_credit_grant_missing:${slug}`);
  return grant;
}

function plan(id: PlanCopyId, slug: string, name?: string): PlanCopy {
  const grant = grantFor(slug);
  const period = planPeriodWord(grant.days);
  const line = creditLabel(grant.credits);
  const when = period === "ay" ? "Ayda" : `${grant.days} günde`;
  return {
    id,
    name: name ?? grant.name,
    period,
    credits: grant.credits,
    days: grant.days,
    line,
    periodLine: `${when} ${line}`,
    packageLine: `${when} ${grant.credits.toLocaleString("tr-TR")} Paket Kredisi`,
    offerLabel: planOfferLabel(grant),
  };
}

const PLUS = plan("plus", "plus-aylik");
const WEEK = plan("week", "plus-haftalik", WEEKLY_PLAN_NAME);
const SIGMA = plan("sigma", "sigma-aylik");

export const PLAN_MARKETING_COPY = {
  plus: PLUS,
  week: WEEK,
  sigma: SIGMA,
  /** Sıralı liste (sayfalardaki sırayla: Plus, Sınav Haftası, Sigma). */
  plans: [PLUS, WEEK, SIGMA] as const,
  /** Ücretsiz başlangıç: "Ücretsiz Başlangıç (25 Kredi Hediye)". */
  welcomeLabel: WELCOME_PLAN_LABEL,
  /** Yardım SSS'sindeki plan cevabı: bütün paketler, Ek Kredi ve iki havuz. */
  helpPlansAnswer: `${WELCOME_PLAN_LABEL}, ${listWithAnd(PLAN_OFFER_LABELS)}. ${TOPUP_OFFER_LINE}. ${CREDIT_POOLS_SENTENCE}`,
  /**
   * Kullanım Koşulları, Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi'nin "Hizmetin konusu / kullanım" maddesi.
   * Metin değişirse `LEGAL_VERSIONS` de değişir (bekçi `uyum-paketi.test.ts` parmak izini tutar).
   */
  legalUsage:
    "Hizmet kredi üzerinden sunulur. Her işin kaç kredi tuttuğu fiyatlandırma sayfasındaki \"Hangi özellik kaç kredi?\" tablosunda yazılıdır; iş başlamadan önce düğmede de gösterilir. " +
    `Kredi iki havuzda tutulur. Paket Kredisi satın alınan paketin dönemine bağlıdır (${listWithAnd(
      PLAN_CREDIT_GRANTS.map((grant) => `${grant.name} ${grant.days === 7 ? "7 günde" : "ayda"} ${creditLabel(grant.credits)}`),
    )}); paket yenilenince yeni paketin kredisine ayarlanır, kullanılmayan Paket Kredisi sonraki döneme devretmez ve dönem bitince sıfırlanır. ` +
    `Ek Kredi tek seferlik satın alınır (${listWithAnd(TOPUP_PACKS.map((pack) => creditLabel(pack.credits)))}), süresizdir ve dönem sonunda silinmez. ` +
    "Harcamada önce Paket Kredisi, yetmezse Ek Kredi kullanılır. " +
    `Google ile açılan ya da e-postası onaylanan hesaba bir kez ${creditLabel(WELCOME_CREDITS)} Hediye Ek Kredi olarak tanımlanır; davet, sınıfla paylaşım ve geçerli hata bildirimi ödülleri de Ek Kredi'ye yazılır (davet ${creditLabel(REWARD_CREDITS.referral)}). ` +
    "Daha önce açılmış içeriği tekrar açmak kredi düşürmez. Bir üretim kaydedilmeden yarıda kalırsa düşülen kredi aynı havuzlara otomatik iade edilir. " +
    NO_FEATURE_LOCK_SENTENCE,
} as const;

/** Planın kimliğinden kopyası. */
export function planCopy(id: PlanCopyId): PlanCopy {
  return PLAN_MARKETING_COPY[id];
}

/** Yazılı deneme kredisi yeten herkese açık (paket bazlı kilit yok; 3 Aralık 2026). */
export const WRITTEN_EXAM_AVAILABILITY = "Yazılı deneme kredisi yeten herkese açık; dilediğin zaman başlatırsın.";

/**
 * Hiçbir kamu sayfasında kalmaması gereken eski kota metinleri (Faz 5 §4.2; Merkezi Kredi 3 Aralık 2026 ile genişledi).
 * Bekçi test sayfaların çizimini ve bu dosyanın okuduğu kaynakları bu listeye karşı tarar.
 */
export const RETIRED_QUOTA_PHRASES = [
  "240 ders",
  "2.400 mesaj",
  "20.000 mesaj",
  "2.000 ders",
  "720 test",
  "haftalık ders sınırlı",
  "Ücretsiz hesapta haftalık ders",
  "Plus'ta sınırsız",
  "sınırsız hazırlık",
  "Sınırsız</strong> sınav",
  "yazılı deneme her zaman açık",
  "deneme sınavı her zaman açık",
  "60.000 kredi",
  "7.200 kredi",
  "~200 ders",
  "310 test",
  "4.350 sohbet",
  "İlk ders ücretsiz",
  "Kart istemiyoruz",
] as const;
