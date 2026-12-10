import localFont from "next/font/local";
import "./first-run-fonts.css";

/*
 * Yalnız ilk açılış akışında (6 Aralık 2026). Ürün sahibinin kararı: akış onaylanan tasarımın AYNISI olur, sitenin
 * yazı tipi kuralları burada geçerli değildir. Tasarımın dört yazı tipi: metin Plus Jakarta Sans, etiket IBM Plex
 * Mono, başlıktaki vurgu kelimesi italik Newsreader, "senin notun" kâğıdı el yazısı Caveat. Dördü de yalnız bu
 * akışın köküne bağlanır (`--font-fr-*`); uygulamanın geri kalanı `layout.tsx`'teki yazı tipleriyle kalır.
 *
 * 10 Aralık 2026 (PR-4B): değişkenler kökte de tanımlı (`layout.tsx`); mobil tema katmanı (`native-theme.css`,
 * yalnız `html.cx-native`) uygulamanın ekranlarında da bu yazı tiplerini kullanır. `preload: false`: web hiçbir
 * yazıda bu aileleri kullanmadığı için dosyaları hiç indirmez (yazı tipi dosyası ancak kullanılınca istenir).
 *
 * 10 Aralık 2026: dosyalar depoda (`fonts/`, Google Fonts'un latin ve latin-ext kesitleri, OFL lisanslı). Önce
 * `next/font/google` ile kurulum sırasında Google'dan indiriliyordu; Google CI ve Vercel sunucularına zaman zaman
 * uzantısız dosya adresi verdi ve yükleyici "Cannot read properties of null (reading '1')" ile derlemeyi düşürdü
 * (aynı gün beş kez, bir kez canlı yayında). Artık kurulum dışarıya bağlanmaz.
 *
 * Türkçe harfler iki kesite dağılır: ı latin'de, İ ğ ş latin-ext'te. Her yazı tipi iki aile olarak tanımlanır
 * (kesit başına bir; `unicode-range` Google'ınkiyle aynı), değişken ikisini sırayla zincirler (`first-run-fonts.css`):
 * tarayıcı her harfi kendi kesitinden çizer. Yedek ölçülü aile (`adjustFontFallback`) zincirin sonunda, latin-ext
 * ailesinde; latin ailesinde kapalı, yoksa latin'de olmayan harf yedek yazı tipiyle çizilirdi.
 */

/*
 * Harf aralıkları Google'ın latin ve latin-ext kesitlerininkiyle aynı. Yazı tipi yükleyicisi yalnız açık yazılmış
 * değer kabul eder (değişken adı derlemeyi düşürür), bu yüzden her tanımda tekrar yazılı.
 *   latin:     U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD
 *   latin-ext: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF
 */

/* Plus Jakarta Sans: Google'ın dosyası değişken, 400–700 tek dosyada. */
const jakartaLatin = localFont({
  src: [
    { path: "./fonts/jakarta-latin.woff2", weight: "400 700", style: "normal" },
  ],
  variable: "--font-fr-sans-l",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const jakartaExt = localFont({
  src: [
    {
      path: "./fonts/jakarta-latin-ext.woff2",
      weight: "400 700",
      style: "normal",
    },
  ],
  variable: "--font-fr-sans-x",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const plexMonoLatin = localFont({
  src: [
    { path: "./fonts/plex-mono-latin.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-fr-mono-l",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const plexMonoExt = localFont({
  src: [
    {
      path: "./fonts/plex-mono-latin-ext.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-fr-mono-x",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const newsreaderLatin = localFont({
  src: [
    {
      path: "./fonts/newsreader-italic-latin.woff2",
      weight: "500",
      style: "italic",
    },
  ],
  variable: "--font-fr-serif-l",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const newsreaderExt = localFont({
  src: [
    {
      path: "./fonts/newsreader-italic-latin-ext.woff2",
      weight: "500",
      style: "italic",
    },
  ],
  variable: "--font-fr-serif-x",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const caveatLatin = localFont({
  src: [{ path: "./fonts/caveat-latin.woff2", weight: "600", style: "normal" }],
  variable: "--font-fr-hand-l",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const caveatExt = localFont({
  src: [
    { path: "./fonts/caveat-latin-ext.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-fr-hand-x",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

/** `cx-fr-fonts`: dört zincir değişkeni (`--font-fr-sans` …) bu sınıfla tanımlanır (`first-run-fonts.css`). */
export const FIRST_RUN_FONT_CLASS = [
  "cx-fr-fonts",
  jakartaLatin.variable,
  jakartaExt.variable,
  plexMonoLatin.variable,
  plexMonoExt.variable,
  newsreaderLatin.variable,
  newsreaderExt.variable,
  caveatLatin.variable,
  caveatExt.variable,
].join(" ");
