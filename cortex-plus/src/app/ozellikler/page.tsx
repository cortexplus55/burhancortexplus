import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { AdvantageComparison, AdvantageShowcase } from "@/components/marketing/advantage-sections";
import { ParityMarketingPage } from "@/components/parity/marketing";
import { Icon3D, type Icon3DName } from "@/components/ui/icon-3d";
import { CreditCostTable, CreditTableLink } from "@/components/marketing/credit-cost-table";
import { uiV2Static } from "@/lib/ui-v2/flags";
import {
  CREDIT_POOLS_SENTENCE,
  NO_FEATURE_LOCK_SENTENCE,
  PLAN_OFFER_LABELS,
  TOPUP_OFFER_LINE,
  WELCOME_GIFT_SENTENCE,
  WELCOME_PLAN_LABEL,
} from "@/lib/billing/free-tier-copy";
import { CREDIT_COSTS, WELCOME_CTA, creditLabel, type FeatureKey } from "@/lib/credits/config";
import { FREE_RESTUDY_BAND } from "@/lib/credits/price-table";
import "@/styles/landing.css";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { AnswerFaqSection } from "@/components/marketing/answer-faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { ANSWER_FAQ } from "@/lib/marketing/answer-faq";
import { PRODUCT_SUMMARY } from "@/lib/marketing/product-definition";
import {
  breadcrumbJsonLd,
  faqPageJsonLd,
  organizationJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from "@/lib/seo/structured-data";

const OZELLIKLER_DESCRIPTION =
  "Ders, podcast, video, kartlar, konu testi, yazılı deneme, sözlü sınav, yanlışlar defteri ve öğretmene soru — hepsi kendi notundan, her biri kredisiyle.";

// Kanonik adres ve sayfaya özel paylaşım bilgisi (20 Kasım 2026, Faz 3).
export const metadata = pageMetadata({
  title: "Özellikler",
  description: OZELLIKLER_DESCRIPTION,
  path: "/ozellikler",
});

/*
  19 Ekim 2026: sayfa "gelişmiş model", "çalışma planı ve günlük görevler", "her işlem öncesi kredi
  gösterilir" diyordu; üçü de yoktu. Her kart bugün çalışan bir araca karşılık gelir.

  Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): paket bazlı özellik kilidi yok; "Plus" etiketi kalktı. Her kartta işin
  kredisi yazar (`config.ts` `CREDIT_COSTS`, tek kaynak); 0 Kredi işler "0 Kredi" diye. Cümleler `free-tier-copy.ts`ten.
*/

type Feature = { icon: Icon3DName; title: string; body: string; feature?: FeatureKey; per?: string };

/** "5 Kredi", "2 Kredi / soru", "0 Kredi". */
function featureChip(item: Feature): string {
  return `${creditLabel(item.feature ? CREDIT_COSTS[item.feature] : 0)}${item.per ? ` / ${item.per}` : ""}`;
}

const GROUPS: { title: string; lead: string; items: Feature[] }[] = [
  {
    title: "Öğren",
    lead: "Bir konuyu sana uyan yoldan çalış.",
    items: [
      { icon: "ders", title: "Ders", body: "Kısa ekranlar, her ekranın sonunda bir soru, tablolar ve ezber kodları. Sınavda sorulacak yer turuncu.", feature: "lesson" },
      { icon: "podcast", title: "Podcast", body: "İki öğretmen konuyu konuşarak anlatır; beş farklı tür, sesi dahil.", feature: "podcast" },
      { icon: "video", title: "1 Dk Çizimli Video", body: "Bir dakikalık anlatım; kilit bilgi ekranda büyük yazılı.", feature: "sketch_video" },
      { icon: "kartlar", title: "Kartlar ve tekrar", body: "Zorlandığın kart önce gelir; aralıklı tekrarla unutmazsın.", feature: "flashcards" },
      { icon: "ogretmen", title: "Anlatarak öğren", body: "Konuyu kendi cümlelerinle anlat; atladığın noktalar ve kuramadığın bağlar tek tek önüne konur.", feature: "oral_exam" },
    ],
  },
  {
    title: "Pratik yap",
    lead: "Bildiğini sına, bilmediğini kaybetme.",
    items: [
      { icon: "konu-testi", title: "Konu testi", body: "Her şıkkın neden doğru ya da yanlış olduğu ayrı ayrı açıklanır.", feature: "quiz" },
      { icon: "dogru-yanlis", title: "Doğru / Yanlış", body: "Hızlı kontrol; yanlış cümlenin doğrusu yanında.", feature: "true_false" },
      { icon: "tekrar", title: "Yanlışlar defteri", body: "Testlerde yanlış yaptığın soru konusuyla deftere yazılır; her gün defterinden 10 soruluk tur, üst üste iki doğruyla çıkar.", feature: "mistake_review" },
      { icon: "denklem", title: "Soru Çözümü", body: "Sorunun fotoğrafını çek ya da yaz; adım adım çözüm ve her şıkkın açıklaması.", feature: "question_solve", per: "soru" },
    ],
  },
  {
    title: "Sınavı provala",
    lead: "Gerçek sınavdan önce kendini dene.",
    items: [
      { icon: "yazili", title: "Yazılı deneme", body: "Bütün konulardan, çoktan seçmeli ve açık uçlu. Açık uçlu cevabın, cevabından alıntıyla puanlanır. İstersen denemeyi yazdırıp kâğıda çözer, fotoğrafını çekersin.", feature: "written_exam" },
      { icon: "resmi-sinavlar", title: "Sınav Sabahı Kağıdı", body: "Formüller, sınav tuzakları ve en çok yanıldığın noktalar tek sayfada; yazdır ya da PDF olarak kaydet.", feature: "cram_sheet" },
      { icon: "sozlu", title: "Sözlü Sınav", body: "Sesli ya da yazılı cevapla; eksik bıraktığın yeri öğretmen bir kez sorar.", feature: "oral_exam" },
    ],
  },
  {
    title: "Yanında",
    lead: "Takıldığında ve motivasyon gerektiğinde.",
    items: [
      { icon: "bos-sohbet", title: "Öğretmene Sor", body: "Takıldığın yeri sor; cevap notuna dayanır ve hangi sayfadan geldiği yazar.", feature: "chat_message", per: "mesaj" },
      { icon: "ogretmen", title: "Canlı Sesli Öğretmen", body: "“Konuş”a bas; öğretmen seni dinler, sesli cevap verir, formülü tahtaya yazar.", feature: "live_voice_minute", per: "dk" },
      { icon: "yildiz", title: "Düello", body: "Aynı sorularla arkadaşına meydan oku.", feature: "duel" },
      { icon: "mufredat", title: "İlerleme", body: "Hazırlık puanı, sınav günü tahmini, bilgi eksikleri ve konu konu durum." },
      { icon: "seri", title: "Seri ve yıldızlar", body: "Günlük hedef, haftalık seri ve sıralama; istersen Ayarlar'dan gizlersin." },
    ],
  },
];

export default async function OzelliklerPage() {
  const tanitim = await uiV2Static("tanitim");
  return (
    <ParityMarketingPage variant="marketing">
      {/* Kurum, site, sayfa, gezinme yolu ve sık sorulanlar tek @graph içinde (27 Kasım 2026, GEO). */}
      <JsonLd
        data={[
          organizationJsonLd(),
          websiteJsonLd(),
          webPageJsonLd({
            name: "Özellikler",
            description: OZELLIKLER_DESCRIPTION,
            path: "/ozellikler",
            breadcrumb: true,
            about: "software",
          }),
          breadcrumbJsonLd([
            { name: "Cortex Plus", path: "/" },
            { name: "Özellikler", path: "/ozellikler" },
          ]),
          faqPageJsonLd(
            ANSWER_FAQ.map((item) => ({ question: item.q, answer: item.a })),
            "/ozellikler",
          ),
        ]}
      />
      <div className="lp">
        <section className="lp-hero" aria-labelledby="oz-title">
          <div className="lp-wrap">
            <p className="lp-eyebrow">Özellikler</p>
            <h1 id="oz-title" className="lp-hero-title">
              Her konu için birçok yol, hepsi kendi notundan
            </h1>
            {/* Ürünün tanımı (27 Kasım 2026, GEO): sayfanın ilk kelimeleri arasında, tek başına alıntılanabilir. */}
            <p className="lp-hero-lead" data-product-definition>
              {PRODUCT_SUMMARY}
            </p>
            <p className="lp-hero-lead">
              Aşağıdaki her şey bugün çalışıyor; her kartta işin kaç kredi tuttuğu yazılı. {WELCOME_GIFT_SENTENCE}{" "}
              {NO_FEATURE_LOCK_SENTENCE}
            </p>
            <div className="lp-cta-row">
              <Link href="/kayit" className="lp-btn lp-btn--primary">
                {WELCOME_CTA}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link href="/fiyatlandirma" className="lp-btn lp-btn--ghost">
                Paketleri karşılaştır
              </Link>
            </div>
          </div>
        </section>

        {GROUPS.map((group, index) => (
          <section
            key={group.title}
            className={index % 2 ? "lp-section lp-section--alt" : "lp-section"}
            aria-labelledby={`oz-${index}`}
          >
            <div className="lp-wrap">
              <p className="lp-kicker">{group.title}</p>
              <h2 id={`oz-${index}`} className="lp-h2">
                {group.lead}
              </h2>
              <div className="lp-features">
                {group.items.map((feature) => (
                  <article key={feature.title} className="lp-feature">
                    <Icon3D name={feature.icon} size={44} />
                    <div className="min-w-0">
                      <h3 className="lp-h3">
                        {feature.title}
                        <span className="lp-credit-chip">{featureChip(feature)}</span>
                      </h3>
                      <p className="lp-muted">{feature.body}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        ))}

        {/* 11 Kasım 2026: ana sayfa üç bölüme inince kanıt kartı ve tam karşılaştırma buraya taşındı (#farklar). */}
        <AdvantageShowcase />
        <AdvantageComparison />

        {/* Merkezi Kredi (3 Aralık 2026): paketler kredisiyle ve şeffaf tarife; tek kaynak `free-tier-copy.ts`, `config.ts`. */}
        <section className="lp-section" aria-labelledby="oz-plans" data-testid="oz-plan-copy">
          <div className="lp-wrap">
            <p className="lp-kicker">Paketler</p>
            <h2 id="oz-plans" className="lp-h2">
              Paketler ve krediler
            </h2>
            <ul className="lp-trust">
              {[WELCOME_PLAN_LABEL, ...PLAN_OFFER_LABELS].map((label) => (
                <li key={label}>
                  <Check className="lp-trust-icon" aria-hidden />
                  <div>
                    <h3 className="lp-h3">{label}</h3>
                  </div>
                </li>
              ))}
            </ul>
            <p className="lp-muted">
              {TOPUP_OFFER_LINE}. {CREDIT_POOLS_SENTENCE} {FREE_RESTUDY_BAND}.
            </p>
            {tanitim ? <CreditTableLink /> : <CreditCostTable id="oz-credit-table" />}
          </div>
        </section>

        {/* "Cevap önce" sık sorulanlar (27 Kasım 2026, GEO); aynı metin FAQPage yapılandırılmış verisine gider. */}
        <AnswerFaqSection id="oz-faq" title="Sık sorulanlar" items={ANSWER_FAQ} />

        <section className="lp-final" aria-labelledby="oz-final">
          <div className="lp-wrap lp-final-inner">
            <h2 id="oz-final" className="lp-h2">
              Notunla dene
            </h2>
            <p className="lp-muted">{WELCOME_GIFT_SENTENCE}</p>
            <Link href="/kayit" className="lp-btn lp-btn--primary">
              {WELCOME_CTA}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>
      </div>
    </ParityMarketingPage>
  );
}
