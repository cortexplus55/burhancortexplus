// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PlusCountsInline, PlusMonth } from "@/components/marketing/plus-month";
import {
  PLAN_WORK,
  PLAN_WORK_BY_ID,
  PLUS_MONTH_CREDITS,
  PODCAST_WITH_AUDIO_CREDITS,
  TEMPO_PRESETS,
  mixCredits,
  mixShare,
  packageForMix,
  perDayKurus,
  tempoMix,
  workCount,
} from "@/lib/billing/plan-value";
import { NO_FEATURE_LOCK_SENTENCE, TOPUP_OFFER_LINE } from "@/lib/billing/free-tier-copy";
import { CREDIT_COSTS, PLAN_CREDIT_GRANTS, creditLabel } from "@/lib/credits/config";

/*
  20 Ekim 2026, ürün sahibi: "plus alan biri bütün bir plus hesabıyla neler yapabilir". Merkezi Kredi (3 Aralık 2026,
  Burhan'ın kararı) ile Plus'ın değeri adet vaadiyle ("ayda ~200 ders") değil kredisiyle anlatılır: paket ayda kaç
  Paket Kredisi verir, her iş kaç kredi tutar (tek kaynak `config.ts`), öğrencinin temposu ayda kaç kredi eder ve
  hangi paket ona uyar. Paket bazlı özellik kilidi yok: "Ücretsizde kapalı" rozeti ve ücretsiz–Plus karşılaştırması
  kalktı.
*/

afterEach(cleanup);

const plusGrant = PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "plus-aylik")!;
const sigmaGrant = PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "sigma-aylik")!;

describe("Plus ile bir ay: sayılar config.ts'ten", () => {
  it("Plus ayda 600 Kredi; her işin kredisi tarifeden", () => {
    expect(PLUS_MONTH_CREDITS).toBe(plusGrant.credits);
    expect(PLUS_MONTH_CREDITS).toBe(600);
    expect(Object.fromEntries(PLAN_WORK.map((work) => [work.id, work.credits]))).toEqual({
      lesson: CREDIT_COSTS.lesson,
      quiz: CREDIT_COSTS.quiz,
      cards: CREDIT_COSTS.flashcards,
      podcast: CREDIT_COSTS.podcast,
      oral: CREDIT_COSTS.oral_exam,
      written: CREDIT_COSTS.written_exam,
      photo: CREDIT_COSTS.question_solve,
      video: CREDIT_COSTS.sketch_video,
      chat: CREDIT_COSTS.chat_message,
    });
    // Podcast sesiyle tek fiyat.
    expect(PODCAST_WITH_AUDIO_CREDITS).toBe(CREDIT_COSTS.podcast);
    expect(workCount(PLUS_MONTH_CREDITS, PLAN_WORK_BY_ID.lesson)).toBe(Math.floor(600 / CREDIT_COSTS.lesson));
  });

  it("işlerde kilit alanı yok (paket bazlı kilit kalktı)", () => {
    for (const work of PLAN_WORK) {
      expect(work, work.id).not.toHaveProperty("plusOnly");
      expect(work, work.id).not.toHaveProperty("free");
    }
  });

  it("hazır tempolar gittikçe yoğunlaşır; uyan paket karışımın kredisinden", () => {
    const credits = TEMPO_PRESETS.map((preset) => mixCredits(tempoMix(preset.tempo)));
    expect([...credits].sort((a, b) => a - b)).toEqual(credits);
    // Düzenli çalışma Plus'a sığar; sınav ayı ve son sprint Sigma'yı gösterir.
    const fits = TEMPO_PRESETS.map((preset) => packageForMix(tempoMix(preset.tempo)));
    expect(fits.map((fit) => fit.slug)).toEqual(["plus-aylik", "sigma-aylik", "sigma-aylik"]);
    for (const fit of fits) expect(fit.extra).toBe(0);
    expect(mixShare(tempoMix(TEMPO_PRESETS[0]!.tempo))).toBeLessThanOrEqual(1);
    // Sigma da yetmeyince fark Ek Kredi olarak yazılır.
    const huge = packageForMix({ lesson: 1000 });
    expect(huge.slug).toBe("sigma-aylik");
    expect(huge.extra).toBe(1000 * CREDIT_COSTS.lesson - sigmaGrant.credits);
  });

  it("günlük fiyat", () => {
    expect(perDayKurus(59900)).toBe(1997);
  });
});

describe("ekranda", () => {
  it("tam bölüm: dokuz işin kredisi, paket kilidi yok, Ek Kredi satırı, ayını kur; adet vaadi yok", () => {
    const { container } = render(
      <PlusMonth
        variant="full"
        monthlyKurus={59900}
        primary={{ label: "Plus ile başla", href: "/kayit?next=%2Fpay" }}
        secondary={{ label: "Önce ücretsiz dene", href: "/kayit" }}
      />,
    );
    expect(container.querySelectorAll(".pm-tile")).toHaveLength(9);
    expect(container.querySelectorAll(".pm-lock")).toHaveLength(0);
    expect(container.textContent).toContain(creditLabel(PLUS_MONTH_CREDITS));
    expect(container.textContent).toContain(NO_FEATURE_LOCK_SENTENCE);
    expect(container.textContent).toContain(TOPUP_OFFER_LINE);
    expect(screen.getByText("Kendi ayını kur")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Plus ile başla/ }).getAttribute("href")).toBe("/kayit?next=%2Fpay");
    expect(container.textContent).toContain("Otomatik yenileme yok");
    expect(container.textContent).not.toMatch(/yıllık/i);
    expect(container.textContent).not.toMatch(/(?<!Cortex )Plus'ta|Plus'a özel|Kapalı|~\s?\d+ ders/);
  });

  it("ayını kur: hazır tempo seçilince ayda kaç kredi ettiği ve uyan paket yazılır", () => {
    render(<PlusMonth variant="full" monthlyKurus={null} primary={{ label: "Plus ile başla", href: "/pay" }} />);
    const preset = TEMPO_PRESETS.find((item) => item.id === "sinav-ayi")!;
    fireEvent.click(screen.getByRole("button", { name: preset.label }));
    const credits = mixCredits(tempoMix(preset.tempo));
    expect(screen.getByText(creditLabel(credits))).toBeTruthy();
    expect(screen.getByText(`Uyan paket: ${sigmaGrant.name} (${creditLabel(sigmaGrant.credits)}).`)).toBeTruthy();
  });

  it("kısa kart ve yükseltme kapısının satırı: kredi diliyle; fiyat okunamazsa günlük fiyat yok", () => {
    const { container } = render(
      <>
        <PlusMonth variant="compact" monthlyKurus={null} primary={{ label: "Plus'a geç", href: "/pay" }} />
        <PlusCountsInline />
      </>,
    );
    expect(screen.getByRole("link", { name: /Plus'a geç/ }).getAttribute("href")).toBe("/pay");
    expect(container.textContent).not.toContain("Günde ₺");
    expect(container.textContent).toContain(creditLabel(PLUS_MONTH_CREDITS));
    expect(container.textContent).not.toMatch(/~\s?\d+ ders|\d[\d.]* sohbet/);
  });
});

describe("nerede görünür", () => {
  it("misafir: ana sayfa sade; paketler kredisiyle kartlarda, tam bölüm ödeme sayfasında", () => {
    const landing = readFileSync("src/components/landing/landing-page.tsx", "utf8");
    expect(landing).not.toContain("<PlusMonth");
    // Merkezi Kredi (3 Aralık 2026): kart başlıkları config.ts'ten ("Plus (₺599 / ay · 600 Kredi)").
    expect(landing).toContain("planOfferLabel");
    expect(landing).toContain("<CreditCostTable");
    expect(readFileSync("src/lib/marketing/plan-copy.ts", "utf8")).not.toContain("planWorkEquivalent");
  });

  it("ana ekranda (öğretmen sohbeti), ödeme sayfasında ve kapıda yok (Merkezi Kredi)", () => {
    // 8 Kasım 2026, ürün sahibi: "orası öğretmenle konuşma alanı, Plus kartının orada ne işi var".
    const home = readFileSync("src/app/ogretmen/page.tsx", "utf8");
    expect(home).not.toContain("PlusMonth");
    // 3 Aralık 2026 (Merkezi Kredi): /pay paketleri kredi sayısıyla anlatır; "ayda ~N ders" adet vaadi yok.
    // Kapı tek pencere ("Yetersiz Kredi"): Plus'ın sayıları yazılmaz.
    const pay = readFileSync("src/app/pay/page.tsx", "utf8");
    expect(pay).not.toContain("PlusMonth");
    expect(pay).toContain('id="planlar"');
    const sheet = readFileSync("src/components/paywall/upgrade-sheet.tsx", "utf8");
    expect(sheet).not.toContain("PlusCountsInline");
    expect(sheet).toContain("<InsufficientCreditsDialog");
  });
});
