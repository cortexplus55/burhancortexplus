import Link from "next/link";
import { ArrowRight, BookCheck, Check, Flame, Gift, RefreshCwOff, ShieldCheck, Sparkles, Timer, type LucideIcon } from "lucide-react";
import { CortexLogoReveal } from "@/components/brand/cortex-logo-reveal";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { AudienceHero } from "@/components/landing/audience-hero";
import { ReferralCapture } from "@/components/landing/referral-capture";
import { LandingDuel } from "@/components/landing/landing-duel";
import { TestimonialsSection } from "@/components/landing/testimonials-section";
import type { PublicTestimonial } from "@/lib/feedback/testimonials";
import { CreditCostTable, CreditTableLink } from "@/components/marketing/credit-cost-table";
import {
  FAQ,
  FAQ_MORE,
  HOME_COPY,
  PLUS_PLAN_POINTS,
  SIGMA_PLAN_POINTS,
  TRUST_LINE,
  WEEK_PLAN_POINTS,
  WELCOME_PLAN_POINTS,
} from "@/lib/marketing/landing-content";
import { TOPUP_OFFER_LINE, WELCOME_PLAN_LABEL, planOfferLabel } from "@/lib/billing/free-tier-copy";
import { PLAN_CREDIT_GRANTS, WELCOME_CREDITS, WELCOME_CTA, creditLabel, type PlanCreditGrant } from "@/lib/credits/config";
import type { PlusPrices } from "@/lib/billing/plan-prices";
import "@/styles/landing.css";
import "@/styles/home-cinema.css";
import "@/styles/home-farklar.css";

/** Canlı fiyatlar (kuruş, `plans` tablosundan); okunamayan paket `config.ts` liste fiyatıyla yazılır. */
export type LandingPrices = PlusPrices & { sigmaMonthly?: number | null };

/** Güven satırının simgeleri, `TRUST_LINE` sırasıyla: nota sadakat, yenileme yok, güvenli ödeme. */
const TRUST_ICONS: readonly LucideIcon[] = [BookCheck, RefreshCwOff, ShieldCheck];

type PlanCard = {
  grant: PlanCreditGrant;
  kurus: number | null | undefined;
  lede: string;
  points: readonly string[];
  cta: string;
  icon: LucideIcon;
  tone: "week" | "plus" | "sigma";
};

/** Paket etiketi canlı fiyatla: "Plus (₺599 / ay · 600 Kredi)". */
function liveLabel(grant: PlanCreditGrant, kurus: number | null | undefined): string {
  return typeof kurus === "number" && kurus > 0 ? planOfferLabel(grant, Math.round(kurus / 100)) : planOfferLabel(grant);
}

function grant(slug: string): PlanCreditGrant {
  return PLAN_CREDIT_GRANTS.find((plan) => plan.slug === slug)!;
}


/**
 * Ana sayfa. 11 Kasım 2026'da üç tur:
 *
 * Sabah (ürün sahibi: "uzun ve tekrarlı metin yığını olmasın; kısa ve net"): eski ara bölümler kalktı.
 * Akşam ("mavi zemin, mavi düğme klasik yapay zekâ sitesi gibi; yenilikçi, sinematik, fütüristik olsun"): palet
 * sıcak siyah, kâğıt beyazı ve logonun şeridi oldu.
 * Gece, kokpit (canlı denetim: aynı beş özellik sayfada üç kez anlatılıyor, sayfa 5.000 px): dört bölüm kaldı.
 *
 * 1. Kahraman + dört hedef kitle sekmesi + 7 adımlı canlı kokpit, tek ekranda (`AudienceHero`).
 * 2. "Aynı not, iki ayrı sonuç": altı başlıklı, sahneli tek akordeon (`LandingDuel`, `#farklar`; Faz 9, 20 Kasım 2026).
 * 3. Paketler ve güvenceler (Merkezi Kredi, 3 Aralık 2026): Ücretsiz Başlangıç (25 Kredi Hediye), Sınav Haftası, Plus,
 *    Sigma; Ek Kredi paketleri, "Hangi özellik kaç kredi?" tablosu ve tek güven satırı (`TRUST_LINE`).
 * 4. Sık sorulanlar (beş soru + Yardım Merkezi bağlantısı) ve son çağrı.
 *
 * Durağan kahraman sahnesi ve film şeridi kalktı: anlattıklarını kokpit canlı gösteriyor. Her bölümde tek başlık,
 * en çok tek cümle. Bütün cümleler `landing-content.ts`, `landing-showcase.ts`, `landing-journey.ts` ve
 * `advantage-content.ts`te; ekrandaki her söz bugün üründe çalışır. Fiyatlar veritabanından okunur. Hareket CSS
 * ile ve `prefers-reduced-motion`da durur.
 */
export function LandingPage({
  prices,
  testimonials = [],
  tanitim = false,
}: {
  prices: LandingPrices;
  /** Onaylı ve izni süren öğrenci yorumları (L-4); üçten azsa bölüm çizilmez. */
  testimonials?: readonly PublicTestimonial[];
  /** P14 (`ui.v2.tanitim`): ilk ekranda çözüm cümlesi; kredi tablosu yerine Fiyatlandırma'ya bağlantı. */
  tanitim?: boolean;
}) {
  // Merkezi Kredi (3 Aralık 2026): paket metni tek merkezden (`free-tier-copy.ts`, sayılar `config.ts`); adet vaadi yok.
  const copy = HOME_COPY.plans;
  const cards: PlanCard[] = [
    { grant: grant("plus-haftalik"), kurus: prices.plusWeekly, lede: copy.weekLede, points: WEEK_PLAN_POINTS, cta: "Sınav haftasını başlat", icon: Timer, tone: "week" },
    { grant: grant("plus-aylik"), kurus: prices.plusMonthly, lede: copy.plusLede, points: PLUS_PLAN_POINTS, cta: "Plus ile başla", icon: Sparkles, tone: "plus" },
    { grant: grant("sigma-aylik"), kurus: prices.sigmaMonthly, lede: copy.sigmaLede, points: SIGMA_PLAN_POINTS, cta: "Sigma ile başla", icon: Flame, tone: "sigma" },
  ];

  return (
    <div className="lp hm">
      {/* Paylaşım kartının QR'ı buraya gelir (`/?ref=<kod>`, L-3): kod kayda taşınsın diye sekme belleğine yazılır. */}
      <ReferralCapture />
      {/* Kahraman, sekmeler ve kokpit tek durumda: sekme kayıt bağlantısını ve turun bağlamını da değiştirir. */}
      <AudienceHero tanitim={tanitim} />

      <LandingDuel />

      <section id="planlar" className="hm-section lp-compare" aria-labelledby="lp-plans-title">
        <div className="lp-wrap" data-cinematic-reveal>
          <div className="hm-head">
            <h2 id="lp-plans-title" className="hm-h2">
              {copy.title}
            </h2>
          </div>
          {/*
            Merkezi Kredi (3 Aralık 2026): dört paket kredisiyle; başlık paketin tam etiketi (canlı fiyatla), büyük sayı
            Paket Kredisi. Altında Ek Kredi paketleri ve "Hangi özellik kaç kredi?" tablosu.
          */}
          <div className="lp-duo lp-quad" data-testid="home-plans">
            <article className="lp-duo-card">
              <div className="lp-duo-head">
                <h3 className="lp-plan-name">
                  <Gift className="h-4 w-4" aria-hidden /> {WELCOME_PLAN_LABEL}
                </h3>
              </div>
              <p className="lp-plan-price">{creditLabel(WELCOME_CREDITS)}</p>
              <p className="lp-plan-badge">{copy.welcomeBadge}</p>
              <p className="lp-duo-lede">{copy.welcomeLede}</p>
              <ul className="lp-duo-list">
                {WELCOME_PLAN_POINTS.map((point) => (
                  <li key={point}>
                    <Check className="lp-duo-icon lp-duo-icon--ok" aria-hidden />
                    {point}
                  </li>
                ))}
              </ul>
              <Link href="/kayit" className="lp-btn lp-btn--primary lp-btn--block">
                {WELCOME_CTA}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </article>

            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.grant.slug}
                  className={card.tone === "plus" ? "lp-duo-card lp-duo-card--plus" : card.tone === "week" ? "lp-duo-card lp-duo-card--week" : "lp-duo-card"}
                >
                  <div className="lp-duo-head">
                    <h3 className="lp-plan-name">
                      <Icon className="h-4 w-4" aria-hidden /> {liveLabel(card.grant, card.kurus)}
                    </h3>
                  </div>
                  <p className="lp-plan-price">{creditLabel(card.grant.credits)}</p>
                  <p className="lp-duo-lede">{card.lede}</p>
                  <ul className="lp-duo-list">
                    {card.points.map((point) => (
                      <li key={point}>
                        <Check className="lp-duo-icon lp-duo-icon--plus" aria-hidden />
                        {point}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/kayit?next=%2Fpay"
                    className={card.tone === "plus" ? "lp-btn lp-btn--plus lp-btn--block" : "lp-btn lp-btn--ghost lp-btn--block"}
                  >
                    {card.cta}
                  </Link>
                </article>
              );
            })}
          </div>

          <p className="lp-topup-line" data-testid="topup-line">
            {TOPUP_OFFER_LINE}
          </p>
          <p className="lp-plans-pools">
            {copy.pools} {copy.noLock}
          </p>

          {tanitim ? <CreditTableLink /> : <CreditCostTable id="lp-credit-table" />}

          {/* Faz 9 (20 Kasım 2026): üç paragraflık güvence listesi yerine tek satır, üç simgeli öğe. */}
          <ul className="lp-trustline" aria-label="Güvenceler" data-testid="trust-line">
            {TRUST_LINE.map((label, at) => {
              const Icon = TRUST_ICONS[at] ?? Check;
              return (
                <li key={label}>
                  <Icon className="lp-trustline-icon" aria-hidden />
                  {label}
                </li>
              );
            })}
          </ul>

          <p className="lp-plans-foot">
            <Link href="/fiyatlandirma" className="inline-flex items-center gap-1.5">
              {copy.compareLink}
              <CtaArrow />
            </Link>
          </p>
        </div>
      </section>

      {/* L-4 (11 Aralık 2026): yalnız onaylı ve izinli en az üç yorum varken; yoksa bölüm hiç yok. */}
      <TestimonialsSection testimonials={testimonials} />

      <section className="lp-section hm-closing" aria-labelledby="lp-faq-title">
        <div className="lp-wrap lp-faq-wrap" data-cinematic-reveal>
          <h2 id="lp-faq-title" className="hm-h2 hm-h2--left">
            Sık sorulanlar
          </h2>
          <div className="lp-faq" data-testid="home-faq">
            {FAQ.map((item) => (
              <details key={item.q} className="lp-faq-item">
                <summary>{item.q}</summary>
                <p className="lp-muted">{item.a}</p>
                {item.link ? (
                  <Link href={item.link.href} className="lp-faq-link">
                    {item.link.label}
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                ) : null}
              </details>
            ))}
          </div>
          <p className="lp-faq-more">
            <Link href={FAQ_MORE.href}>
              {FAQ_MORE.label}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </p>
        </div>
      </section>

      <section className="lp-final" aria-labelledby="lp-final-title">
        <div className="lp-horizon" aria-hidden />
        <div className="lp-wrap lp-final-inner">
          <CortexLogoReveal size={64} className="lp-final-mark" />
          <h2 id="lp-final-title" className="hm-h2 hm-h2--end">
            İlk dersin birkaç dakika uzağında
          </h2>
          <p className="lp-muted">Notunu yükle ya da hazır müfredattan başla; hesabını onaylayınca kredin hazır.</p>
          <Link href="/kayit" className="lp-btn lp-btn--primary hm-cta">
            {WELCOME_CTA}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>
    </div>
  );
}
