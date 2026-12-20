import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { cspHeaderName, cspHeaderValue } from "./src/lib/security/csp";

/**
 * CSP zorunlu mu, yalnızca rapor mu.
 *
 * 14 Eylül 2026'da rapor kipinde başladı. 4 Aralık 2026 (güvenlik denetimi): son üç günün canlı ihlal raporlarında
 * kendi akışlarımızdan (ödeme iframe'i, giriş, ses, formüller, ölçüm) hiç ihlal yok; tek rapor Instagram'ın uygulama
 * içi tarayıcısının sayfaya eklediği Facebook betiği (engellenmesi doğru). Zorunlu kipe geçildi; `report-uri` açık
 * kalır, yeni bir ihlal yine `/api/csp-report` günlüğüne düşer. Geri almak tek satır: `true`.
 */
const REPORT_ONLY = false;

/**
 * HSTS: tarayıcı iki yıl boyunca siteye yalnız HTTPS ile gider. Vercel üretim alan adında aynı değeri kendisi de
 * gönderiyor; burada açıkça yazılı (önizleme ve başka alan adları da kapsansın). `includeSubDomains`: alt alan
 * adlarından yalnız `www` (Vercel, HTTPS) web sunuyor, `send` yalnız e-posta kaydı (4 Aralık 2026'da DNS'ten
 * bakıldı). `preload` yok: tarayıcı ön yükleme listesine girmek geri alınması zor bir karar.
 */
const HSTS = "max-age=63072000; includeSubDomains";

const nextConfig: NextConfig = {
  /*
    Playwright baseURL `127.0.0.1` kullanıyor; Next varsayılanı `localhost`.
    İkisi eşleşmeyince dev sunucu cross-origin uyarısı basıyordu.
  */
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: {
    /*
      "Anında eskisi, arkada tazele" (4 Aralık 2026, ürün sahibinin kararı). Ölçüm: daha önce açılmış bir ekrana dönmek
      bile 1,1–1,9 sn sürüyordu (her dokunuşta sayfa sunucuda baştan çiziliyordu). Açılan ekranlar 5 dakika cihazda
      saklanır ve anında gösterilir; kabuk (`renderId`, `route-freshness.ts`) önbellekten gelen çizimi arkada
      sunucudan yeniler, yeni veri ~1 sn içinde yerine geçer.
    */
    staleTimes: { dynamic: 300 },
  },
  async redirects() {
    return [
      {
        source: "/hakkinda",
        destination: "/hakkimizda",
        permanent: true,
      },
      // Eski kısa adresler. Misafir, hedefin korumasında `/giris?next=` görür.
      { source: "/sor", destination: "/soru-coz", permanent: false },
      { source: "/chat", destination: "/ogretmen", permanent: false },
      { source: "/podcast", destination: "/studio/podcast", permanent: false },
      // 19 Ekim 2026: okul lisansı ve okul raporu satan sayfa emekli — ürün öğrenci-only, ikisi de yoktu.
      { source: "/yaratici-program", destination: "/iletisim", permanent: true },
      // 20 Ekim 2026: okul sayfası hazırlıkların altında; kısa adres 404 veriyordu.
      { source: "/okulum", destination: "/deneme-sinavlari/okulum", permanent: true },
      { source: "/fiyatlar", destination: "/fiyatlandirma", permanent: true },
      // 6 Kasım 2026: kaynak hatası ekranları bir dönem bu adrese gidiyordu (404).
      { source: "/belgeler", destination: "/dokumanlar", permanent: true },
      /*
        6 Kasım 2026: yalnız `redirect()` çağıran sayfa dosyaları buraya taşındı (sorgu işlemiyor, oturum
        bakmıyorlardı). Yönlendirme middleware'den önce çalışır: misafir hedefin korumasında `/giris?next=<hedef>`
        görür (önceden `next` emekli adresi taşıyordu). Sorgu dizesi hedefe aynen geçer.
        - `/calisma-plani`: "Çalış" ekranı 3 Ekim 2026'da kalktı; her hazırlığın yolu Sınavlar'da.
        - `/uygulamalar`: Uygulamalar bölümü kalktı, yerine Araçlar.
        - `/paketler`: ödeme `/pay` ile birleşti. `/dashboard`: ev `/ogretmen`.
        - `/sinav-hazirligi/app`: eski middleware rotası. `/limitler`: `/krediler` sayfasının birebir kopyasıydı.
      */
      { source: "/calisma-plani", destination: "/deneme-sinavlari", permanent: true },
      { source: "/uygulamalar", destination: "/araclar", permanent: true },
      { source: "/paketler", destination: "/pay", permanent: true },
      { source: "/dashboard", destination: "/ogretmen", permanent: true },
      { source: "/sinav-hazirligi/app", destination: "/deneme-sinavlari", permanent: true },
      { source: "/limitler", destination: "/krediler", permanent: true },
      // 26 Kasım 2026 (canlı denetim): eski adres ayrı bir sayfa olarak aynı metni 200 ile veriyordu (kanonik etiketli).
      // Artık kalıcı yönlendirme (308): mağaza listeleri ve paylaşılan bağlantılar tek adrese düşer.
      { source: "/kullanim-sartlari", destination: "/kullanim-kosullari", permanent: true },
    ];
  },
  /*
    Yerel ikili taşıyan paketler webpack'e girmemeli.

    `@napi-rs/canvas` bir `.node` dosyası yüklüyor ve webpack onu ayrıştırmaya
    çalışıp derlemeyi düşürüyordu ("Unexpected character"). Dışarıda
    bırakılınca çalışma anında `require` ediliyor. `outputFileTracingIncludes`
    zaten ikiliyi dağıtıma kopyalıyor.
  */
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "heic-convert", "heic-decode", "libheif-js", "opusscript", "ws"],
  // Düğüm sayfası sunucuda yalnız "resume" okur; belge işleme ikilileri (canvas/pdfjs/heic) tembel yüklenir ve
  // bu sayfada hiç çağrılmaz. İzlemeye girerse Vercel işlev boyutunu aşıp önizlemeyi düşürüyor.
  outputFileTracingExcludes: {
    "/deneme-sinavlari/[prepId]/dugum/[nodeId]": [
      "./node_modules/@napi-rs/**/*",
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/heic-convert/**/*",
      "./node_modules/heic-decode/**/*",
      "./node_modules/libheif-js/**/*",
    ],
  },
  outputFileTracingIncludes: {
    "/api/tutor/realtime-session/turn": ["./node_modules/opusscript/**/*"],
    "/api/tutor/realtime-session/listen": ["./node_modules/opusscript/**/*"],
    // Resmî müfredat kayıt defteri çalışma anında fs ile okunur (src/lib/curriculum/registry.ts).
    "/**": ["./src/lib/curriculum/registry.json"],
    "/api/documents/process": [
      "./node_modules/pdfjs-dist/wasm/**",
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./node_modules/pdfjs-dist/cmaps/**",
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
      "./node_modules/heic-convert/**/*",
      "./node_modules/heic-decode/**/*",
      "./node_modules/libheif-js/**/*",
    ],
    "/api/documents/preflight": [
      "./node_modules/pdfjs-dist/wasm/**",
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./node_modules/pdfjs-dist/cmaps/**",
      "./node_modules/pdfjs-dist/**/*",
    ],
    "/api/ai/chat": [
      "./node_modules/pdfjs-dist/wasm/**",
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./node_modules/pdfjs-dist/cmaps/**",
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
  },
  /*
    `/.well-known/assetlinks.json` bir uç noktadan geliyor.

    Android TWA açılırken bu adresi okuyup uygulamanın imza parmak izini
    arıyor; bulamazsa uygulamayı adres çubuğuyla gösteriyor. Dosya statik
    değil çünkü parmak izi Play tarafında üretiliyor ve değişebiliyor —
    gerekçe `src/app/api/assetlinks/route.ts` içinde.

    Nokta ile başlayan bir klasör App Router'da yol olmuyor, o yüzden
    yönlendirme.
  */
  async rewrites() {
    return [
      {
        source: "/.well-known/assetlinks.json",
        destination: "/api/assetlinks",
      },
      // iOS Universal Links (4 Aralık 2026): uzantısız, yönlendirmesiz; Team ID `APPLE_TEAM_ID`.
      {
        source: "/.well-known/apple-app-site-association",
        destination: "/api/apple-app-site-association",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: HSTS },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            /*
              Mikrofon kendi sitemize açık.

              Eskiden `microphone=()` yazıyordu; bu "hiçbir siteye izin verme"
              demek ve kendi sitemizi de kapsıyor. Sonuç: yazı kutusundaki
              mikrofon düğmesi ve Sözlü stüdyosu tarayıcı iznini hiç
              sormadan reddediliyordu. Kullanıcı izin kutusunu görmediği için
              hata da almıyordu, düğme sadece çalışmıyordu.

              Kamera kapalı kalıyor: fotoğrafı `<input capture>` ile alıyoruz,
              o dosya seçici olduğu için bu başlıktan etkilenmiyor.
            */
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
          {
            /*
              İçerik Güvenlik Politikası — ZORUNLU (4 Aralık 2026'dan beri; gerekçe yukarıda `REPORT_ONLY`).

              Listeler koddan okunarak yazıldı (bkz. `lib/security/csp.ts`). İhlaller yine `/api/csp-report`'a
              bildirilir. Önizleme dağıtımında Vercel araç çubuğu (vercel.live) ayrıca izinli.
            */
            key: cspHeaderName(REPORT_ONLY),
            value: cspHeaderValue({
              allowEval: process.env.NODE_ENV !== "production",
              reportUri: "/api/csp-report",
              vercelPreviewTools: process.env.VERCEL_ENV === "preview",
            }),
          },
        ],
      },
    ];
  },
};

/*
  Sentry yalnızca adres girildiğinde devreye giriyor.

  Sarmalayıcı derleme adımına kaynak harita yükleme işi ekliyor. Adres yokken
  bunu hiç çalıştırmıyoruz ki derleme bugünküyle aynı hızda kalsın ve anahtar
  girilene kadar hiçbir davranış değişmesin.

  Kaynak haritalar (yani hata satırının okunabilir olması) ayrıca
  SENTRY_AUTH_TOKEN, SENTRY_ORG ve SENTRY_PROJECT ister. Onlar yoksa derleme
  yine başarılı oluyor, sadece hata izleri sıkıştırılmış görünüyor.
*/
const sentryDsn =
  process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN || "";

export default sentryDsn
  ? withSentryConfig(nextConfig, {
      silent: true,
      // Tarayıcı paketindeki tüm dosyaların haritasını yükle: hata satırı
      // "chunk-4f2a.js:1" değil, gerçek dosya adıyla görünsün.
      widenClientFileUpload: true,
      webpack: {
        // Sentry'nin kendi konsol çıktısını yayın paketinden çıkarıyor. Performans izlemesi hiçbir yerde açık değil
        // (istemci, sunucu ve kenarda `tracesSampleRate: 0`): ona ait kod da ayıklanır (4 Aralık 2026, ilk açılış
        // ağırlığı; hata yakalama aynen çalışır).
        treeshake: { removeDebugLogging: true, removeTracing: true },
        // Vercel'in cron izlemesini kendiliğinden bağlamasın; cron'umuz yok.
        automaticVercelMonitors: false,
      },
    })
  : nextConfig;
