import { Caveat, Newsreader } from "next/font/google";

/*
 * Yalnız ilk açılış akışında (6 Aralık 2026, ürün sahibinin onayladığı tasarım): başlıktaki vurgu kelimesi tırnaklı
 * italik (Newsreader), "senin notun" kâğıdı el yazısı (Caveat). İkisi de yalnız bu akışın köküne bağlanır
 * (`--font-fr-serif`, `--font-fr-hand`); uygulamanın geri kalanında Figtree ve JetBrains Mono kuralı aynen
 * (`layout.tsx`). Türkçe harfler için latin-ext.
 */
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

export const FIRST_RUN_FONT_CLASS = `${serif.variable} ${hand.variable}`;
