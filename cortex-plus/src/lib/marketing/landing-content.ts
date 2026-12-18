import {
  CREDIT_POOLS_SENTENCE,
  NO_FEATURE_LOCK_SENTENCE,
  WELCOME_GIFT,
  WELCOME_GIFT_SENTENCE,
} from "@/lib/billing/free-tier-copy";
import { PARENT_LINK_TTL_HOURS } from "@/lib/payments/parent-link-ttl";
import { PARENT_WHATSAPP_BUTTON } from "@/lib/payments/parent-whatsapp-copy";

/**
 * Ana sayfanın bütün cümleleri (19 Ekim 2026, ürün sahibi: "misafire sistemimizde olmayan bir şey
 * gösteriyor muyuz, yalan vaat var mı?"). Tek kural: burada yazan her şey bugün üründe çalışıyor.
 * Bekçi: `tests/unit/marketing-claims.test.ts` yasak cümleleri tarar.
 *
 * Rakip adı geçmez: karşılaştırmalı reklam ancak doğrulanabilir ve kötülemeyen biçimde serbest;
 * kendi ölçtüğümüz sayıyı söylemek yeterli ve güvenli.
 *
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): ilk dersin bedava olması, kartsız giriş vaadi, günlük mesaj ve aylık
 * fotoğraf sayaçları ve paket kilitleri kalktı. Paketler kredisiyle anlatılır (`free-tier-copy.ts`, sayılar
 * `config.ts`); karşılama çağrısı `WELCOME_CTA`. Öğrenciye dönük yeni cümlelerde "yapay zekâ" / "AI" yazılmaz.
 */

export const HERO = {
  /** Başlığın iki parçası: ikincisi ışıklı yazılır. Alt cümle seçili sekmeden gelir (`landing-showcase.ts`). */
  titleLead: "Notunu yükle,",
  titleAccent: "sınava hazır bir yol çıksın.",
} as const;

/** Bölüm başlıkları: her bölümde tek başlık, en çok tek cümle. */
export const HOME_COPY = {
  duel: {
    title: "Aynı not, iki ayrı sonuç",
    lead: "Genel bir yapay zekâ botuna da sorabilirsin. Fark, sınav haftasında ortaya çıkar.",
    us: "Cortex Plus",
    them: "Genel yapay zekâ botları",
    /** Faz 9 (20 Kasım 2026): akordeonun altındaki tek bağlantı (tam tablo Özellikler sayfasında). */
    more: "Tüm özellikleri karşılaştır",
  },
  plans: {
    title: "Kredinle başla, sınav döneminde büyüt",
    /** Ücretsiz başlangıç kartının rozeti. */
    welcomeBadge: WELCOME_GIFT,
    welcomeLede: WELCOME_GIFT_SENTENCE,
    weekLede: "Sınava bir hafta mı kaldı? Tek ödeme, abonelik açılmaz.",
    plusLede: "Her ay yenilenen Paket Kredisi; düzenli çalışan için.",
    sigmaLede: "Çok yoğun çalışanlar için en yüksek Paket Kredisi.",
    /** Paket kartlarının altındaki not: iki havuz ve harcama sırası. */
    pools: CREDIT_POOLS_SENTENCE,
    /** Kilit yok cümlesi. */
    noLock: NO_FEATURE_LOCK_SENTENCE,
    compareLink: "Tüm paketleri karşılaştır",
  },
} as const;

/**
 * Kahramanın altındaki TEK satır (Faz 9, 20 Kasım 2026). İki gerçek bugün doğru: doğrulanmış hesaba bir kez 25 Kredi
 * Hediye, paket bazlı özellik kilidi yok. Notu olmayan öğrencinin yolu (hazır müfredat) ve örnek ders aynı satırda
 * bağlantı. Kabul edilen türler birinci adımın bırakma alanında yazılı (`JOURNEY_FILE.dropLine`).
 */
/**
 * P14 eki (`ui.v2.tanitim`, 18 Aralık 2026): ilk ekranda fotoğraftan soru çözümü ve "Tahtada anlat" tek cümleyle. İkisi de
 * bugün çalışıyor (Soru Çöz ve öğretmenin tahtası); bedelleri kredi tablosunda.
 */
export const HERO_SOLVE_LINE = "Sorunun fotoğrafını çek, adım adım çözülsün; istersen öğretmenin tahtada çizerek anlatsın.";

export const HERO_FOOT = {
  // Tek satır (4 Aralık 2026): "Onaylı hesaba …" 820 px'te satırı ikiye kırıyordu; koşul plan kartında ve SSS'de yazılı.
  facts: [WELCOME_GIFT, "Her özellik kredinle açık"],
  noNotes: { lead: "Notun yoksa", label: "hazır müfredattan başla", href: "/mufredat" },
  sample: { label: "Örnek dersi incele", href: "/ornek" },
} as const;

/** Ücretsiz Başlangıç kartı: hediye ve kilit yok. */
export const WELCOME_PLAN_POINTS = [
  "Google ile ya da e-postanı onaylayınca bir kez",
  "Podcast'ten Canlı Sesli Öğretmen'e her özellik açık",
  "Açtığın içeriği tekrar açmak 0 Kredi",
] as const;

/** Sınav Haftası kartı. */
export const WEEK_PLAN_POINTS = [
  "Paket Kredisi 7 gün geçerli; dönem bitince sıfırlanır",
  "Tek ödeme; kendiliğinden yenilenmez",
  "Bütün özellikler açık",
] as const;

/** Plus kartı. */
export const PLUS_PLAN_POINTS = [
  "Paketi yenileyince Paket Kredin yeniden dolar",
  "Bütün özellikler açık",
  "Otomatik çekim yok; yenilemeyi sen seçersin",
] as const;

/** Sigma kartı. */
export const SIGMA_PLAN_POINTS = [
  "En yüksek Paket Kredisi",
  "Bütün özellikler açık",
  "Otomatik çekim yok; yenilemeyi sen seçersin",
] as const;

/**
 * Plan kartlarının altındaki tek güven satırı (Faz 9, 20 Kasım 2026). Üçü de bugün doğru: ders ve test notundaki
 * sayfalardan yazılır (kaynak sayı önceliği), `AUTO_RENEW_SUPPORTED = false`, ödeme PayTR iFrame'iyle alınır (kart
 * bilgisi bize gelmez). Simgeler `landing-page.tsx`te, sırayla.
 */
export const TRUST_LINE = ["Notuna sadık", "Otomatik yenileme yok", "PayTR ile güvenli ödeme"] as const;

export type FaqItem = { q: string; a: string; link?: { label: string; href: string } };

/** Yenileme sorusu: ana sayfanın ve fiyat sayfasının sık sorulanlarında aynı metin (27 Kasım 2026, GEO). */
export const RENEWAL_FAQ: FaqItem = {
  q: "Abonelik kendiliğinden yenilenir mi?",
  a: "Hayır, otomatik yenileme yok. Dönemin bitmesine 3 gün kala hatırlatırız; yenilemezsen Paket Kredin dönem sonunda sıfırlanır, Ek Kredin ve çalışmaların yerinde kalır.",
};

/**
 * Ana sayfanın sık sorulanları (Faz 9, 20 Kasım 2026, ürün sahibi: "beş soru, kısa ve samimi; gerisi Yardım Merkezi'nde").
 * Aynı dizi sayfada çizilir ve FAQPage yapılandırılmış verisine gider (`src/app/page.tsx`). Sayılar sabitlerden:
 * hediye (`WELCOME_GIFT_SENTENCE`), kilit yok (`NO_FEATURE_LOCK_SENTENCE`), veli linkinin süresi
 * (`PARENT_LINK_TTL_HOURS`), düğmenin adı (`PARENT_WHATSAPP_BUTTON`). Otomatik yenileme yok (`AUTO_RENEW_SUPPORTED`);
 * bitişten 3 gün önce hatırlatma bildirimi gider.
 */
export const FAQ: FaqItem[] = [
  {
    q: "Cortex Plus tam olarak ne yapıyor?",
    a: "Ders notunu ya da kitabını yüklüyorsun; içinden konular çıkarılır ve sınav tarihine göre bir çalışma yolu kurulur. Her konunun dersi, kartları, doğru/yanlışı ve konu testi senin notundan hazırlanır; podcast, çizimli video, sözlü ve yazılı deneme de aynı nottan çıkar.",
  },
  {
    q: "Ücretsiz neler yapabilirim?",
    a: `${WELCOME_GIFT_SENTENCE} ${NO_FEATURE_LOCK_SENTENCE} Her işin kaç kredi tuttuğu fiyat tablosunda yazılı; açtığın içeriği tekrar açmak 0 Kredi.`,
  },
  {
    q: "Ders notum yoksa kullanabilir miyim?",
    a: "Evet. Hazır müfredattan başlayabilirsin: MEB kazanımlarına ve ÖSYM kılavuzlarına dayalı, doğrulanmış konu anlatımları ve sorular hazır. İstersen kurulumda sınavını ve konularını yazarak da yolunu kurabilirsin.",
    link: { label: "Hazır müfredata göz at", href: "/mufredat" },
  },
  {
    q: "Kartım yok, velim nasıl ödeyebilir?",
    a: `Paket kartındaki “${PARENT_WHATSAPP_BUTTON.replace(/^\S+\s/, "")}” düğmesiyle planını veline gönder. Velin hesap açmadan ve şifre girmeden linki açıp PayTR ile öder; link ${PARENT_LINK_TTL_HOURS} saat geçerli ve paket senin hesabına tanımlanır.`,
  },
  RENEWAL_FAQ,
];

/** Sık sorulanların altındaki tek bağlantı: bütün sorular Yardım sayfasında. */
export const FAQ_MORE = { label: "Tüm sorular için Yardım Merkezi", href: "/yardim" } as const;
