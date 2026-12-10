import { Caveat, IBM_Plex_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";

/*
 * Yalnız ilk açılış akışında (6 Aralık 2026). Ürün sahibinin kararı: akış onaylanan tasarımın AYNISI olur, sitenin
 * yazı tipi kuralları burada geçerli değildir. Tasarımın dört yazı tipi: metin Plus Jakarta Sans, etiket IBM Plex
 * Mono, başlıktaki vurgu kelimesi italik Newsreader, "senin notun" kâğıdı el yazısı Caveat. Dördü de yalnız bu
 * akışın köküne bağlanır (`--font-fr-*`); uygulamanın geri kalanı `layout.tsx`'teki yazı tipleriyle kalır.
 * Türkçe harfler için latin-ext.
 *
 * 10 Aralık 2026 (PR-4B): değişkenler kökte de tanımlı (`layout.tsx`); mobil tema katmanı (`native-theme.css`,
 * yalnız `html.cx-native`) uygulamanın ekranlarında da bu yazı tiplerini kullanır. `preload: false`: web hiçbir
 * yazıda bu aileleri kullanmadığı için dosyaları hiç indirmez (yazı tipi dosyası ancak kullanılınca istenir).
 */
const sans = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fr-sans",
  display: "swap",
  preload: false,
});

const mono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["500"],
  variable: "--font-fr-mono",
  display: "swap",
  preload: false,
});

const serif = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  weight: ["500"],
  variable: "--font-fr-serif",
  display: "swap",
  preload: false,
});

const hand = Caveat({
  subsets: ["latin", "latin-ext"],
  weight: ["600"],
  variable: "--font-fr-hand",
  display: "swap",
  preload: false,
});

export const FIRST_RUN_FONT_CLASS = `${sans.variable} ${mono.variable} ${serif.variable} ${hand.variable}`;
