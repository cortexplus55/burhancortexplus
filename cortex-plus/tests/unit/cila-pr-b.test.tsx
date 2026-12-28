// @vitest-environment jsdom
/**
 * Son cila (PR B, 29 Kasım 2026, ürün sahibinin canlı denetiminden): "Hazırsın" ekranında aynı cümle ve aynı konu
 * listesi iki kez; altta yarışan düğmeler. Sınav sabahı kâğıdında kapsam söylenmiyor, tek kart yarım genişlik, formül
 * özetteki formül konu bölümünde ikinci kez, tuzak satırında çift ön ek ("Sık yapılan hata: Sakın: Öğrenci …"), QR
 * notunda yapılmayan söz. Araçlar kartında "0 / 1 konu"; kurulumun yapışkan "Devam et"i ve Canlı Defter araç
 * şeridi üstteki içeriği kesiyordu. Örnekler farklı derslerden; üretim koduna ders sabiti girmez.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ExamReadinessScreen, REPORT_SECONDARY_MAX, reportActionPlan } from "@/components/parity/exam-readiness-screen";
import { buildReadinessScreen } from "@/lib/learning/readiness-screen";
import { computeTopicPolicy, type PolicyEvidence } from "@/lib/learning/mastery-policy";
import type { TopicMasterySnapshot } from "@/lib/learning/learning-tracking";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { buildCramSheet, cramCoverageLine, cramTrapLine } from "@/lib/learning/cram-sheet";
import { readLessonV3 } from "@/lib/learning/lesson-v3";
import { CRAM_QR_NOTE } from "@/lib/learning/class-share";
import { CramSheetView } from "@/components/parity/cram-sheet-view";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8").replace(/\r\n/g, "\n");

afterEach(() => cleanup());

const NOW = new Date("2026-11-29T09:00:00.000Z");

function evidence(sourceKind: string, correct: boolean, attemptId: string): PolicyEvidence {
  return {
    sourceKind,
    correct,
    hintAssisted: false,
    isFirstAttempt: true,
    attemptId,
    questionPreview: sourceKind === "lesson_check" ? "İlk örnek" : "Farklı bir uygulama",
    createdAt: new Date((sourceKind === "lesson_check" ? -86_400_000 : 0) + NOW.getTime() - 10 * 60_000).toISOString(),
  };
}

function learned(key: string): TopicMasterySnapshot {
  const rows = [
    evidence("lesson_check", true, `${key}-lc`),
    evidence("lesson_check", true, `${key}-lc`),
    evidence("quiz", true, `${key}-q`),
    evidence("quiz", true, `${key}-q`),
    evidence("quiz", true, `${key}-q`),
  ];
  const policy = computeTopicPolicy(rows, NOW);
  return {
    topicKey: key,
    measured: policy.measured,
    level: "solid",
    confidence: policy.pct,
    evidenceCount: rows.length,
    firstAttemptCorrect: rows.length,
    firstAttemptTotal: rows.length,
    independentCorrect: rows.length,
    independentTotal: rows.length,
    lastPracticedAt: NOW.toISOString(),
    policy,
  };
}

const allDone = (["lesson", "quiz", "written_exam", "final_check"] as PlanNodeKind[]).map((kind) => ({
  kind,
  status: "done" as const,
}));
const links = {
  home: "/ev",
  targeted: "/hedefli",
  restudyMixed: "/yeniden?sira=karisik",
  newExam: "/deneme/yeni",
  focused: "/odak",
  written: "/deneme",
  quiz: "/test",
};

function readyScreen() {
  return buildReadinessScreen({
    plannedTopics: ["Hücre zarı", "Mitoz bölünme"],
    verifiedExamTopics: ["Hücre zarı", "Mitoz bölünme"],
    openMisconceptionsTotal: 0,
    mastery: [learned("Hücre zarı"), learned("Mitoz bölünme")],
    openMissesByTopic: [],
    mockScorePct: 92,
    targetScore: 75,
    nodes: allDone,
    links,
  });
}

const count = (text: string, part: string) => text.split(part).length - 1;

describe("A — Hazırsın ekranı", () => {
  it("deneme puanı bir kez: giriş cümlesi söylüyorsa alttaki deneme satırı çizilmez", () => {
    const screenData = readyScreen();
    expect(screenData.ready).toBe(true);
    expect(screenData.leadHasMock).toBe(true);
    const { container } = render(<ExamReadinessScreen screen={screenData} nextHref="/sonraki" />);
    const text = container.textContent ?? "";
    expect(text).toContain("Yazılı denemede %92 aldın; hedefin %75.");
    expect(text).not.toContain("Yazılı deneme skoru");
    expect(container.querySelector(".cp-report-mock")).toBeNull();
  });

  it("giriş cümlesi deneme puanını söylemiyorsa deneme satırı kalır", () => {
    const screenData = buildReadinessScreen({
      plannedTopics: ["Hücre zarı"],
      mastery: [],
      openMissesByTopic: [],
      mockScorePct: 40,
      targetScore: 75,
      nodes: allDone,
      links,
    });
    expect(screenData.leadHasMock).toBe(false);
    const { container } = render(<ExamReadinessScreen screen={screenData} />);
    expect(container.querySelector(".cp-report-mock")?.textContent).toContain("Yazılı deneme skoru %40");
  });

  it("konu listesi bir kez: üstteki çip haritası yok, her konu adı tek satırda", () => {
    const { container } = render(<ExamReadinessScreen screen={readyScreen()} nextHref="/sonraki" />);
    expect(container.querySelector(".cp-report-map")).toBeNull();
    expect(container.querySelector(".cp-report-chip")).toBeNull();
    const text = container.textContent ?? "";
    expect(count(text, "Hücre zarı")).toBe(1);
    expect(count(text, "Mitoz bölünme")).toBe(1);
  });

  it("1 baskın ana düğme + en çok 1 sakin ikincil, kalanlar Diğer seçenekler'de, hiçbiri kaybolmaz", () => {
    const screenData = readyScreen();
    const { container } = render(<ExamReadinessScreen screen={screenData} nextHref="/sonraki" />);
    const bar = screen.getByTestId("report-actions");
    const primaries = bar.querySelectorAll(".cp-report-btn--primary");
    expect(primaries).toHaveLength(1);
    expect(primaries[0]!.textContent).toBe("Devam et");
    expect(primaries[0]!.getAttribute("href")).toBe("/sonraki");
    const secondary = bar.querySelectorAll(".cp-report-secondary > .cp-report-btn");
    expect(secondary.length).toBeLessThanOrEqual(REPORT_SECONDARY_MAX);
    expect(container.querySelectorAll(".cp-report-btn--primary, .cp-report-secondary > a, .cp-report-btn--trap").length).toBeLessThanOrEqual(2);
    const more = screen.getByTestId("report-more");
    expect(more.tagName).toBe("DETAILS");
    expect(more.querySelector("summary")!.textContent).toBe("Diğer seçenekler");
    // Bütün öneri ve tekrar bağlantıları ekranda (ana sayfadaki "Diğer" kuralıyla aynı: silmek yok, gruplamak var).
    const all = [...screenData.actions, ...(screenData.bar ?? [])].map((action) => action.label);
    for (const label of all) expect(container.textContent).toContain(label);
    // Eski yarışan düzen yok.
    expect(container.querySelector(".cp-readiness-actions")).toBeNull();
    expect(container.querySelector(".cp-report-btn--quiet")).toBeNull();
  });

  it("adımı bitiren düğme de 'Devam et'; kaydederken kapalı", () => {
    const plan = reportActionPlan(readyScreen(), { onContinue: () => undefined, continuing: true });
    expect(plan.primary?.label).toBe("Kaydediliyor…");
    expect(plan.primary?.disabled).toBe(true);
    expect(reportActionPlan(readyScreen(), { onContinue: () => undefined }).primary?.label).toBe("Devam et");
  });

  it("adım bağlantısı yoksa ilk öneri ana düğme olur ('Çalışma yoluna dön')", () => {
    const plan = reportActionPlan(readyScreen(), {});
    expect(plan.primary?.label).toBe("Çalışma yoluna dön");
    expect(plan.secondary.length).toBeLessThanOrEqual(REPORT_SECONDARY_MAX);
  });

  it("stil: ana düğme eylem renginde, ikinciller temanın zayıf dolgusunda; rozet metni kendi tonunda", () => {
    const css = read("src/styles/report-card.css");
    expect(css).toMatch(/\.cp-report-bar > \.cp-report-btn--primary \{[^}]*background: var\(--c-action/u);
    expect(css).toMatch(/\.cp-report-more > summary\.cp-report-btn \{[^}]*background: var\(--cx-bg-2/u);
    for (const [tone, color] of [
      ["emerald", "#065f46"],
      ["cobalt", "#1e3a8a"],
      ["coral", "#9f1239"],
      ["gray", "#374151"],
    ]) {
      expect(css).toContain(`.cp-readiness .cp-report-row-head span.cp-badge--${tone} { color: ${color}; }`);
    }
  });
});

describe("B — Sınav sabahı kâğıdı", () => {
  it("kapsam satırı: eksikse 'otomatik genişler', tamsa yalnız sayı, plan yoksa yok", () => {
    expect(cramCoverageLine({ covered: 2, total: 6 })).toBe("2 / 6 konudan derlendi · Diğer konuları işledikçe özetin otomatik genişler");
    expect(cramCoverageLine({ covered: 6, total: 6 })).toBe("6 / 6 konudan derlendi");
    expect(cramCoverageLine(null)).toBeNull();
    expect(cramCoverageLine({ covered: 0, total: 0 })).toBeNull();
  });

  it("tuzak satırı tek ön ek ve ikinci şahıs", () => {
    expect(cramTrapLine("Öğrenci hücre zarının geçirgen olmadığını düşünür.", "Hücre zarı seçici geçirgendir.")).toBe(
      "Sakın hücre zarının geçirgen olmadığını sanma · Doğrusu: Hücre zarı seçici geçirgendir.",
    );
    expect(cramTrapLine("Öğrenciler mitozu mayozla karıştırır.", "Mitoz eş hücre üretir.")).toBe(
      "Sakın mitozu mayozla karıştırma · Doğrusu: Mitoz eş hücre üretir.",
    );
    expect(cramTrapLine("Çoğu öğrenci birimi yazmayı unutur.", "Sonuç birimle yazılır.")).toBe(
      "Sakın birimi yazmayı unutma · Doğrusu: Sonuç birimle yazılır.",
    );
    // Tanınmayan biçim aynen kalır, kod bilgi yazmaz.
    expect(cramTrapLine("Mol kütle birimidir.", "Mol madde miktarı birimidir.")).toBe(
      "Sakın «Mol kütle birimidir» sanma · Doğrusu: Mol madde miktarı birimidir.",
    );
    // Kısaltma ve özel ad küçülmez.
    expect(cramTrapLine("ATP yalnız mitokondride üretilir.", "Sitoplazmada da üretilir.")).toContain("«ATP yalnız");
    for (const line of [
      cramTrapLine("Öğrenci A'yı B sanır.", "A, B değildir."),
      cramTrapLine("Sakın: X her zaman artar.", "X sabit kalabilir."),
    ]) {
      expect(count(line, "Sakın")).toBe(1);
      expect(line).not.toMatch(/Sakın\s*:/u);
      expect(line).not.toMatch(/Öğrenci/u);
    }
  });

  it("dersin sık yapılan hatası kâğıda 'Sık yapılan hata: Sakın: …' diye değil tek ön ekle girer", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "t", label: "Elektrik" }],
      lessons: [
        {
          topicKey: "t",
          lesson: readLessonV3({
            format: 3,
            title: "Akım",
            screens: [{ heading: "Akım", blocks: [{ type: "text", text: "Akım yük akışıdır." }] }],
            commonMistake: { claim: "Öğrenci akımın devrede azaldığını düşünür.", correction: "Seri devrede akım her yerde aynıdır." },
          })!,
        },
      ],
    });
    const rows = sheet.sections.flatMap((section) => section.items);
    const trap = rows.find((row) => row.kind === "trap");
    expect(trap?.title ?? null).toBeNull();
    expect(trap?.text).toBe("Sakın akımın devrede azaldığını sanma · Doğrusu: Seri devrede akım her yerde aynıdır.");
  });

  it("kapsam ekranda; formül özetteki formül konu bölümünde ikinci kez yazılmaz", () => {
    const sheet = buildCramSheet({
      topics: [
        { key: "a", label: "Basınç" },
        { key: "b", label: "Kaldırma kuvveti" },
      ],
      lessons: [
        {
          topicKey: "a",
          lesson: readLessonV3({
            format: 3,
            title: "Basınç",
            screens: [
              {
                heading: "Basınç",
                blocks: [
                  { type: "formula", formula: { title: "Basınç", expression: "P = F / A" } },
                  { type: "note", note: { title: "Akılda tut", body: "Alan küçülünce basınç artar.", tone: "remember" } },
                ],
              },
            ],
          })!,
        },
      ],
    });
    expect(sheet.coverage).toEqual({ covered: 1, total: 2 });
    const { container } = render(<CramSheetView sheet={sheet} prepTitle="Fizik vizesi" examDay={null} homeHref="/x" />);
    expect(screen.getByTestId("cram-coverage").textContent).toBe(
      "1 / 2 konudan derlendi · Diğer konuları işledikçe özetin otomatik genişler",
    );
    const summary = screen.getByRole("region", { name: "Formül özeti" });
    expect(summary.textContent).toContain("Basınç");
    const body = container.querySelector(".cp-cram-body")!;
    expect(body.querySelectorAll(".cp-cram-math, .katex").length + count(body.textContent ?? "", "P = F / A")).toBe(0);
    expect(body.textContent).toContain("Alan küçülünce basınç artar.");
  });

  it("QR notu bağlantının yaptığı işi söyler; podcast ve video sözü yok", () => {
    expect(CRAM_QR_NOTE).toBe("Bu özetin interaktif testlerini ve çalışma yolunu telefonunda açmak için QR kodu okut.");
    expect(CRAM_QR_NOTE).not.toMatch(/podcast|video|ücretsiz/iu);
  });

  it("tek kart tam genişlik: tek bölümde sütun 1, formül ızgarası auto-fit (iki görünümde de)", () => {
    const css = read("src/styles/cram-sheet.css");
    expect(css).toMatch(/\.cp-cram-body:has\(> :only-child\)\s*\{\s*column-count: 1;/u);
    expect(css).toMatch(/\.cp-cram-sheet\[data-view\] \.cp-cram-body:has\(> :only-child\)\s*\{\s*column-count: 1;/u);
    expect(css).toContain("grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));");
    expect(css).not.toContain("repeat(auto-fill, minmax(min(100%, 15rem), 1fr))");
  });
});

describe("C — üç küçük arayüz pürüzü", () => {
  it("Araçlar kartı: 'X / Y konu tamamlandı'", () => {
    const source = read("src/components/parity/exam-prep-home.tsx");
    expect(source).toContain("konu tamamlandı");
    expect(source).not.toMatch(/\$\{topicCount\} konu`/u);
  });

  it("kurulumun yapışkan Devam et'i opak bir şeritte yüzer: kaydırılan kartın üst kenarı halkanın altında kesilmez", () => {
    const css = read("src/styles/exam-create-wizard.css");
    const start = css.indexOf(".apw .apw-step > .apw-cta {\n  position: sticky;\n  --apw-dock");
    expect(start).toBeGreaterThan(0);
    const rule = css.slice(start, css.indexOf("}", start));
    expect(rule).toMatch(/--apw-dock: 0 0 0 100vmax var\(--apw-page\)/u);
    expect(rule).toMatch(/position: sticky/u);
    expect(rule).toMatch(/clip-path: inset\(/u);
    expect(rule).toMatch(/var\(--apw-dock\)/u);
  });

  it("Canlı Defter: araç şeridi üst çubuğa yapışmaz, çubuk opak ve alt kenarı yumuşak", () => {
    const css = read("src/styles/live-notebook.css");
    expect(css).toMatch(/\.lw-controls\s*\{[^}]*scroll-margin-top: 7\.5rem/u);
    expect(css).toMatch(/\.als\.als-live \.als-top\s*\{[^}]*margin-bottom: 1\.25rem[^}]*background: var\(--cp-bg/u);
    expect(css).toMatch(/\.als\.als-live \.als-top::after\s*\{[^}]*top: 100%[^}]*pointer-events: none/u);
  });
});
