import {
  NO_FEATURE_LOCK_SENTENCE,
  REOPEN_AND_REFUND_SENTENCE,
  TOPUP_OFFER_LINE,
  WELCOME_GIFT_SENTENCE,
  WELCOME_PLAN_LABEL,
  listWithAnd,
  planOfferLabel,
} from "@/lib/billing/free-tier-copy";
import type { PublicPlanOffer } from "@/lib/billing/public-plan-offers";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";
import { storePeriodUnit } from "@/lib/billing/store-products";
import { formatTryWhole } from "@/lib/format";
import { sellerField } from "@/lib/legal/seller";
import { EXAM_LANDING_LIST } from "@/lib/marketing/exam-landings";
import { PRODUCT_AUDIENCE, PRODUCT_DEFINITION } from "@/lib/marketing/product-definition";
import { absoluteUrl, SITE_NAME } from "@/lib/seo/page-metadata";
import { PUBLIC_PAGES } from "@/lib/seo/public-pages";

/*
  `/llms.txt` (27 Kasım 2026, GEO): yapay zekâ aramalarının siteyi tek dosyadan tanıması için sade Markdown. Tanım ve hedef
  kitle `product-definition.ts`'ten, özellikler bugün çalışan işlerden, paket adları ve kredileri `config.ts`'ten
  (`PLAN_CREDIT_GRANTS`), fiyatlar `plans` tablosundan (canlı; okunamazsa fiyat yazılmaz, fiyat sayfasına gönderilir),
  sayfa listesi `PUBLIC_PAGES`'ten. Saf: aynı girdi aynı metni verir (bekçi `geo-ai-search.test.ts`).

  Merkezi Kredi (3 Aralık 2026): paket bazlı özellik kilidi yok; paketler fiyat ve kredisiyle yazılır (`planOfferLabel`).
  Web'deki abonelik kendiliğinden yenilenmez (`AUTO_RENEW_SUPPORTED = false`, PayTR); cümle o kural değişince değişir.
*/

/** Bugün herkese açık altı temel iş; hepsi kredisi yeten herkese açık. */
export const CORE_FEATURES: readonly string[] = [
  "Notundan ders: PDF, slayt, Word ya da defter fotoğrafından konu konu kısa ekranlı ders; her ekranın sonunda bir soru, formül ve sınav ipucu kutuları.",
  "Sınav tarihine göre çalışma yolu: konular sırayla ders, konu testi ve kartlarla ilerler; testte zorlandığın konuya odaklı pratik eklenir.",
  "Konu testi ve doğru/yanlış: her şıkkın neden doğru ya da yanlış olduğu açıklanır; sorular yazıldıktan sonra ikinci bir yapay zekâ kontrolünden ve kod denetiminden geçer.",
  "Kartlar, aralıklı tekrar ve yanlışlar defteri: yanlış yaptığın sorular 1, 3, 7 ve 14 gün sonra yeniden sorulur.",
  "Yazılı öğretmen, canlı sesli öğretmen ve fotoğraftan soru çözümü: takıldığın yeri yazarak sorarsın, cevap notuna dayanır; canlı sesli derste öğretmen sesli cevap verir ve formülü tahtaya yazar; sorunun fotoğrafından adım adım çözüm gelir.",
  `${listWithAnd(["Podcast", "çizimli video", "sözlü sınav", "yazılı deneme", "sınav sabahı kâğıdı"])}: konuyu dinleyerek, izleyerek ve sınav provasıyla çalışırsın. ${NO_FEATURE_LOCK_SENTENCE}`,
];

/** Paket satırları: hoş geldin hediyesi, abonelikler (canlı fiyat ve kredi), Ek Kredi, 0 Kredi ve iade. */
export function packageLines(offers: readonly PublicPlanOffer[]): string[] {
  const lines = [`- ${WELCOME_PLAN_LABEL}: ${WELCOME_GIFT_SENTENCE}`];
  for (const offer of offers) {
    const grant = PLAN_CREDIT_GRANTS.find((plan) => plan.slug === offer.slug);
    if (grant) {
      lines.push(`- ${planOfferLabel(grant, Math.round(offer.priceKurus / 100))}`);
      continue;
    }
    const days = offer.period === "weekly" ? `${offer.periodDays} gün` : storePeriodUnit(offer.period);
    lines.push(`- ${offer.label}: ${formatTryWhole(offer.priceKurus)} / ${days}`);
  }
  // Ek Kredi satırı fiyat taşır: abonelik fiyatları okunamadıysa o da yazılmaz.
  if (offers.length) lines.push(`- ${TOPUP_OFFER_LINE}`);
  lines.push(`- ${REOPEN_AND_REFUND_SENTENCE}`);
  return lines;
}

export function buildLlmsTxt(offers: readonly PublicPlanOffer[]): string {
  const pricingUrl = absoluteUrl("/fiyatlandirma");
  const paid = offers.length
    ? "Fiyatlar KDV dahildir; web'den alınan abonelik kendiliğinden yenilenmez."
    : `Ücretli paketler (Sınav Haftası, Plus, Sigma) ve güncel fiyatları: ${pricingUrl}`;
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${PRODUCT_DEFINITION} ${PRODUCT_AUDIENCE}`,
    "",
    // Tam sürüm (27 Kasım 2026): bütün sınavlar, dersler, rehberler, özellikler ve paketler tek dosyada.
    `Bütün sınavlar, dersler, rehberler ve paketler tek dosyada: [llms-full.txt](${absoluteUrl("/llms-full.txt")})`,
    "",
    "## Kimler için",
    "",
    "- Ortaokul ve LGS (sorular 4 şıklı)",
    "- Lise ve YKS: TYT, AYT (sorular 5 şıklı)",
    "- Üniversite vize ve finalleri",
    "- KPSS, ALES, DGS, YDS, TUS ve DUS",
    "- Notu olmayan öğrenci MEB ve ÖSYM belgelerinden çıkarılan resmî müfredattan başlar.",
    "",
    "## Sınavlara göre hazırlık",
    "",
    ...EXAM_LANDING_LIST.map((landing) => `- [${landing.navLabel}](${absoluteUrl(landing.path)}): ${landing.definition[0]}`),
    "",
    "## Temel özellikler",
    "",
    ...CORE_FEATURES.map((feature) => `- ${feature}`),
    "",
    "## Paketler",
    "",
    ...packageLines(offers),
    "",
    paid,
    "",
    "## Sayfalar",
    "",
    ...PUBLIC_PAGES.map((page) => `- [${page.title}](${absoluteUrl(page.path)}): ${page.note}`),
    "",
    "## İletişim",
    "",
    `- Destek: ${sellerField("email")}`,
    "",
  ];
  return lines.join("\n");
}
