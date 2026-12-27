import type { Metadata, Viewport } from "next";
import { Figtree, Geist, Geist_Mono, JetBrains_Mono } from "next/font/google";
import "./globals.css";
// KaTeX biçimi kök düzende değil (6 Kasım 2026): formül çizen bileşenler kendisi alır (`math-text.ts`,
// `MathText`, `RichBody`, `Markdown`, `ExamLessonBody*`, video tahtası); pazarlama sayfaları yüklemez.
// Premium tasarım sistemi (sınıflar; token kaynağı tokens.css).
import "@/styles/premium-design-system.css";
// Telefonda dokunma alanı tabanı 36 px (6 Kasım 2026 mobil denetimi): her sayfada geçerli tek kural.
import "@/styles/mobile-tap-targets.css";
// Mobil tema katmanı (10 Aralık 2026, PR-4B): bütün kuralları `html.cx-native` altında; web'de hiçbir şey değişmez.
import "@/styles/native-theme.css";
// Titanyum ana düğme (18 Aralık 2026, bayrak ui.v2.titanyum): kurallar yalnız bayrak kökünün altında (web); kapalıyken etkisiz.
import "@/styles/ui-v2-titanyum.css";
import "@/styles/studio-system.css";
import "@/styles/studio-core.css";
import "@/styles/studio-exams.css";
import "@/styles/studio-tools.css";
import "@/styles/studio-accounts.css";
import "@/styles/studio-viewport.css";
import { FIRST_RUN_FONT_CLASS } from "@/components/native/first-run/first-run-fonts";
import { PodcastContinuity } from "@/components/parity/podcast-continuity";
import { Providers } from "@/components/providers";
import { InAppBrowserBanner } from "@/components/layout/in-app-browser-banner";
import { SkipLink } from "@/components/layout/skip-link";
import { NativeBootstrap } from "@/components/native/native-bootstrap";
import { NATIVE_BOOT_SCRIPT } from "@/lib/platform/native-ua";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/seo/page-metadata";
import { logSchemaGaps } from "@/lib/admin/schema-probe";

const figtree = Figtree({
  variable: "--font-ui",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/*
 * Yazı tipleri: Figtree metin, JetBrains Mono küçük etiketler. Jersey 10 (piksel karşılama başlığı) 13 Kasım
 * 2026'da kalktı: tasarım sistemi v1 piksel yazıyı yasaklıyor (ürün sahibinin kararı 4). Caveat (el yazısı:
 * "hedef puan", "Ezber kodu") aynı gün ürün sahibinin kararıyla kalktı: "hedef puan" mono, ezber kodu metin
 * yazı tipinde. İkisi de Google Fonts, serbest lisans. Eşaralıklı etiketler daha önce sistemin kendi
 * yazı tipine (Windows'ta Consolas) düşüyordu; "hedef puan" Segoe Print idi (yalnız Windows).
 */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/*
 * Tırnaklı başlık yazısı (DM Serif Display) 6 Kasım 2026'da tümden kalktı: kök öğeye `--font-display`
 * değişkenini bağlıyor ve tokens.css'teki Figtree değerini eziyordu; /ornek, kayıt ve sohbet başlıkları
 * hâlâ tırnaklı görünüyordu (19 Ekim kararı). `--font-display` artık `--font-ui`.
 */

/** Fallback chain in CSS; body uses Figtree via `--font-ui`. */
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Başlık, açıklama ve adres tek kaynakta (`lib/seo/page-metadata.ts`, 20 Kasım 2026): kamu sayfaları aynı değerlerle
// kendi kanonik adresini ve paylaşım bilgisini yazar.
const siteTitle = SITE_TITLE;
const siteDescription = SITE_DESCRIPTION;

/**
 * Google Search Console HTML etiketiyle doğrulama (26 Kasım 2026). İki ad da okunur; değer yoksa etiket yazılmaz.
 * Alan adı mülkü DNS TXT kaydıyla doğrulanır (Squarespace Domains); etiket yalnız ek yol.
 */
const googleSiteVerification = (
  process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() ||
  process.env.GOOGLE_SITE_VERIFICATION?.trim() ||
  ""
);

export const metadata: Metadata = {
  title: {
    default: siteTitle,
    template: `%s | ${SITE_NAME}`,
  },
  description: siteDescription,
  metadataBase: new URL(SITE_URL),
  manifest: "/manifest.webmanifest",
  applicationName: "Cortex Plus",
  // Ana ekrandan açılınca tam ekran (28 Ekim 2026, /mobil-uygulama). Simge `apple-icon.png` (180 px, opak).
  appleWebApp: {
    capable: true,
    title: "Cortex Plus",
    statusBarStyle: "black-translucent",
  },
  other: {
    // Eski iOS sürümleri yalnız bu adı okuyor; Next 15 `mobile-web-app-capable` yazıyor.
    "apple-mobile-web-app-capable": "yes",
  },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: siteTitle,
    description: siteDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
  },
  ...(googleSiteVerification ? { verification: { google: googleSiteVerification } } : {}),
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0d0d" },
  ],
  // Klavye açılınca sayfa küçülsün (31 Ekim 2026, Paket J1 #6): sohbet, sözlü ve denemede alttaki düğmeler klavyenin
  // altında kalıyordu; `100dvh` tek başına Android Chrome'da klavyeyi saymıyor. iOS Safari bu ayarı yok sayar, odaktaki
  // alanı zaten görünür kaydırır.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  logSchemaGaps();
  return (
    <html lang="tr" suppressHydrationWarning>
      <body
        className={`${figtree.variable} ${geistSans.variable} ${geistMono.variable} ${jetbrainsMono.variable} ${FIRST_RUN_FONT_CLASS} min-h-screen antialiased bg-background text-foreground`}
      >
        {/*
          Mobil uygulama (26 Kasım 2026): React ve köprü yüklenmeden çalışan tek satır. Uygulamadaysa <html>e "cx-native"
          sınıfını yazar ve iOS'ta alt güvenli alan için görünüm alanına viewport-fit=cover ekler; tarayıcıda hiçbir şey
          yapmaz (native-ua.ts).
        */}
        <script dangerouslySetInnerHTML={{ __html: NATIVE_BOOT_SCRIPT }} />
        {/* Sayfanın ilk odaklanabilir öğesi: klavyeyle üst çubuğu ve menüyü atlayıp ana içeriğe geç (20 Kasım 2026). */}
        <SkipLink />
        <Providers>
          {/* Instagram / Facebook / TikTok / WhatsApp tarayıcısında "tarayıcıda aç" şeridi (31 Ekim 2026). */}
          <InAppBrowserBanner />
          {/* Mobil uygulamanın açılışı, geri tuşu, bildirim dinleyicileri ve "Bağlantı koptu" çubuğu; web'de boş. */}
          <NativeBootstrap />
          <PodcastContinuity>{children}</PodcastContinuity>
        </Providers>
      </body>
    </html>
  );
}
