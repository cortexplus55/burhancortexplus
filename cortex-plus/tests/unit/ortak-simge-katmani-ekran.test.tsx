// @vitest-environment jsdom
/**
 * Ortak simge katmanı, ekran tarafı (1 Aralık 2026). Kütüphane testleri `ortak-simge-katmani.test.ts`'te.
 *
 * Her akademik yüzey metni tek bileşenden (`RichBody`, formül kartında `UnicodeFormulaText`) geçirir; o da tek
 * normalleştiriciyi (`academicSegments`) okur. Bu dosya iki şeyi tutar:
 *  1) Çizim: ders ekranı, görsel kartlar, kart destesi, test, Yanlışlar Defteri, yazılı deneme incelemesi, kırmızı
 *     kalem ve sınav sabahı kâğıdı (koyu + A4) sınırlayıcısız `v_0`, `F_{net}`, `H_2SO_4`, `x^2`, `\frac{a}{b}`
 *     yazılmış içerikte ekrana ham "_", "^", ters bölü ya da "$" basmaz; alt/üst simge KaTeX, `<sub>` ya da Unicode olur.
 *  2) Kaynak bekçisi: listedeki akademik yüzeyler ortak bileşeni içe aktarır ve alanları düz JSX metni olarak basmaz.
 * Örnekler fizik, kimya, matematik ve iktisattan; hiçbiri üretim koduna yazılmaz.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { ComparisonCarousel, ExamTrapCard, FormulaCard, MemoryHookCard } from "@/components/parity/lesson-visual-cards";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { FlashcardDeck } from "@/components/learning/flashcard-deck";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { MistakeRunner } from "@/components/parity/mistake-runner";
import { ExamWrittenReview } from "@/components/parity/exam-written-review";
import { RedPenSheet } from "@/components/parity/red-pen-sheet";
import { CramSheetView } from "@/components/parity/cram-sheet-view";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import type { LessonCarousel, LessonHook, LessonTrap, LessonV3 } from "@/lib/learning/lesson-v3";
import type { CramSheet } from "@/lib/learning/cram-sheet";

afterEach(() => cleanup());

/** Ekranda ham TeX kalıntısı: alt çizgi, şapka, ters bölü, dolar. */
function expectNoRawTex(el: Element) {
  const text = el.textContent ?? "";
  expect(text, text).not.toMatch(/[_^\\$]/);
}

/** Alt/üst simge gerçekten çizildi mi: KaTeX, okunur yedek (`sub`/`sup`) ya da Unicode alt/üst simge. */
function expectScripts(el: Element) {
  const rendered = el.querySelector(".katex, sub, sup, .cp-math-fallback");
  const unicode = /[₀-₉ₐ-ₜ⁰-⁹⁺⁻]/.test(el.textContent ?? "");
  expect(Boolean(rendered) || unicode, el.innerHTML).toBe(true);
}

describe("RichBody: ders bağımsız örnekler", () => {
  const samples = [
    // Fizik
    "İlk hız v_0 ve net kuvvet F_{net} ile ivme a = F_{net} / m olur.",
    "Atmosfer basıncı P_{atm} ve en büyük hız v_{max} birlikte yazılır.",
    // Kimya
    "Sülfürik asit H_2SO_4, kireç suyu Ca(OH)_2 ve sülfat iyonu SO_4^{2-}.",
    "Kalsiyum iyonu Ca^{2+} ile su H_2O tepkimeye girer.",
    // Matematik
    "Çember denklemi x^2 + y^2 = r^2 ve dizinin terimi a_{n+1}.",
    "Oran \\frac{a}{b} ve kök \\sqrt{x} sınırlayıcısız yazıldı.",
    // İktisat
    "Talep Q_d ile arz Q_s eşitlenir; esneklik \\frac{\\Delta Q}{\\Delta P} olarak hesaplanır.",
  ];

  for (const sample of samples) {
    it(sample, () => {
      const { container } = render(
        <p>
          <RichBody text={sample} inline />
        </p>,
      );
      expectNoRawTex(container);
      expectScripts(container);
    });
  }

  it("inline: blok formül paragrafın içinde span olur (geçersiz iç içe öğe yok)", () => {
    const { container } = render(
      <p>
        <RichBody text={"Formül: $$E_k = \\frac{1}{2} m v^2$$ olur."} inline />
      </p>,
    );
    expect(container.querySelector("p div")).toBeNull();
    expectNoRawTex(container);
  });

  it("çözülemeyen TeX okunur yedeğe düşer, kırmızı ham hata basılmaz", () => {
    const { container } = render(<RichBody text={"Bozuk: $\\frac{a}{$ ve $\\unknowncmd{x}_2$"} inline />);
    expect(container.textContent).not.toMatch(/\\/);
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("negatif: programlama bağlamı, adres ve dosya adı olduğu gibi kalır", () => {
    const text = "Python'da user_name değişkeni ve https://ornek.com/a_b adresi.";
    const { container } = render(<RichBody text={text} inline />);
    expect(container.textContent).toBe(text);
  });

  it("formül kartı (UnicodeFormulaText) sınırlayıcısız alt simgeyi çizer", () => {
    const { container } = render(<UnicodeFormulaText text="P_{atm} = 101,3 kPa" />);
    expectNoRawTex(container);
    expectScripts(container);
  });
});

describe("ders kartları", () => {
  it("formül kartı: başlık, simge listesi ve not", () => {
    const { container } = render(
      <FormulaCard
        formula={{
          title: "Newton'un ikinci yasası F_{net}",
          expression: "F_{net} = m \\cdot a",
          symbols: [
            { symbol: "F_{net}", meaning: "net kuvvet (N)" },
            { symbol: "v_0", meaning: "ilk hız, birimi m/s^2 değil m/s" },
          ],
        } as never}
      />,
    );
    expectNoRawTex(container);
    expectScripts(container.querySelector(".als-formula-symbols")!);
  });

  it("sınav tuzağı, hafıza çivisi ve karşılaştırma başlıkları", () => {
    const trap = { title: "v_0 ile v_{son} karışır", wrong: "v_0 = v_{son} sanmak", right: "Hız değişir: v_{son} = v_0 + a t" } as LessonTrap;
    const hook = { kind: "analogy", title: "H_2O iki hidrojen taşır", body: "H_2O içinde iki H vardır." } as LessonHook;
    const carousel = {
      mode: "compare",
      title: "Q_d ve Q_s",
      slides: [
        { title: "Q_d talep", body: "Fiyat artınca Q_d azalır." },
        { title: "Q_s arz", body: "Fiyat artınca Q_s artar." },
      ],
    } as LessonCarousel;
    const { container } = render(
      <>
        <ExamTrapCard trap={trap} topicHint="" />
        <MemoryHookCard hook={hook} topicHint="" />
        <ComparisonCarousel carousel={carousel} topicHint="" />
      </>,
    );
    expectNoRawTex(container);
    expectScripts(container.querySelector(".als-visual--trap .als-visual-title")!);
    expectScripts(container.querySelector(".als-carousel-tabs")!);
    // Ekran okuyucu adı da okunur metin (ham "_" yok).
    expect(container.querySelector(".als-visual--carousel")!.getAttribute("aria-label")).not.toMatch(/[_^\\]/);
  });
});

/** Ders ekranı: başlık, tablo (telefon etiketi dahil), adım listesi, soru kökü ve şıklar. */
const LESSON = {
  format: 3,
  title: "Hareket ve kuvvet",
  overview: "İlk hız v_0 ve net kuvvet F_{net} birlikte işlenir.",
  screens: [
    {
      heading: "Net kuvvet F_{net}",
      concept: "Net kuvvet F_{net}",
      lead: "F_{net} = m a bağıntısı.",
      blocks: [
        { type: "text", text: "Cisim v_0 ilk hızıyla atılır; ivme a = F_{net} / m olur." },
        {
          type: "table",
          table: {
            caption: "Simgeler v_0",
            columns: ["Büyüklük", "Simge v_0"],
            rows: [
              ["İlk hız", "v_0"],
              ["Basınç", "P_{atm}"],
            ],
          },
        },
        {
          type: "procedure",
          procedure: {
            title: "x_1 noktasından hesap",
            steps: [
              { label: "v_0 yaz", detail: "a = \\frac{\\Delta v}{\\Delta t} ile ivmeyi bul." },
              { label: "F_{net} bul", detail: "F_{net} = m a çarp." },
            ],
          },
        },
        {
          type: "check",
          check: {
            type: "mcq",
            prompt: "H_2SO_4 molekülünde kaç oksijen atomu vardır?",
            options: ["2", "4", "SO_4^{2-} kadar", "x^2"],
            answerIndex: 1,
            explanation: "Formülde O_4 yazılı: dört oksijen.",
          },
        },
      ],
    },
  ],
  summary: ["F_{net} = m a.", "v_0 ilk hızdır."],
} as unknown as LessonV3;

describe("ders ekranı", () => {
  it("başlık, tablo hücresi ve telefon etiketi, adımlar, soru kökü ve şıklar ham TeX basmaz", () => {
    const { container } = render(<ExamLessonSteps lesson={sealLessonV3ForPlay(LESSON)} closeHref="/deneme-sinavlari/p" />);
    expectNoRawTex(container);
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    const heading = container.querySelector("h1.als-heading")!;
    expectScripts(heading);
    expectNoRawTex(container);
    expectScripts(container.querySelector(".als-check-prompt")!);
    // Tablo: telefonda sütun adı `data-label` ile çizilir; okunur metin olmalı.
    const labels = Array.from(container.querySelectorAll("td[data-label]")).map((cell) => cell.getAttribute("data-label") ?? "");
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(label).not.toMatch(/[_^\\$]/);
  });
});

describe("test, kart ve defter yüzeyleri", () => {
  it("kart destesi: ön ve arka yüz", () => {
    const { container } = render(
      <FlashcardDeck title="Kimya" cards={[{ id: "1", front: "Sülfürik asidin formülü?", back: "H_2SO_4 (iki hidrojen, dört oksijen)" }]} />,
    );
    expectNoRawTex(container);
    expectScripts(container.querySelector(".cs-flashcard-face--back")!);
  });

  it("kütüphane testi: kök ve şıklar", () => {
    const { container } = render(
      <QuizRunner
        quizId="q"
        title="Fizik"
        questions={[{ id: "a", text: "v_0 = 2 m/s ve a = 3 m/s^2 ise 2 s sonra hız?", options: ["8 m/s", "v_0 + a t", "x^2", "6 m/s"] }]}
      />,
    );
    expectNoRawTex(container);
    expectScripts(container.querySelector("legend")!);
  });

  it("Yanlışlar Defteri sorusu ve şıkları", () => {
    const { container } = render(
      <MistakeRunner
        question={{
          id: "m",
          source: "quiz",
          topicLabel: "İktisat",
          questionText: "Q_d = 100 − 2P ve Q_s = 20 + 2P ise denge fiyatı?",
          options: ["P = 20", "P_e = 25", "Q_d = Q_s", "\\frac{80}{4}"],
          wrongCount: 1,
          correctStreak: 0,
        }}
        position={1}
        total={1}
        onNext={() => undefined}
        nextLabel="Sonraki"
      />,
    );
    expectNoRawTex(container);
    expectScripts(container);
  });

  it("yazılı deneme incelemesi", () => {
    const { container } = render(
      <ExamWrittenReview
        review={{
          score: 0,
          total: 1,
          items: [
            {
              index: 0,
              prompt: "Ca(OH)_2 çözeltisinin pH değeri?",
              selected: ["pH < 7"],
              correct: ["pH > 7 (OH^- fazla)"],
              ok: false,
              explanation: "Ca(OH)_2 bazdır; OH^- iyonu verir.",
              topic: "Asit-baz",
            },
          ],
          byTopic: [{ topic: "Asit-baz", wrong: 1, total: 1, missedPrompts: ["Ca(OH)_2 çözeltisinin pH değeri?"] }],
        }}
        nextHref="/x"
      />,
    );
    expectNoRawTex(container);
    expectScripts(container);
  });

  it("kırmızı kalem kâğıdı", () => {
    const { container } = render(
      <RedPenSheet
        redPen={{
          earnedStepNotes: ["+2 Puan · v_0 = 4 m/s doğru yazıldı"],
          deductionAlerts: [{ step: "x^2 = 9 ⇒ x = 3", lostPoints: 2, teacherNote: "x_2 = −3 kökü unutuldu." }],
        }}
        earned={2}
        max={4}
      />,
    );
    expectNoRawTex(container);
    expectScripts(container);
  });
});

describe("sınav sabahı kâğıdı: koyu ve A4 aynı katmandan", () => {
  const sheet: CramSheet = {
    sections: [
      {
        topic: "Basınç P_{atm}",
        percent: null,
        weak: false,
        reason: null,
        openWrongs: 0,
        items: [
          { kind: "formula", title: "Sıvı basıncı P_{sıvı}", text: "P = h d g" },
          { kind: "trap", title: "v_0 tuzağı", text: "v_0 ile v_{son} aynı değildir." },
        ],
      },
    ],
    coverage: null,
    weakSpots: [{ text: "H_2O molekülünde iki H vardır.", topic: "Kimya H_2O" }],
    focusTopics: [{ label: "Basınç P_{atm}", percent: 40 }],
    formulas: [{ topic: "Basınç P_{atm}", title: "Kaldırma F_k", text: "F_k = V d g" }],
    teacherRules: ["g = 10 m/s^2 alınız."],
    itemCount: 3,
    empty: false,
  } as unknown as CramSheet;

  it("koyu görünüm ve A4 önizlemesi", () => {
    const { container } = render(<CramSheetView sheet={sheet} prepTitle="Fizik vizesi" examDay={null} homeHref="/x" />);
    const article = container.querySelector("article")!;
    expect(article.getAttribute("data-view")).toBe("dark");
    expectNoRawTex(article);
    const topicHeading = Array.from(container.querySelectorAll(".cp-cram-section h2")).find((h2) => h2.textContent?.startsWith("Basınç"));
    expectScripts(topicHeading!);
    expectScripts(container.querySelector(".cp-cram-spot-topic")!);
    expectScripts(container.querySelector(".cp-cram-formula .cp-cram-item-title")!);
    fireEvent.click(screen.getByRole("button", { name: /A4 Kağıt Önizlemesi/ }));
    expect(article.getAttribute("data-view")).toBe("paper");
    expectNoRawTex(article);
  });
});

/**
 * Kaynak bekçisi: akademik yüzeyler ortak bileşeni kullanır ve alanlarını düz JSX metni olarak basmaz. Yeni bir yüzey
 * eklenirse listeye girer; bir alan yeniden `{alan}` diye basılırsa bu test düşer.
 */
const SURFACES: Record<string, string[]> = {
  "src/components/parity/lesson-visual-cards.tsx": ["formula.title", "item.symbol", "item.meaning", "formula.note", "trap.title", "hook.title", "carousel.title", "item.title"],
  "src/components/parity/exam-lesson-steps.tsx": [
    "step.heading",
    "check.prompt",
    "goal.title",
    "term",
    "brief.caution.title",
    "item.documentClaim",
    "item.verifiedTruth",
    "item.explanation",
    "group.concept",
    "corrected",
    "misconception.trim()",
    "reason",
    "option",
    "point",
    "title",
  ],
  "src/components/parity/exam-quiz-play.tsx": ["question.text", "option", "question.explanation"],
  "src/components/parity/exam-runner.tsx": ["current.text"],
  "src/components/parity/exam-question-review-client.tsx": ["question.question_text", "option", "term", "point", "explanation", "review.feedback.note"],
  "src/components/parity/exam-written-review.tsx": ["item.prompt", "item.explanation", "prompt"],
  "src/components/parity/exam-intro-quiz.tsx": ["item.questionPreview"],
  "src/components/parity/mistake-runner.tsx": ["question.questionText", "option", "feedback.firstWrongAnswer", "feedback.correctAnswer", "feedback.explanation"],
  "src/components/parity/red-pen-sheet.tsx": ["row.text", "alert.step", "alert.teacherNote"],
  "src/components/parity/cram-sheet-view.tsx": ["formula.title", "formula.topic", "spot.topic", "section.topic", "item.title"],
  "src/components/parity/prep-review-session.tsx": ["item.prompt", "item.front", "item.back"],
  "src/components/parity/oral-exam-flow.tsx": ["item.question", "item.missing"],
  "src/components/parity/oral-answer-desk.tsx": ["prompt", "probe.question"],
  "src/components/parity/exam-node/cards.tsx": [],
  "src/components/parity/exam-node/true-false.tsx": [],
  "src/components/parity/exam-node/result.tsx": ["item.gap"],
  "src/components/learning/flashcard-deck.tsx": ["card.front", "card.back"],
  "src/components/learning/quiz-runner.tsx": ["question.text", "option", "graded.explanation"],
  "src/components/learning/twin-question-card.tsx": [],
  "src/components/learning/two-option-hint.tsx": [],
  "src/components/learning/studio/quiz-studio.tsx": ["question.text", "option", "question.correct", "question.explanation"],
  "src/components/learning/studio/true-false-studio.tsx": ["item.text", "entry.text"],
  "src/components/learning/studio/flashcard-studio.tsx": ["card.front", "card.back"],
  "src/components/learning/studio/written-studio.tsx": ["question.text", "option"],
  "src/components/learning/studio/oral-studio.tsx": ["question.prompt", "question.hint"],
  "src/components/learning/studio/explain-studio.tsx": ["review.summary", "gap.point", "gap.why", "review.followUp"],
  "src/components/duel/duel-play.tsx": ["question.text", "option"],
  "src/components/level-check/level-check-runner.tsx": ["item.stem", "c", "graded.explanation"],
};

/** `{alan}` düz JSX çocuğu olarak basılıyor mu (öznitelik değeri `={alan}` ve şablon `${alan}` sayılmaz). */
function bareChildren(source: string, field: string): string[] {
  const needle = `{${field}}`;
  const hits: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    let at = line.indexOf(needle);
    while (at >= 0) {
      const before = line.slice(0, at);
      if (!before.trimEnd().endsWith("=") && !before.endsWith("$")) hits.push(line.trim());
      at = line.indexOf(needle, at + needle.length);
    }
  }
  return hits;
}

describe("kaynak bekçisi: tek katman", () => {
  for (const [path, fields] of Object.entries(SURFACES)) {
    it(path, () => {
      const source = readFileSync(join(process.cwd(), path), "utf8");
      expect(source).toMatch(/import \{[^}]*\b(RichBody|UnicodeFormulaText)\b[^}]*\} from "@\/components\/parity\/(lesson-rich-text|unicode-formula)"/);
      for (const field of fields) expect(bareChildren(source, field), `${path}: {${field}}`).toEqual([]);
    });
  }

  it("çizicilerin hepsi aynı normalleştiriciyi okur", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    expect(read("src/components/parity/lesson-rich-text.tsx")).toContain("academicSegments(");
    expect(read("src/components/parity/unicode-formula.tsx")).toContain("academicSegments(");
    // Sohbet ve çözücü (MathText, Markdown) aynı ayırıcıdan geçer: sınırlayıcısız formül orada da yükseltilir.
    expect(read("src/components/learning/math-text.tsx")).toContain("splitMath(");
    expect(read("src/lib/markdown-core.ts")).toContain("splitMath(");
    expect(read("src/lib/learning/math-split.ts")).toContain("bareMathSegments");
  });
});
