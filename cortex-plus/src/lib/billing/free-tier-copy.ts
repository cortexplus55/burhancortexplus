import {
  DOCUMENT_UPLOAD_TIERS,
  LIVE_VOICE_BILLING,
  PLAN_CREDIT_GRANTS,
  REFERRAL_V2,
  REWARD_CREDITS,
  SAVED_DOCUMENT_REUSE_CREDITS,
  TOPUP_PACKS,
  WELCOME_CREDITS,
  creditLabel,
  type PlanCreditGrant,
  type TopupPack,
} from "@/lib/credits/config";

/**
 * Merkezi Kredi Sistemi'nin öğrenciye ve ziyaretçiye dönük cümleleri (3 Aralık 2026, Burhan'ın kararı). Ana sayfa,
 * fiyat ve özellik sayfaları, sınav / ders / rehber sayfaları, kayıt ekranları, sık sorulanlar, yapılandırılmış veri,
 * `/llms.txt`, e-postalar ve hukuki metinler paket ve hediye cümlesini buradan okur. Sayılar `config.ts`'ten (TEK
 * KAYNAK): hediye kredisi, paketlerin Paket Kredisi, Ek Kredi paketleri, belge kademeleri. Canlı fiyatı `plans`
 * tablosundan okuyan sayfa, fiyatı `planOfferLabel`'a ikinci değer olarak verir.
 *
 * Eski ücretsiz katman cümleleri (ilk dersin bedava olması, kartsız giriş vaadi, günlük mesaj ve aylık
 * fotoğraf sayaçları, tek hazırlık sınırı, paket kilitleri) kalktı: paket bazlı özellik kilidi yok, kredisi yeten herkes her özelliği kullanır.
 * Öğrenciye dönük metinde "yapay zekâ" / "AI" yazılmaz. İstemci de okuduğu için `server-only` yok.
 */

/** "A, B ve C". */
export function listWithAnd(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

const tr = (value: number) => value.toLocaleString("tr-TR");

/** Ücretsiz başlangıcın adı. */
export const WELCOME_PLAN_NAME = "Ücretsiz Başlangıç";

/** "25 Kredi Hediye" */
export const WELCOME_GIFT = `${creditLabel(WELCOME_CREDITS)} Hediye`;

/** "Ücretsiz Başlangıç (25 Kredi Hediye)" */
export const WELCOME_PLAN_LABEL = `${WELCOME_PLAN_NAME} (${WELCOME_GIFT})`;

/** Hediyenin koşulu: doğrulanmış hesaba (Google ya da onaylı e-posta) bir kez. */
export const WELCOME_GIFT_SENTENCE = `Google ile girdiğinde ya da e-postanı onayladığında hesabına bir kez ${WELCOME_GIFT} tanımlanır.`;

/**
 * Cümle içi kısa hâl: "Ücretsiz hesapta 25 Kredi Hediye ile her özellik açık." (`FREE_TIER_SENTENCE` bunu okur;
 * ardına "açık" ya da "var" gelir).
 */
export const WELCOME_TIER_CLAUSE = `${WELCOME_GIFT} ile her özellik`;

/** Paket bazlı kilidi olmayan, adıyla anılan özellikler (eskiden ücretsiz hesapta kapalıydı). */
export const OPEN_FEATURES = [
  "Podcast",
  "Video",
  "Sözlü Sınav",
  "Yazılı Deneme",
  "Sınav Sabahı Kağıdı",
  "Canlı Sesli Öğretmen",
] as const;

/** Kilit yok cümlesi. */
export const NO_FEATURE_LOCK_SENTENCE = `Paket bazlı özellik kilidi yok: ${listWithAnd(OPEN_FEATURES)} dahil her özelliği kredisi yeten herkes kullanır.`;

/** Davet hediyesi (iki tarafa bir kez, Ek Kredi'ye; SQL `grant_referral_gift`): "25 Kredi Hediye". */
export const REFERRAL_GIFT = `${creditLabel(REWARD_CREDITS.referral)} Hediye`;

/**
 * Ana ekran davet şeridi (3 Aralık 2026): "Arkadaşını getir · İkinize de 25 Kredi hediye". Eski bant (davet hediyesini ders sayısıyla anlatan)
 * Merkezi Kredi'den önceki ödülü anlatıyordu; sayı aynı tek kaynaktan (`REWARD_CREDITS.referral`).
 */
/** K3 (bayrak referral_v2): yeni davet ödülünün tek cümlesi; rakamlar config'ten. */
/**
 * 17 Aralık 2026 (Burhan: "Yeni davete geç"): eski "ikinize 25 Kredi" hediyesi 3 Aralık'tan beri verilmiyor (yalnız eski
 * `credit_reserve_metered` çağırıyordu). Ödül cümlesi yalnız `referral_v2` açıkken yazılır; kapalıyken davet yüzeyleri
 * ödül vaat etmez.
 */
export const INVITE_STRIP_TEXT_V2 = `Arkadaşını getir · İlk dersini bitirince ikinize ${creditLabel(REFERRAL_V2.lessonEach)}`;
export const INVITE_STRIP_TEXT_NEUTRAL = "Arkadaşını getir · Birlikte çalışın";
export const REFERRAL_V2_STEPS = [
  "Davet bağlantını ya da QR'ını paylaş.",
  "Arkadaşın bu bağlantıyla kayıt olup e-postasını doğrulasın.",
  `İlk dersini bitirince ikinize de ${creditLabel(REFERRAL_V2.lessonEach)} Ek Kredi eklenir (her arkadaş için bir kez).`,
  `Arkadaşın ilk kez ücretli paket alınca sana ${creditLabel(REFERRAL_V2.firstPayment)} Ek Kredi eklenir (ayda en çok ${REFERRAL_V2.monthlyPaidCap} arkadaş).`,
  "Aynı kişinin ikinci hesabına, aynı cihaza ve iade edilen ödemelere ödül verilmez.",
] as const;
export const REFERRAL_V2_SHARE_TEXT = `Notlarımdan kendi dersimi çıkarıp çalışıyorum. Bu bağlantıyla katılıp ilk dersini bitirirsen ikimize de ${creditLabel(REFERRAL_V2.lessonEach)}:`;
export const REFERRAL_V2_PITCH = `Arkadaşın ilk dersini bitirince ikinize ${creditLabel(REFERRAL_V2.lessonEach)}; ilk kez paket alınca sana ${creditLabel(REFERRAL_V2.firstPayment)}.`;

export const INVITE_STRIP_TEXT = `Arkadaşını getir · İkinize de ${creditLabel(REWARD_CREDITS.referral)} hediye`;

/** Canlı Sesli Öğretmen: paket kilidi yok, dakika başına kredi (`LIVE_VOICE_BILLING`). */
export const LIVE_VOICE_CLAUSE = `kredisi yeten herkese açık, dakikası ${creditLabel(LIVE_VOICE_BILLING.minuteCredits)}`;
export const LIVE_VOICE_SENTENCE = `Canlı Sesli Öğretmen ${LIVE_VOICE_CLAUSE}. İlk ücretli dakika ilk sorunu gönderince başlar. Düşünürken ve anlatımı duraklattığında süre işlemez.`;

/** İki havuz ve harcama sırası. */
export const CREDIT_POOLS_SENTENCE =
  "Paket Kredisi paketin dönemi boyunca geçerlidir; paket yenilenince yenilenir, dönem bitince sıfırlanır. Ek Kredi süresizdir. Harcamada önce Paket Kredisi kullanılır.";

/** Açılmış içerik ve iade. */
export const REOPEN_AND_REFUND_SENTENCE =
  "Açtığın içeriği tekrar açmak 0 Kredi; üretim tamamlanmazsa kredin aynı havuza otomatik iade edilir.";

/** "1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10 Kredi" */
export const DOCUMENT_TIER_LINE = `${DOCUMENT_UPLOAD_TIERS.map((tier, index) => {
  const from = index === 0 ? 1 : DOCUMENT_UPLOAD_TIERS[index - 1]!.maxPages + 1;
  return `${from}–${tier.maxPages} sayfa ${tier.credits}`;
}).join(", ")} Kredi`;

/** Belge yükleme cümlesi (kademeli; kayıtlı belgeyi yeniden seçmek ücretsiz). */
export const DOCUMENT_CREDIT_SENTENCE = `Yeni belge yüklemek sayfa sayısına göre ${DOCUMENT_TIER_LINE}; Belgelerim'deki kayıtlı belgeyi yeniden seçmek ${creditLabel(SAVED_DOCUMENT_REUSE_CREDITS)}.`;

/** "7 gün" ya da "ay". */
export function planPeriodWord(days: number): string {
  return days >= 28 && days <= 31 ? "ay" : `${days} gün`;
}

/**
 * "Plus (₺599 / ay · 600 Kredi)". `priceTry` verilmezse `config.ts`'teki liste fiyatı; canlı fiyatı (`plans`) okuyan
 * sayfa onu verir (TL, tam sayı).
 */
export function planOfferLabel(grant: PlanCreditGrant, priceTry: number = grant.priceTry): string {
  return `${grant.name} (₺${tr(priceTry)} / ${planPeriodWord(grant.days)} · ${creditLabel(grant.credits)})`;
}

/** Paket satırları, satış sırasıyla: Sınav Haftası, Plus, Sigma. */
export const PLAN_OFFER_LABELS: readonly string[] = PLAN_CREDIT_GRANTS.map((grant) => planOfferLabel(grant));

/** "200 Kredi · ₺199" */
export function topupOfferLabel(pack: TopupPack): string {
  return `${creditLabel(pack.credits)} · ₺${tr(pack.priceTry)}`;
}

/** "Ek Kredi Paketleri (Süresiz): 200 Kredi · ₺199 / 600 Kredi · ₺599" */
export const TOPUP_OFFER_LINE = `Ek Kredi Paketleri (Süresiz): ${TOPUP_PACKS.map(topupOfferLabel).join(" / ")}`;

/** Bütün paketler tek cümlede: arama motoru açıklamaları ve düz metin yüzeyleri. */
export const PACKAGES_SENTENCE = `${WELCOME_PLAN_LABEL}, ${listWithAnd(PLAN_OFFER_LABELS)}. ${TOPUP_OFFER_LINE}.`;

/** Kredi modelinin tek paragraflık özeti (sık sorulanlar, `/llms.txt`, e-posta). */
export const CREDIT_MODEL_SUMMARY = `Cortex Plus kredi ile çalışır. ${WELCOME_GIFT_SENTENCE} ${NO_FEATURE_LOCK_SENTENCE} ${REOPEN_AND_REFUND_SENTENCE}`;

/**
 * Hesap ve hazırlık sınırları: sunucu kapıları (`free-pages.ts`, `free-prep-limit.ts`) okur. Kapıların kaldırılması
 * kredi mantığının işi; bu dosya yalnız sayıları taşır, öğrenciye dönük cümlesi yok.
 */
export const FREE_PREP_LIMIT = 1;
export const FREE_PAGE_TOTAL = 25;

export const FREE_PREP_LIMIT_MESSAGE =
  "Ücretsiz planda bir sınav hazırlığı kurabilirsin. Yenisini kurmak için Plus'a geç.";

export const FREE_PREP_LIMIT_CODE = "free_prep_limit";

/** "Ücretsiz planda 211 sayfalık belgenin ilk 5 sayfası işlenecek." */
export function freePageCapLine(pageCount: number, remaining: number): string {
  return `Ücretsiz planda ${pageCount} sayfalık belgenin ilk ${remaining} sayfası işlenecek. Tamamı için Plus'a geç.`;
}

// --- Geçiş dönemi adları (3 Aralık 2026) ----------------------------------------------------------------------------
// Eski adları okuyan yüzeyler (kredi göstergesi, yükseltme penceresi, kapılar) kendi işlerinde yeni adlara geçene kadar
// derlenmeye devam etsin diye; DEĞERLERİ yeni modelin cümleleridir, eski vaat taşımaz.

/** @deprecated `WELCOME_GIFT_SENTENCE`. */
export const FREE_FIRST_LESSON_SENTENCE = WELCOME_GIFT_SENTENCE;
/** @deprecated `WELCOME_TIER_CLAUSE`. */
export const FREE_FIRST_LESSON_CLAUSE = WELCOME_TIER_CLAUSE;
/** @deprecated `NO_FEATURE_LOCK_SENTENCE`. */
export const PLUS_ONLY_SENTENCE = NO_FEATURE_LOCK_SENTENCE;
/** @deprecated `DOCUMENT_CREDIT_SENTENCE`. */
export const FREE_DOCUMENT_SENTENCE = DOCUMENT_CREDIT_SENTENCE;
/**
 * @deprecated Paket bazlı kilit yok (`OPEN_FEATURES`). Ödeme onayı e-postası özellik adlarını bu sırayla sayıyor.
 */
export const PLUS_ONLY_FEATURES = ["Podcast", "Video", "Sözlü", "Yazılı Deneme", "Sınav Sabahı Kâğıdı"] as const;
