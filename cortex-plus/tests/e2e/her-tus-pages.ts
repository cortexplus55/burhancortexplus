/*
  Her tuş kalite kapısı (L-9A, 11 Aralık 2026): taranan sayfaların TEK listesi. Bütün örnek ekranlar (`/e2e/*`) ve mobil
  galeri (`/e2e/mobil/<ekran>`). Yeni bir fikstür eklenince buraya da eklenir; bekçi (`her-tus-liste.test.ts`)
  `src/app/e2e` altındaki her sayfanın listede olduğunu tutar.
*/

/** `src/app/e2e/<ad>/page.tsx` sayfaları (parametresiz). */
export const FIXTURE_PAGES = [
  "/e2e/fotosentez",
  "/e2e/ana-ekran",
  "/e2e/ana-ekran?hazirlik=1",
  "/e2e/ayarlar",
  "/e2e/bekleme",
  "/e2e/bildirim-cani",
  "/e2e/canli-defter",
  "/e2e/deneme",
  "/e2e/deneme?ui=yeni&acik=1",
  "/e2e/deneme-inceleme",
  "/e2e/deneme-teklifi",
  "/e2e/ders-programi",
  "/e2e/ders-programi?durum=dolu",
  "/e2e/ders-mobil",
  "/e2e/ders-onsoz",
  "/e2e/duello",
  "/e2e/egitmene-sor",
  "/e2e/giris",
  "/e2e/gorsel-sahne",
  "/e2e/hakimiyet",
  "/e2e/hakimiyet-tyt",
  "/e2e/havuz-ders",
  "/e2e/hazirlik-sekmeler",
  // Soru çubuğuyla (uygulama kimliğinde görünür): yuvarlak, mikrofon ve alt çubuk birlikte taranır.
  "/e2e/hazirlik-sekmeler?sor=1",
  "/e2e/hazirsin",
  "/e2e/hizli-tarama",
  "/e2e/ic-ekran",
  "/e2e/ilerleme",
  "/e2e/ilk-adim",
  "/e2e/kamp",
  "/e2e/kirmizi-kalem",
  "/e2e/kurucu",
  "/e2e/kurulum",
  "/e2e/liste-suzgec",
  "/e2e/mobil-araclar?arac=anlat",
  "/e2e/mobil-hazirlik?ekran=konu",
  "/e2e/mobil-hesap?ekran=122",
  "/e2e/ana-ekran?ogretmen=v2&durum=sesli-defter&plan=plus&yuz=1&mobil=1",
  "/e2e/magaza",
  // Mağaza denemesi sunuluyorken (L-2): Plus kartında deneme sözü ve "3 gün ücretsiz dene".
  "/e2e/magaza?deneme=1",
  "/e2e/mufredat",
  "/e2e/odeme",
  "/e2e/ogretmen-karakteri",
  "/e2e/oyunlastirma",
  "/e2e/ozel-ders",
  "/e2e/paket-j",
  "/e2e/paketler",
  "/e2e/paketler?ui=odeme",
  "/e2e/paylasim",
  "/e2e/yorumlar",
  "/e2e/yorumlar?ekran=ogrenci",
  "/e2e/podcast-oynatici",
  // Mağaza görseli (L-7): ürünün ürettiği gerçek podcast bölümü.
  "/e2e/podcast-oynatici?ekran=vitrin",
  "/e2e/profil",
  "/e2e/quiz-kilit",
  "/e2e/resmi-kurulum",
  "/e2e/rozet",
  "/e2e/sadelestirme",
  "/e2e/sesli-ders",
  "/e2e/sesli-gorusme",
  "/e2e/sihirbaz",
  "/e2e/sik-secimi",
  "/e2e/sik-secimi?ui=sik",
  "/e2e/sinav-radyosu",
  // P7 (17 Aralık 2026): yön veren adım sonucu; eksik, tamam ve ölçümsüz.
  "/e2e/sonuc",
  "/e2e/sonuc?durum=tamam",
  "/e2e/sonuc?durum=olcumsuz",
  // K2 (17 Aralık 2026): kullanım sayfası, kilit rozetli kartlar, sade yükseltme penceresi, kredi yetmedi.
  "/e2e/kullanim",
  "/e2e/kullanim?plan=plus",
  "/e2e/kullanim?ekran=studyo",
  "/e2e/kullanim?ekran=pencere",
  "/e2e/kullanim?ekran=yetmedi",
  "/e2e/sinav-sabahi",
  "/e2e/sinav-sabahi?ekran=vitrin",
  "/e2e/sinif-paylas",
  "/e2e/sohbet-gecmisi",
  "/e2e/studyo",
  "/e2e/studyo?ui=tek",
  "/e2e/tahta",
  "/e2e/tahta?konu=newton",
  "/e2e/tahta?konu=fotosentez",
  "/e2e/tahta?konu=turev",
  "/e2e/tahta?konu=iklim",
  "/e2e/unite-kontrol",
  "/e2e/uygulama-kur",
] as const;

/** Parametreli fikstürlerin örnekleri. */
export const PARAM_PAGES = ["/e2e/gecis/bir", "/e2e/gecis/iki", "/e2e/gecis/uc"] as const;

/** `src/app/e2e/mobil/[ekran]/page.tsx` galerisi (`uret-<iş>`: `FLOW_JOBS`). */
export const GALLERY_PAGES = [
  "ana-ekran",
  "arti",
  "iskelet",
  "iskelet-pr5",
  "ogretmen",
  "ogretmen-bos",
  "profil",
  "profil-mobil",
  "sinavlar",
  "sinavlar-liste",
  "sinavlar-liste?sor=1",
  "uretim-podcast",
  "uretim-podcast-konular",
  "uretim-video",
  "uret-podcast",
  "uret-kartlar",
  "uret-test",
  "uret-dogru-yanlis",
  "uret-video",
  "uret-sozlu",
  "uret-yazili",
  "uret-anlat",
].map((screen) => `/e2e/mobil/${screen}`);

export const HER_TUS_PAGES: readonly string[] = [...FIXTURE_PAGES, ...PARAM_PAGES, ...GALLERY_PAGES];

/**
 * Tıklanmayan ama varlığı ve etkinliği denetlenen eylemler (ad kalıbı). Kısa ve gerekçeli: yıkıcı ya da kredi harcatan
 * işler fikstürde de gerçek uçlara benzeyen istek atar ve sayfanın durumunu geri dönülmez değiştirir.
 */
export const NO_CLICK_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /(^|\s)(sil|silme|kalıcı olarak sil|hepsini sil|kaldır)(\s|$|\b)/i, reason: "yıkıcı: kayıt siler" },
  { pattern: /çıkış yap|oturumu kapat/i, reason: "yıkıcı: oturumu kapatır" },
  { pattern: /satın al|ödemeye geç|öde\b|abone ol|paketi al|kredi al/i, reason: "harcatan: ödeme başlatır" },
  { pattern: /(^|\s)bitir(\s|$)|görüşmeyi bitir|sınavı bitir/i, reason: "yıkıcı: oturumu kapatır" },
  { pattern: /\b([1-9]\d*)\s*kredi\b/i, reason: "harcatan: kredi düşen eylem (0 Kredi değil)" },
];
