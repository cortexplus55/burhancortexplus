import { Caveat, IBM_Plex_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";

/*
 * Yalnız ilk açılış akışında (6 Aralık 2026). Ürün sahibinin kararı: akış onaylanan tasarımın AYNISI olur, sitenin
 * yazı tipi kuralları burada geçerli değildir. Tasarımın dört yazı tipi: metin Plus Jakarta Sans, etiket IBM Plex
 * Mono, başlıktaki vurgu kelimesi italik Newsreader, "senin notun" kâğıdı el yazısı Caveat. Dördü de yalnız bu
 * akışın köküne bağlanır (`--font-fr-*`); uygulamanın geri kalanı `layout.tsx`'teki yazı tipleriyle kalır.
 * Türkçe harfler için latin-ext.
 */
const sans = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fr-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["500"],
  variable: "--font-fr-mono",
  display: "swap",
});

const serif = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  weight: ["500"],
  variable: "--font-fr-serif",
  display: "swap",
});

const hand = Caveat({
  subsets: ["latin", "latin-ext"],
  weight: ["600"],
  variable: "--font-fr-hand",
  display: "swap",
});

export const FIRST_RUN_FONT_CLASS = `${sans.variable} ${mono.variable} ${serif.variable} ${hand.variable}`;
