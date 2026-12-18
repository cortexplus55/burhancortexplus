// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt="" {...(props as object)} />,
}));

import { FuturisticGuidedJourney } from "@/components/landing/futuristic-guided-journey";
import { TourPlusPreview } from "@/components/landing/tour/plus-previews";
import { TourProductScreen } from "@/components/landing/tour/product-screens";
import { DOCUMENT_TIER_LINE, WELCOME_GIFT_SENTENCE } from "@/lib/billing/free-tier-copy";
import { DEMO_PODCASTS } from "@/lib/demo/demo-podcasts";
import tourPodcast from "@/lib/demo/tour-podcast.json";
import { clearGuestDocuments } from "@/lib/documents/guest-handoff";
import {
  TOUR_CARDS,
  TOUR_LESSON,
  TOUR_QUIZ,
  TOUR_SKETCH,
  TOUR_TRUE_FALSE,
  tourTwoOptionHint,
} from "@/lib/demo/guest-tour";
import { buildCramSheet } from "@/lib/learning/cram-sheet";
import { gradeLessonSectionCheck } from "@/lib/learning/lesson-play";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import { lessonV3Schema, screenCheck, v3ToV2 } from "@/lib/learning/lesson-v3";
import { trueFalseExplanation } from "@/lib/learning/true-false-quality";
import { TWO_OPTION_CHIP } from "@/lib/learning/twin-question-copy";
import { SKETCH_DIAGRAM_KINDS, sketchFormulaSteps } from "@/lib/learning/video-lesson";
import {
  GUEST_DOCUMENT_NEXT,
  JOURNEY_COPY,
  JOURNEY_DATE,
  JOURNEY_FILE,
  JOURNEY_FINAL,
  JOURNEY_NEXT_LABEL,
  JOURNEY_OWN,
  JOURNEY_PLUS_ALSO,
  JOURNEY_PLUS_PLAY,
  JOURNEY_PLUS_PREVIEWS,
  JOURNEY_PRODUCT_STEPS,
  JOURNEY_RESULT,
  JOURNEY_STEP_IDS,
  JOURNEY_STEPS,
  isProductStep,
  journeyFile,
  journeyGoals,
  journeyGuideLine,
  JOURNEY_OUTPUTS,
  journeyPlusPreviews,
  journeyRoadmap,
  journeyScore,
  journeySignupHref,
  nextJourneyStep,
  ownReadyTitle,
} from "@/lib/marketing/landing-journey";
import { GUEST_TRACK_IDS, guestDemoTrack, trackForSegment } from "@/lib/marketing/guest-demo-tracks";
import { AUDIENCE_SEGMENTS, audienceSegment } from "@/lib/marketing/landing-showcase";
import { HERO_FOOT, WELCOME_PLAN_POINTS } from "@/lib/marketing/landing-content";
import { CREDIT_COSTS, WELCOME_CTA } from "@/lib/credits/config";

/*
  11 Kasım 2026, ürün sahibi: misafir ana sayfada örnek bir notu tarama alanına bırakıp ürünü yedi adımda kendi
  tıklamasıyla yaşasın (not → yol haritası → ders → soru → kart → doğru/yanlış → Plus vitrini); tur sıfır model
  maliyetiyle, hiç ağ isteği atmadan çalışsın.

  Aynı gün, ikinci kurgu: "Sistemde nasıl bir ekranla karşılaşacaklar, onu göstermemiz lazım. Kodlama kurgusunu iyi
  yap; görsel olarak da sisteme uysun." Ders, soru, kart ve doğru/yanlış adımlarında tur kendi çizimini değil ürünün
  kendi bileşenlerini çalıştırır; örnek veri ürünün veri biçimindedir ve ürünle aynı işlevle notlanır.

  Aynı gece, kokpit (canlı denetimden altı kusur): tur kahramanın içinde, ilk ekranda. Birinci adım iki kapılı (hazır
  örnek not ya da misafirin kendi dosyası; dosya sunucuya gitmez). Her ürün adımının altında "sıradaki adım" düğmesi.
  Plus adımında kuru liste yerine ürünün kendi parçalarıyla üç canlı önizleme. "Hiçbir dosya yüklenmez" uyarısı kalktı.
*/

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** Lise branşının podcast kesiti: Faz 7'den beri kesitler tek yerde (`DEMO_PODCASTS`). */
const PODCAST = DEMO_PODCASTS.lise!;

Element.prototype.scrollIntoView = vi.fn();
// jsdom ses oynatmayı uygulamaz; önizleme adımdan çıkarken sesi susturur (günlük kirlenmesin).
window.HTMLMediaElement.prototype.pause = () => undefined;

afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Bekleyen dosyanın işareti sekme oturumunda ve bellekte durur: testler arasında temizlenir.
  await clearGuestDocuments();
  window.sessionStorage.clear();
});

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const noop = () => undefined;
/** Düğmenin adı: süs simgesi (aria-hidden) sayılmaz. */
const nextName = (label: string) => new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

describe("turun örnek verisi ürünün veri biçiminde ve doğru", () => {
  it("yedi adım, sırayla; dört adım ürünün kendi ekranı", () => {
    expect(JOURNEY_STEP_IDS).toEqual(["upload", "roadmap", "lesson", "question", "cards", "check", "plus"]);
    expect(JOURNEY_STEPS.map((step) => step.id)).toEqual([...JOURNEY_STEP_IDS]);
    expect(journeyGuideLine("upload")).toMatch(/^Adım 1\/7: /);
    expect(journeyGuideLine("plus")).toMatch(/^Adım 7\/7: /);
    // Faz 9.1: birinci adımın satırı notu çekirdeğe götürmeyi anlatır; misafirin kendi dosyası bekliyorken dosyayı anlatır.
    expect(journeyGuideLine("upload")).toBe(`Adım 1/7: Örnek notu ders çekirdeğine götür ya da kendi notunu bırak`);
    expect(journeyGuideLine("upload", { ownDocument: true })).toBe(`Adım 1/7: ${JOURNEY_OWN.guide}`);
    expect(JOURNEY_OWN.guide).not.toMatch(/çekirde|sürükle/);
    expect(journeyGuideLine("roadmap", { ownDocument: true })).toBe(journeyGuideLine("roadmap"));
    expect(nextJourneyStep("upload")).toBe("roadmap");
    expect(nextJourneyStep("plus")).toBeNull();
    expect([...JOURNEY_PRODUCT_STEPS]).toEqual(["lesson", "question", "cards", "check"]);
    expect(isProductStep("lesson")).toBe(true);
    expect(isProductStep("roadmap")).toBe(false);
    // Her ürün adımının "sıradaki adım" düğmesi var.
    expect(Object.keys(JOURNEY_NEXT_LABEL).sort()).toEqual([...JOURNEY_PRODUCT_STEPS].sort());
  });

  it("ders ürünün LessonV3 şemasından geçer; her ekranın bir sorusu var; mühürlü pakette cevap yok", () => {
    const parsed = lessonV3Schema.safeParse(TOUR_LESSON);
    expect(parsed.success).toBe(true);
    expect(TOUR_LESSON.screens).toHaveLength(2);
    for (const screenItem of TOUR_LESSON.screens) expect(screenCheck(screenItem), screenItem.heading).toBeTruthy();
    // 5 Aralık 2026 ("önce dene" kalktı): ilk ekran da anlatımla açılır, sorusu son blok.
    expect(TOUR_LESSON.screens[0]!.blocks[0]!.type).toBe("text");
    expect(TOUR_LESSON.screens[0]!.blocks.at(-1)!.type).toBe("check");
    const kinds = TOUR_LESSON.screens.flatMap((item) => item.blocks.map((block) => block.type));
    for (const kind of ["formula", "exam_trap_card", "memory_hook_card", "example"]) expect(kinds, kind).toContain(kind);
    const sealed = JSON.stringify(sealLessonV3ForPlay(TOUR_LESSON));
    expect(sealed).not.toContain("answerIndex");
    expect(sealed).not.toContain("optionWhy");
  });

  it("ders soruları ürünle aynı işlevle notlanır", () => {
    const stored = v3ToV2(TOUR_LESSON);
    // 1. ekran: anlatımdaki sayı −5, sorulan yeni sayı −7; √((−7)²) = −7 önermesi yanlış.
    expect(Math.sqrt((-5) ** 2)).toBe(5);
    expect(Math.sqrt((-7) ** 2)).toBe(7);
    const right = gradeLessonSectionCheck(stored, 0, { pick: 1 }, "primary", "tr");
    expect(right?.correct).toBe(true);
    expect(right?.retryCheck).toBeTruthy();
    const wrong = gradeLessonSectionCheck(stored, 0, { pick: 0 }, "primary", "tr");
    expect(wrong?.correct).toBe(false);
    expect(wrong?.corrected).toContain("|−7| = 7");
    // 2. ekran: x < 0 iken √(x²) = −x.
    for (const x of [-3, -0.5, -12]) expect(Math.sqrt(x ** 2)).toBe(-x);
    expect(gradeLessonSectionCheck(stored, 1, { pick: 1 }, "primary", "tr")?.correct).toBe(true);
    expect(gradeLessonSectionCheck(stored, 1, { pick: 0 }, "primary", "tr")?.correct).toBe(false);
    // Çözümlü örnek: √((−3)²) + ∛(−27) = 0.
    expect(Math.sqrt((-3) ** 2) + Math.cbrt(-27)).toBe(0);
    expect(gradeLessonSectionCheck(stored, 9, { pick: 0 }, "primary", "tr")).toBeNull();
  });

  it("konu testi sorusu hesapla tutar; iki şık ipucu cevabı söylemez", () => {
    expect(Math.sqrt((-4) ** 2) + Math.cbrt(-8)).toBe(2);
    const question = TOUR_QUIZ[0]!;
    expect(TOUR_QUIZ).toHaveLength(1);
    expect(question.options).toHaveLength(5);
    expect(question.correct).toEqual(["2"]);
    expect(question.optionWhy).toHaveLength(5);
    for (const a of question.options) {
      for (const b of question.options) {
        if (a === b) continue;
        const hint = tourTwoOptionHint([a, b]);
        expect(hint.length, `${a}/${b}`).toBeGreaterThan(20);
        expect(hint, `${a}/${b}`).not.toMatch(/\d|doğru (cevap|şık)|cevap\s/i);
      }
    }
  });

  it("kartlar ve önermeler aynı kuralı söyler; yanlış önermenin doğrusu yazılı", () => {
    expect(TOUR_CARDS).toHaveLength(2);
    expect(TOUR_CARDS[0]!.back).toContain("|a|");
    expect(Math.cbrt(-27)).toBe(-3);
    expect(TOUR_TRUE_FALSE.map((item) => item.correct)).toEqual([true, false]);
    expect(Math.cbrt(-8)).toBe(-2);
    expect(trueFalseExplanation(TOUR_TRUE_FALSE[1]!)).toMatch(/^✏️ Doğrusu: ³√\(−8\) = −2/);
  });

  it("sonuç ziyaretçinin gerçek cevaplarından: uydurma yüzde yok", () => {
    expect(journeyScore({ questionCorrect: true, truth: { right: 2, total: 2 } })).toMatchObject({ correct: 3, answered: 3, pct: 100 });
    expect(journeyScore({ questionCorrect: false, truth: { right: 1, total: 2 } })).toMatchObject({ correct: 1, pct: 33, line: "3 sorudan 1 doğru" });
    expect(journeyScore({ questionCorrect: null, truth: { right: 0, total: 2 } })).toMatchObject({ correct: 0, answered: 2, pct: 0 });
    expect(journeyScore({ questionCorrect: null, truth: null })).toMatchObject({ answered: 0, pct: null });
  });

  it("önizlemeler kilitli anlatılmaz: her biri kendi kredisiyle (config.ts); hoş geldin hediyesi ile başlanır", () => {
    // Merkezi Kredi (3 Aralık 2026): paket bazlı kilit yok; podcast, çizimli video ve sınav sabahı kâğıdı krediyle açılır.
    expect(JOURNEY_PLUS_PREVIEWS.map((item) => item.id)).toEqual(["podcast", "video", "sheet"]);
    expect(JOURNEY_PLUS_PREVIEWS.map((item) => item.credits)).toEqual([
      CREDIT_COSTS.podcast,
      CREDIT_COSTS.sketch_video,
      CREDIT_COSTS.cram_sheet,
    ]);
    // Önizlemesi olmayan özellikler tek satırda adıyla.
    for (const word of ["sözlü sınav", "yazılı deneme", "canlı sesli öğretmen"]) expect(JOURNEY_PLUS_ALSO.toLocaleLowerCase("tr")).toContain(word);
    expect(JOURNEY_PLUS_ALSO).toMatch(/^Krediyle/);
    const guestText = `${WELCOME_PLAN_POINTS.join(" ")} ${HERO_FOOT.facts.join(" ")} ${JOURNEY_FINAL.title} ${JOURNEY_FINAL.body} ${JOURNEY_PLUS_ALSO}`;
    expect(guestText).not.toMatch(/(?<!Cortex )Plus'ta|Plus'a özel|kilitli|ilk ders(in)? (süresiz )?ücretsiz|süre sınırı olmadan ücretsiz/i);
    expect(JOURNEY_FINAL.title).toContain(WELCOME_GIFT_SENTENCE);
    expect(JOURNEY_FINAL.cta).toBe(WELCOME_CTA);
    expect(journeySignupHref("akademik")).toBe("/kayit?hedef=akademik");
  });

  it("her önizleme neyin kesiti olduğunu söyler; soğuk 'hiçbir dosya yüklenmez' uyarısı yok", () => {
    for (const item of JOURNEY_PLUS_PREVIEWS) expect(item.note.length, item.id).toBeGreaterThan(30);
    // Podcast kesiti turdaki nottan değil, gerçek bir bölümden; kart bunu açıkça yazar.
    expect(JOURNEY_PLUS_PREVIEWS[0]!.note).toMatch(/Gerçek bir bölümden kesit/);
    expect(JOURNEY_PLUS_PREVIEWS[1]!.note).toMatch(/Sessiz önizleme/);
    const copy = withoutComments(read("src/lib/marketing/landing-journey.ts"));
    expect(copy).not.toMatch(/hiçbir dosya yüklenmez|Tanıtım turu:/);
    expect(copy).not.toMatch(/10 saniyede|%100|herkes /i);
  });
});

describe("Plus önizlemelerinin verisi gerçek", () => {
  it("podcast kesiti ürünün motoruyla turdaki dersten yazılan bölümün ardışık iki satırı; süreler ölçülen; ses depoda", () => {
    // 13 Kasım 2026: bölüm ürünün podcast döngüsüyle (senarist + denetçi) turdaki dersten üretildi; kesit hocanın
    // uyarısını (√(x²), x'in işareti) karşılayan iki satır. Bölümün tamamı ve ölçülen süreler kayıtta.
    const lines = tourPodcast.episode.chapters.flatMap((chapter: { lines: { speaker: string; text: string }[] }) => chapter.lines);
    const start = lines.findIndex((line) => line.text === PODCAST.lines[0]!.text);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(PODCAST.lines).toHaveLength(2);
    PODCAST.lines.forEach((line, at) => {
      expect(line.text).toBe(lines[start + at]!.text);
      expect(line.speaker).toBe(lines[start + at]!.speaker);
      expect(line).toEqual(tourPodcast.sample.lines[at]);
    });
    expect(PODCAST.src).toBe(tourPodcast.sample.src);
    expect(PODCAST.durationMs).toBe(tourPodcast.sample.durationMs);
    // Kesit hocanın uyarısının konusu: karenin karekökü ve işaret.
    expect(PODCAST.lines[0]!.text).toContain("√(x²)");
    expect(JOURNEY_PLUS_PREVIEWS[0]!.note).toContain("Köklü Sayılar");
    expect(PODCAST.lines[0]!.startMs).toBe(0);
    expect(PODCAST.lines[1]!.startMs).toBe(PODCAST.lines[0]!.endMs);
    expect(PODCAST.durationMs).toBe(PODCAST.lines[1]!.endMs);
    // Yaklaşık on beş saniye: düğmenin sözüyle aynı.
    expect(PODCAST.durationMs).toBeGreaterThan(13_000);
    expect(PODCAST.durationMs).toBeLessThan(16_000);
    expect(JOURNEY_PLUS_PLAY.podcast).toContain("15 saniyelik");
    const file = `public${PODCAST.src}`;
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeGreaterThan(50_000);
    expect(statSync(file).size).toBeLessThan(400_000);
  });

  it("çizimli video sahneleri ürünün sahne biçiminde; formül adımları ok işaretinden bölünür ve hesap tutar", () => {
    expect(TOUR_SKETCH.scenes).toHaveLength(2);
    for (const scene of TOUR_SKETCH.scenes) {
      expect(SKETCH_DIAGRAM_KINDS).toContain(scene.diagram.diagramKind);
      expect(scene.diagram.items.length).toBeGreaterThanOrEqual(2);
      expect(scene.narration.split(/\s+/).length).toBeLessThanOrEqual(26);
      expect((scene.keyFact ?? "").split(/\s+/).length).toBeLessThanOrEqual(8);
    }
    expect(sketchFormulaSteps(TOUR_SKETCH.scenes[0]!.formula!)).toEqual(["\\sqrt{(-4)^2}", "|−4|", "4"]);
    expect(Math.sqrt((-4) ** 2)).toBe(4);
    expect(sketchFormulaSteps(TOUR_SKETCH.scenes[1]!.formula!)).toEqual(["\\sqrt[3]{-8}", "−2"]);
    expect(Math.cbrt(-8)).toBe(-2);
  });

  it("sınav sabahı kâğıdı turdaki dersten, ürünün derleyicisiyle çıkar", () => {
    const sheet = buildCramSheet({ topics: [{ key: "tur", label: "Kök dışına çıkarma" }], lessons: [{ topicKey: "tur", lesson: TOUR_LESSON }] });
    expect(sheet.empty).toBe(false);
    const kinds = sheet.sections.flatMap((section) => section.items.map((item) => item.kind));
    // 1 Aralık 2026: formül özette durur, konu bölümünde ikinci kez yok.
    expect(sheet.formulas.length).toBeGreaterThan(0);
    expect(kinds).not.toContain("formula");
    expect(kinds).toContain("trap");
  });
});

describe("kurgu: tur ürünün kendi ekranlarını çalıştırır", () => {
  it("tur dosyaları ağ isteği atmaz, sunucu modülü içe aktarmaz", () => {
    for (const path of [
      "src/lib/marketing/landing-journey.ts",
      "src/lib/demo/guest-tour.ts",
      "src/lib/documents/guest-handoff.ts",
      "src/components/landing/futuristic-guided-journey.tsx",
      "src/components/landing/tour/product-screens.tsx",
      "src/components/landing/tour/plus-previews.tsx",
    ]) {
      const source = withoutComments(read(path));
      expect(source, path).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|\/api\/|supabase|server-only|openai/i);
    }
    // Örnek veri yalnız ürünün tiplerini içe aktarır.
    expect(read("src/lib/demo/guest-tour.ts").match(/^import .*$/gm)).toEqual([
      'import type { LessonV3 } from "@/lib/learning/lesson-v3";',
      'import type { PublicQuizQuestion } from "@/lib/learning/exam-quiz";',
      'import type { SketchScene } from "@/lib/learning/video-lesson";',
    ]);
  });

  it("ekranlar ürünün bileşenleridir; tur kendi ders, soru, kart çizimini taşımaz", () => {
    const screens = withoutComments(read("src/components/landing/tour/product-screens.tsx"));
    for (const real of ["<ExamLessonSteps", "<ExamQuizPlay", "<TwoOptionHint", "<FlashCard", "<CardGradeButtons", "<TrueFalseFocusCard"]) {
      expect(screens, real).toContain(real);
    }
    expect(screens).toContain("gradeLessonSectionCheck(");
    // Faz 7: veri seçili branşın (`guestTourContent`); ders yine mühürlü gider, ipucu yine örnek veriden.
    expect(screens).toContain("const content = guestTourContent(props.track);");
    expect(screens).toContain("sealLessonV3ForPlay(lesson)");
    expect(screens).toContain("resolve={content.twoOptionHint}");
    // Uygulamanın kendi kabuk sınıfları: ekranlar üründeki renk ve ölçülerle çizilir.
    expect(screens).toContain('className="tp-app dark cp-sor-root cp-sor-root--session"');
    const journey = withoutComments(read("src/components/landing/futuristic-guided-journey.tsx"));
    for (const old of ["lj-formula", "lj-option", "lj-flip", "lj-truth", "lj-wave", "JOURNEY_LESSON", "JOURNEY_QUESTION", "JOURNEY_PLUS_CARDS"]) {
      expect(journey, old).not.toContain(old);
    }
    // Sunucu eylemi ve tur aynı notlandırma işlevini kullanır.
    expect(read("src/lib/learning/node/actions/grade-check.ts")).toContain("gradeLessonSectionCheck(");
  });

  it("Plus önizlemeleri de ürünün parçalarıdır: karaoke bileşeni, çizim tahtası, kâğıt görünümü ve derleyicisi", () => {
    const previews = withoutComments(read("src/components/landing/tour/plus-previews.tsx"));
    for (const real of ["<PodcastKaraokeLine", "<SketchBoard", "<CramSheetView", "buildCramSheet(", "captionChunks(", "sketchFormulaSteps("]) {
      expect(previews, real).toContain(real);
    }
    // Tarayıcının robot sesi kullanılmaz: kesit gerçek bölümün sesi.
    expect(previews).not.toMatch(/speechSynthesis|SpeechSynthesisUtterance/);
    expect(previews).toContain("src={sample.src}");
    // Tahta ürünün oynatıcı dosyasından dışa aktarılır; kâğıt önizlemede sayfanın ikinci h1'i olmaz.
    expect(read("src/components/parity/video-lesson.tsx")).toContain("export function SketchBoard(");
    const view = read("src/components/parity/cram-sheet-view.tsx");
    expect(view).toContain('const Title = preview ? "h3" : "h1";');
    expect(view).toContain('preview ? "cp-cram cp-cram-preview" : "cp-cram cp-cram-sheet"');
  });

  it("ürün ekranları ve önizlemeler ilk yükte yok: düz import() ile, Suspense sınırı olmadan yüklenir", () => {
    const journey = withoutComments(read("src/components/landing/futuristic-guided-journey.tsx"));
    expect(journey).toContain('import("@/components/landing/tour/product-screens")');
    expect(journey).toContain('import("@/components/landing/tour/plus-previews")');
    expect(journey).toContain('import type { TourScreenProps } from "@/components/landing/tour/product-screens";');
    expect(journey).toContain('import type { TourPlusPreviewProps } from "@/components/landing/tour/plus-previews";');
    expect(journey).not.toMatch(/Suspense|next\/dynamic|React\.lazy|\blazy\(/);
    // Kokpit ilk ekranda: parça ekrana yaklaşınca değil, ziyaretçi kokpite dokununca istenir.
    expect(journey).not.toContain("IntersectionObserver");
    expect(journey).toContain("onPointerEnter={loadScreens}");
    // Uygulamanın büyük stil dosyası yalnız ayrı parçalarda.
    expect(journey).not.toContain("parity-shell.css");
    expect(read("src/components/landing/tour/product-screens.tsx")).toContain('import "@/styles/parity-shell.css";');
    expect(read("src/components/landing/tour/plus-previews.tsx")).toContain('import "@/styles/parity-shell.css";');
  });

  it("parçalar geçişin içinde istenir: stil dosyaları inerken tıklamalar donmaz, ekran stilsiz açılmaz", () => {
    // 12 Kasım 2026, önizleme yayınında ölçüldü: import() olağan bir olayın içinde çağrılınca Next'in kökteki stil
    // bileşeni acil güncellemelerle aynı kümeye giriyor, stil dosyaları inene kadar hiçbir tıklama ekrana
    // yansımıyordu (sekme 1,8 sn). Davranışın kendisini e2e sınar (donusum.spec.ts); burada kalıp tutulur.
    const journey = withoutComments(read("src/components/landing/futuristic-guided-journey.tsx")).replace(/\s+/g, " ");
    for (const chunk of ["product-screens", "plus-previews"]) {
      expect(journey).toContain(`startTransition(() => { void import("@/components/landing/tour/${chunk}")`);
    }
    // Hazır ekran da geçişle yazılır: stil dosyalarıyla aynı kümede işlenir.
    expect(journey).toContain('startTransition(() => setScreens({ status: "ready", View: module.TourProductScreen }))');
    expect(journey).toContain('startTransition(() => setPreviews({ status: "ready", View: module.TourPlusPreview }))');
    // Parça dışında, geçişsiz bir import() kalmadı.
    expect(journey.match(/import\("/g)).toHaveLength(2);
  });
});

describe("ürün ekranları örnek veriyle, istek atmadan çalışır", () => {
  it("konu testi: iki şık ipucu yerel; cevap kilitlenince sonuç bildirilir", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const onQuestion = vi.fn();
    const onDone = vi.fn();
    const { container } = render(<TourProductScreen screen="question" onDone={onDone} onExit={noop} onQuestion={onQuestion} onTruth={noop} />);
    expect(screen.getByText(TOUR_QUIZ[0]!.text)).toBeTruthy();
    click(TWO_OPTION_CHIP);
    const pair = within(container.querySelector(".cp-two") as HTMLElement);
    fireEvent.click(pair.getByRole("button", { name: "A" }));
    fireEvent.click(pair.getByRole("button", { name: "C" }));
    expect(await screen.findByText(/ilk terimin kök dışına hangi işaretle çıktığı/)).toBeTruthy();
    fireEvent.click(screen.getByText("2", { selector: "button *, button" }));
    click(/Kontrol et/);
    expect(onQuestion).toHaveBeenCalledWith(true);
    expect(screen.getByText(TOUR_QUIZ[0]!.explanation!)).toBeTruthy();
    click(/Testi bitir/);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("kartlar: önce çevir, sonra değerlendir; her dokunuşta kart 3B döner; iki karttan sonra biter", () => {
    const onDone = vi.fn();
    const { container } = render(<TourProductScreen screen="cards" onDone={onDone} onExit={noop} onQuestion={noop} onTruth={noop} />);
    expect(screen.queryByRole("group", { name: "Ne kadar bildin?" })).toBeNull();
    const card = container.querySelector("button.cp-exam-flash") as HTMLElement;
    // İlk çizimde dönüş yok; her dokunuş animasyonu yeniden başlatır.
    expect(card.getAttribute("data-turn")).toBeNull();
    click("Kartı çevir, cevabı göster");
    expect(card.getAttribute("data-turn")).toBe("a");
    fireEvent.click(within(screen.getByRole("group", { name: "Ne kadar bildin?" })).getAllByRole("button")[2]!);
    expect(onDone).not.toHaveBeenCalled();
    click("Kartı çevir, cevabı göster");
    expect(card.getAttribute("data-turn")).toBe("b");
    fireEvent.click(within(screen.getByRole("group", { name: "Ne kadar bildin?" })).getAllByRole("button")[2]!);
    expect(onDone).toHaveBeenCalledTimes(1);
    const css = read("src/styles/parity-shell.css");
    expect(css).toMatch(/\.cp-exam-flash\[data-turn\] \{\s*animation: cp-flash-turn-a/);
    expect(css).toMatch(/@keyframes cp-flash-turn-a \{[^}]*rotateY\(180deg\)/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.cp-exam-flash\[data-turn\],/);
  });

  it("doğru/yanlış: iki önerme; sonuç gerçek cevaplardan bildirilir", () => {
    const onTruth = vi.fn();
    const onDone = vi.fn();
    render(<TourProductScreen screen="check" onDone={onDone} onExit={noop} onQuestion={noop} onTruth={onTruth} />);
    click(/^Doğru/);
    click("Sonraki önerme");
    click(/^Doğru/);
    click("Sonucu gör");
    // İlki doğru bilindi, ikincisi (yanlış önerme) "Doğru" denerek kaçırıldı.
    expect(onTruth).toHaveBeenCalledWith(1, TOUR_TRUE_FALSE.length);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("ders: ürünün ders ekranı açılır; anlatım önce, ekranın sonundaki soru yerelde notlanır", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { container } = render(<TourProductScreen screen="lesson" onDone={noop} onExit={noop} onQuestion={noop} onTruth={noop} />);
    expect(container.querySelector(".tp-app .als")).toBeTruthy();
    expect(screen.getByText(TOUR_LESSON.title)).toBeTruthy();
    click(/^Devam et/);
    // Anlatım, formül ve sınav tuzağı soru cevaplanmadan önce ekranda; soru en sonda.
    expect(container.querySelector(".als-formula-card")).toBeTruthy();
    expect(screen.getByText(screenCheck(TOUR_LESSON.screens[0]!)!.prompt)).toBeTruthy();
    click(/Doğru/);
    // Yanlış cevap: ürünün geri bildirimi ("Doğrusu") soruda sorulan yeni sayıyla aynı kuralı yazar.
    expect((await screen.findAllByText(/√\(\(−7\)²\) = \|−7\| = 7/, { selector: ".als *" }, { timeout: 3000 })).length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("Plus önizlemeleri canlı çalışır, istek atmaz", () => {
  it("podcast: oynat düğmesi sesi başlatır, satırlar ve konuşan ses görünür; ses yüklenemezse sessiz akar", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(noop);
    const { container } = render(<TourPlusPreview preview="podcast" />);
    for (const line of PODCAST.lines) expect(screen.getByText(line.text)).toBeTruthy();
    const audio = container.querySelector("audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe(PODCAST.src);
    expect(audio.getAttribute("preload")).toBe("none");
    click(JOURNEY_PLUS_PLAY.podcast);
    expect(play).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".tpp-pod.is-playing")).toBeTruthy();
    expect(screen.getByRole("button", { name: JOURNEY_PLUS_PLAY.pause })).toBeTruthy();
    // İlk satır okunurken kelimeler ürünün karaoke bileşeniyle çizilir.
    expect(container.querySelector('.tpp-pod-line.is-now [data-karaoke="word"]')).toBeTruthy();
    // Ses hata verirse düğme ölü kalmaz: kelimeler sessiz akar ve ekran nedenini söyler.
    fireEvent.error(audio);
    expect(screen.getByText(new RegExp(JOURNEY_PLUS_PLAY.silent.slice(0, 20)))).toBeTruthy();
    expect(screen.getByRole("link", { name: "Örnek dersi aç" }).getAttribute("href")).toBe("/ornek");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("çizimli video: ürünün tahtası kendiliğinden oynar, sahneler sırayla döner, alt yazı akar", () => {
    vi.useFakeTimers();
    const { container } = render(<TourPlusPreview preview="video" />);
    expect(container.querySelector('.cp-video-frame.is-sketch [data-sketch="reel"]')).toBeTruthy();
    expect(screen.getByText(TOUR_SKETCH.scenes[0]!.sceneTitle)).toBeTruthy();
    expect(screen.getByText("Sahne 1/2")).toBeTruthy();
    expect(container.querySelector(".cp-video-caption")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(TOUR_SKETCH.sceneMs + 300);
    });
    expect(screen.getByText("Sahne 2/2")).toBeTruthy();
    expect(screen.getByText(TOUR_SKETCH.scenes[1]!.sceneTitle)).toBeTruthy();
    // Duraklatılınca sahne yerinde kalır.
    click(JOURNEY_PLUS_PLAY.pause);
    act(() => {
      vi.advanceTimersByTime(TOUR_SKETCH.sceneMs * 2);
    });
    expect(screen.getByText("Sahne 2/2")).toBeTruthy();
    expect(screen.getByRole("button", { name: JOURNEY_PLUS_PLAY.video })).toBeTruthy();
  });

  it("sınav sabahı kâğıdı: ürünün görünümü, önizleme kipinde (h3, yazdırma düğmesi yok)", () => {
    const { container } = render(<TourPlusPreview preview="sheet" />);
    const paper = container.querySelector(".tpp-paper .cp-cram.cp-cram-preview") as HTMLElement;
    expect(paper).toBeTruthy();
    expect(paper.querySelector("h1")).toBeNull();
    expect(paper.querySelector("h3#cram-title")).toBeTruthy();
    expect(paper.querySelector(".cp-cram-print")).toBeNull();
    // Baskı kurallarını tetikleyen sınıf önizlemede yok: ana sayfa yazdırılırken kâğıt sayfayı gizlemez.
    expect(container.querySelector(".cp-cram-sheet")).toBeNull();
    // Formüller özette durur, konu bölümünde ikinci kez yazılmaz (29 Kasım 2026); kâğıt yine dolu.
    expect(paper.querySelectorAll(".cp-cram-item, .cp-cram-formula").length).toBeGreaterThanOrEqual(3);
  });
});

describe("kokpit sırası", () => {
  it("not → yol → ürün ekranı → … → Plus; her ürün adımında sıradaki adım düğmesi; ağ isteği yok", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<FuturisticGuidedJourney segmentId="universite" />);
    // Stüdyo sayfanın gövdesine çizilir (13 Kasım 2026). Faz 9.1: tarama ve dersin doğuşu ana sayfada, ders çekirdeğinde.
    const container = document.body;
    // Faz 7: üniversite sekmesi mühendislik branşını açar; not, yol ve önizlemeler o branşın.
    const file = journeyFile("muhendislik");
    const roadmap = journeyRoadmap("muhendislik");

    expect(screen.getByRole("status").textContent).toContain("Adım 1/7");
    // Faz 9.1: örnek not kartı branşın notu; dokununca not ders çekirdeğine gider, tarama ana sayfada başlar.
    expect(document.querySelector(".lj-note-name")?.textContent).toBe(file.name);
    fireEvent.click(document.querySelector("[data-sample-start]")!);
    act(() => {
      vi.advanceTimersByTime(file.absorbMs);
    });
    expect(screen.getByRole("status").textContent).toBe(JOURNEY_DATE.scanned);
    fireEvent.click(screen.getByRole("radio", { name: "14 gün" }));
    act(() => {
      vi.advanceTimersByTime(file.findingsMs);
    });
    // Çekirdekten üç kart doğar; sayılar stüdyonun göstereceği örnek veriden.
    const outputs = [...document.querySelectorAll(".lj-console [data-output]")].map((node) => node.textContent);
    expect(outputs).toEqual(JOURNEY_OUTPUTS.map((output) => `${output.title}${output.meta}`));
    click(/İlk ekranı aç/);

    // Stüdyo dersin ilk ekranında açılır. Ürün ekranı ayrı parça: yüklenince çerçevenin içinde ürünün ders ekranı durur.
    expect(screen.getByText(JOURNEY_COPY.real)).toBeTruthy();
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(container.querySelector(".tp-frame .tp-app .als")).toBeTruthy();

    // Ray yol haritasına (2. adım) yine götürür: seçili sekmenin sınav sözü ve seçilen gün ("Vizene 14 gün var").
    fireEvent.click(screen.getByRole("button", { name: /^Adım 2: / }));
    expect(screen.getByRole("heading", { name: "Yol haritan çıktı" })).toBeTruthy();
    for (const day of roadmap.days) expect(screen.getByText(day.title)).toBeTruthy();
    expect(screen.getByText("Vizene 14 gün var")).toBeTruthy();
    click(nextName(roadmap.cta));
    expect(container.querySelector(".tp-frame .tp-app .als")).toBeTruthy();

    // Adımlar oynanmadan da geçilir; her adımda çerçevenin içindeki ekran ve düğmenin sözü değişir.
    click(nextName(JOURNEY_NEXT_LABEL.lesson));
    expect(container.querySelector('.tp-frame[data-screen="question"]')).toBeTruthy();
    click(nextName(JOURNEY_NEXT_LABEL.question));
    expect(container.querySelector('.tp-frame[data-screen="cards"] .cp-exam-flash')).toBeTruthy();
    click(nextName(JOURNEY_NEXT_LABEL.cards));
    expect(container.querySelector('.tp-frame[data-screen="check"]')).toBeTruthy();
    click(nextName(JOURNEY_NEXT_LABEL.check));

    // Plus: stüdyoda önizlemeler seçiciyle tek tek (her genişlikte); ilk sekme seçili. Podcast sekmesi yalnız branşın
    // kesiti varsa (`DEMO_PODCASTS`).
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const previewList = journeyPlusPreviews("muhendislik");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(previewList.map((item) => `${item.icon}${item.tab}`));
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelectorAll(".lj-plus-badge")).toHaveLength(1);
    previewList.forEach((item, at) => {
      fireEvent.click(tabs[at]!);
      const inner = item.id === "sheet" ? ".tpp-paper" : `[data-preview="${item.id}"]`;
      expect(container.querySelector(`[data-plus-preview="${item.id}"] ${inner}`), item.id).toBeTruthy();
    });
    // Mühendisliğin çizimli videosu ürünün branşa özel sahnesi: kuvvet diyagramı.
    fireEvent.click(tabs[previewList.findIndex((item) => item.id === "video")]!);
    expect(container.querySelector('[data-preview="video"][data-video="reel"] svg[data-archetype="ENGINEERING_PHYSICS_MECHANICS"]')).toBeTruthy();
    expect(screen.getByText(JOURNEY_PLUS_ALSO)).toBeTruthy();

    const signup = screen.getByRole("link", { name: new RegExp(JOURNEY_FINAL.cta) });
    expect(signup.getAttribute("href")).toBe("/kayit?hedef=universite");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("stüdyoda Plus önizlemeleri her genişlikte seçiciyle tek tek (kaydırmasız sahne)", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("min-width"),
        media: query,
        addEventListener: noop,
        removeEventListener: noop,
      })),
    );
    render(<FuturisticGuidedJourney segmentId="lise" />);
    const container = document.body;
    fireEvent.click(screen.getAllByRole("button", { name: /^Adım \d: / })[6]!);
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(screen.getByRole("tablist", { name: "Önizlemeler" })).toBeTruthy();
    expect(container.querySelectorAll(".lj-plus-grid > .lj-plus-card")).toHaveLength(1);
    expect(container.querySelectorAll(".lj-plus-badge")).toHaveLength(1);
  });

  it("doğru/yanlış bitince sonuç halkası gerçek cevaplardan çizilir", async () => {
    render(<FuturisticGuidedJourney segmentId="lise" />);
    const container = document.body;
    fireEvent.click(screen.getAllByRole("button", { name: /^Adım \d: / })[5]!);
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const app = within(container.querySelector(".tp-app") as HTMLElement);
    fireEvent.click(app.getByRole("button", { name: /^Doğru/ }));
    fireEvent.click(app.getByRole("button", { name: "Sonraki önerme" }));
    fireEvent.click(app.getByRole("button", { name: /^Yanlış/ }));
    fireEvent.click(app.getByRole("button", { name: "Sonucu gör" }));
    expect(screen.getByText("2 sorudan 2 doğru")).toBeTruthy();
    expect(screen.getByText("%100")).toBeTruthy();
    click(nextName(JOURNEY_RESULT.cta));
    expect(screen.getByRole("status").textContent).toContain("Adım 7/7");
  });

  it("ilerleme rayındaki her durak tıklanır; tur baştan oynanır", () => {
    render(<FuturisticGuidedJourney segmentId="lise" />);
    const stops = screen.getAllByRole("button", { name: /^Adım \d: / });
    expect(stops).toHaveLength(7);
    fireEvent.click(stops[6]!);
    expect(stops[6]!.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("link", { name: new RegExp(JOURNEY_FINAL.cta) }).getAttribute("href")).toBe("/kayit?hedef=lise");
    click(JOURNEY_COPY.restart);
    expect(screen.getByRole("status").textContent).toContain("Adım 1/7");
  });

  it("çekirdek ve yuva yalnız dosya alır: dosyasız sürükle-bırak taramayı başlatmaz, çekirdeği de yakmaz", () => {
    vi.useFakeTimers();
    const { container } = render(<FuturisticGuidedJourney segmentId="lise" />);
    const core = container.querySelector("[data-core]") as HTMLElement;
    const slot = container.querySelector("[data-own-pick]") as HTMLElement;
    const stage = () => container.querySelector(".lj-core-stage") as HTMLElement;
    for (const target of [core, slot]) {
      fireEvent.dragOver(target, { dataTransfer: { types: ["text/plain"], files: [] } });
      expect(stage().hasAttribute("data-near")).toBe(false);
      expect(slot.className).not.toContain("is-over");
      fireEvent.drop(target, { dataTransfer: { types: ["text/plain"], files: [] } });
    }
    act(() => {
      vi.advanceTimersByTime(JOURNEY_FILE.absorbMs + JOURNEY_FILE.findingsMs);
    });
    expect(stage().getAttribute("data-phase")).toBe("idle");
    expect(document.querySelector(".lj-studio")).toBeNull();
    expect(container.querySelector("[data-guest-document]")).toBeNull();
    // Örnek not kartına (ya da çekirdeğe) dokununca not çekirdeğe gider.
    fireEvent.click(core);
    act(() => {
      vi.advanceTimersByTime(JOURNEY_FILE.absorbMs);
    });
    expect(stage().getAttribute("data-phase")).toBe("scanning");
  });

  it("seçili profil turun branşını değiştirir: her profil kendi branşının notunu ve sınav sözünü görür", () => {
    // Faz 7 (20 Kasım 2026): örnek not artık tek değil. Faz 9: konsolun bağlam satırı kalktı. Faz 9.1: branşın notu
    // örnek not kartında, profil kartın `data-segment`inde.
    for (const segment of AUDIENCE_SEGMENTS) {
      expect(journeyGoals(segment.examWord)[0]).toBe(`${segment.examWord} 7 gün var`);
    }
    expect(new Set(GUEST_TRACK_IDS.map((id) => guestDemoTrack(id).file)).size).toBe(4);
    expect(audienceSegment("universite").examWord).toBe("Vizene");
    const { container, rerender } = render(<FuturisticGuidedJourney segmentId="lise" />);
    const card = () => container.querySelector(".lj-console") as HTMLElement;
    expect(container.querySelector(".lj-note-name")?.textContent).toBe(guestDemoTrack("lise").file);
    expect(card().getAttribute("data-segment")).toBe("lise");
    rerender(<FuturisticGuidedJourney segmentId="akademik" />);
    expect(card().getAttribute("data-segment")).toBe("akademik");
    expect(container.querySelector("section#nasil")?.getAttribute("data-track")).toBe("hukuk");
    // Örnek not kartı da branşın: hukukta anayasa notu.
    expect(container.querySelector(".lj-note-name")?.textContent).toBe(journeyFile("hukuk").name);
    rerender(<FuturisticGuidedJourney segmentId="tus" />);
    expect(container.querySelector(".lj-note-name")?.textContent).toBe(journeyFile("tus").name);
    expect(trackForSegment("tus")).toBe("tus");
    // Kartın başlığı ekran okuyucuda; canlı etiketi ve görünen tur başlığı yok (Faz 9).
    expect(screen.getByRole("heading", { level: 2, name: JOURNEY_COPY.card })).toBeTruthy();
    expect(container.querySelector(".lj-live, .lj-context")).toBeNull();
  });
});

describe("birinci adım: misafirin kendi dosyası", () => {
  const pdf = () => new File([new Uint8Array(2048)], "Anatomi_vize_notu.pdf", { type: "application/pdf" });

  it("iki yol: hazır örnek not ve kendi dosyan; dosya seçici ürünün kabul ettiği türleri alır", () => {
    const { container } = render(<FuturisticGuidedJourney segmentId="lise" />);
    // Kartın adı ne yaptığını ve hazır bir örnek not olduğunu söyler.
    expect(screen.getByRole("button", { name: `${JOURNEY_FILE.send}: Köklü_Sayılar_Ders_Notu.pdf, 6 sayfa` })).toBeTruthy();
    expect(container.querySelector(".lj-note")?.textContent).toBe(`PDFKöklü_Sayılar_Ders_Notu.pdf6 sayfa${JOURNEY_FILE.grip}`);
    expect(screen.getByRole("button", { name: new RegExp(`^${JOURNEY_OWN.pick}`) })).toBeTruthy();
    const input = container.querySelector("input[data-guest-input]") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.multiple).toBe(true);
    for (const kind of [".pdf", ".docx", ".pptx", ".jpg", ".png"]) expect(input.accept).toContain(kind);
  });

  it("dosya seçilince sunucuya gitmez; onay kartı açılır ve kayıt bağlantısı dosyayı kuruluma taşır", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { container } = render(<FuturisticGuidedJourney segmentId="universite" />);
    const input = container.querySelector("input[data-guest-input]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [pdf()] } });
    expect(await screen.findByText(ownReadyTitle(["Anatomi_vize_notu.pdf"]))).toBeTruthy();
    const card = container.querySelector("[data-guest-document]") as HTMLElement;
    // Merkezi Kredi (3 Aralık 2026): sayfa sınırı yerine belge kademesi (config.ts).
    expect(within(card).getByText(JOURNEY_OWN.body).textContent).toContain(DOCUMENT_TIER_LINE);
    const link = within(card).getByRole("link", { name: new RegExp(JOURNEY_OWN.cta) });
    expect(link.getAttribute("href")).toBe(`/kayit?hedef=universite&kaynak=belge&next=${encodeURIComponent(GUEST_DOCUMENT_NEXT)}`);
    // jsdom'da IndexedDB yok: kart dosyanın saklanamadığını söyler (verilmeyen söz yok).
    expect(within(card).getByText(JOURNEY_OWN.notKept)).toBeTruthy();
    // İşaret sekme oturumunda: kayıttan dönünce kart yeniden görünür.
    expect(JSON.parse(window.sessionStorage.getItem("cp:guest-doc") ?? "{}").names).toEqual(["Anatomi_vize_notu.pdf"]);
    // Son adımdaki kayıt düğmesi de belgeyi taşır.
    fireEvent.click(screen.getAllByRole("button", { name: /^Adım \d: / })[6]!);
    const final = screen.getByRole("link", { name: new RegExp(JOURNEY_FINAL.ctaWithDocument) });
    expect(final.getAttribute("href")).toContain("kaynak=belge");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("örnek tur dosya bekletilirken de oynanır; dosya kaldırılınca iki kapı geri gelir", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<FuturisticGuidedJourney segmentId="lise" />);
    fireEvent.change(container.querySelector("input[data-guest-input]") as HTMLInputElement, { target: { files: [pdf()] } });
    await screen.findByText(ownReadyTitle(["Anatomi_vize_notu.pdf"]));
    click(JOURNEY_OWN.remove);
    expect(container.querySelector("[data-guest-document]")).toBeNull();
    expect(window.sessionStorage.getItem("cp:guest-doc")).toBeNull();
    expect(screen.getByRole("button", { name: new RegExp(`^${JOURNEY_OWN.pick}`) })).toBeTruthy();
    fireEvent.change(container.querySelector("input[data-guest-input]") as HTMLInputElement, { target: { files: [pdf()] } });
    await screen.findByText(ownReadyTitle(["Anatomi_vize_notu.pdf"]));
    // "Önce örnek turu oyna": örnek not doğrudan çekirdekte taranır, sınav günü sorulur.
    click(JOURNEY_OWN.playSample);
    expect(container.querySelector(".lj-console [data-scan-findings]")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: JOURNEY_DATE.title })).toBeTruthy();
    expect(container.querySelector("[data-guest-document]")).toBeNull();
  });

  it("okunamayan tür reddedilir ve nedeni söylenir", async () => {
    const { container } = render(<FuturisticGuidedJourney segmentId="lise" />);
    fireEvent.change(container.querySelector("input[data-guest-input]") as HTMLInputElement, {
      target: { files: [new File(["x"], "oyun.exe", { type: "application/octet-stream" })] },
    });
    expect((await screen.findByRole("alert")).textContent).toContain("oyun.exe bu türde okunamıyor");
    expect(container.querySelector("[data-guest-document]")).toBeNull();
  });

  it("kayıt bağlantısı: belgesiz düz, belgeyle kaynak=belge ve kurulum hedefi", () => {
    expect(journeySignupHref("lise")).toBe("/kayit?hedef=lise");
    expect(journeySignupHref("yks-lgs", { withDocument: true })).toBe("/kayit?hedef=yks-lgs&kaynak=belge&next=%2Fdeneme-sinavlari%2Folustur");
    expect(ownReadyTitle(["a.pdf", "b.jpg", "c.jpg"])).toBe("3 dosya taramaya hazır!");
  });
});

describe("görünüm kuralları", () => {
  const css = read("src/styles/landing-journey.css");

  it("yazı 12 px altına inmez, dokunma alanı 44 px, hareket azaltmada durur", () => {
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)rem/g)].map((match) => Number(match[1]));
    expect(sizes.length).toBeGreaterThan(15);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.75);
    for (const selector of [".lj-stop", ".lj-cta", ".lj-next", ".lj-plus-tab"]) {
      const rule = css.match(new RegExp(`\\${selector} \\{[^}]*\\}`))?.[0] ?? "";
      const height = Number(rule.match(/min-height:\s*([\d.]+)rem/)?.[1] ?? 0);
      expect(height, selector).toBeGreaterThanOrEqual(2.75);
    }
    expect(css).toMatch(/\.lj-ghost,\n\.lj-chip \{[^}]*min-height: 2\.75rem/);
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    // Dolu düğme kâğıt beyazı, yazısı mürekkep (ikinci tur: mavi düğme kalktı).
    expect(css).toMatch(/\.lj-cta \{[^}]*background: var\(--lj-paper\);[^}]*color: var\(--lj-paper-ink\)/);
    // "Sıradaki adım" düğmesi şeritten çerçeveli, dolu değil: çerçevedeki ürün düğmeleriyle yarışmaz.
    expect(css).toMatch(/\.lj-next \{[^}]*var\(--lj-ribbon\) border-box;/);
    const previews = read("src/styles/tour-previews.css");
    const previewSizes = [...previews.matchAll(/font-size:\s*([\d.]+)rem/g)].map((match) => Number(match[1]));
    expect(Math.min(...previewSizes)).toBeGreaterThanOrEqual(0.75);
    expect(previews).toMatch(/\.tpp-play \{[^}]*min-height: 2\.75rem/);
    expect(previews).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("uygulama çerçevesi ürün ekranının görünüşüne dokunmaz; yalnız yerleşimi sığdırır", () => {
    const frame = withoutComments(read("src/styles/tour-product.css"));
    expect(frame).toMatch(/\.tp-app\.cp-sor-root \{[^}]*min-height: 0;/);
    expect(frame).toMatch(/\.tp-app \.als-top \{\s*position: static;/);
    // Çerçevenin içinde renk, yazı tipi ya da kenar kuralı yok: onlar ürünün kendi dosyalarından gelir.
    const inside = frame.split("}").filter((block) => /\.tp-app[ .]/.test(block.split("{")[0] ?? ""));
    for (const block of inside) expect(block).not.toMatch(/(^|\s)(color|background|font-family|border(-color)?):/);
    expect(frame).toMatch(/\.tp-app \.als-top button \{[^}]*min-height: 2\.75rem;/);
  });

  it("ana sayfa: kahraman ve kokpit tek ekranda; planlar ve SSS sonda; eski ara bölümler geri gelmedi", () => {
    const page = withoutComments(read("src/components/landing/landing-page.tsx"));
    expect(page).toMatch(/<AudienceHero[ />]/);
    for (const removed of ["<PlusMonth", "<AdvantageShowcase", "<AdvantageComparison", "<FeatureReel", "<HeroScene", "lp-proof", "lp-flow", "lp-bento"]) {
      expect(page, removed).not.toContain(removed);
    }
    expect(page.indexOf("<AudienceHero />")).toBeLessThan(page.indexOf('id="planlar"'));
    expect(page.indexOf('id="planlar"')).toBeLessThan(page.indexOf("lp-faq"));
    // Tur "Nasıl çalışır" çapasını taşır ve kahramanın içindedir.
    expect(read("src/components/landing/futuristic-guided-journey.tsx")).toContain('id="nasil" className="lj"');
    const hero = withoutComments(read("src/components/landing/audience-hero.tsx"));
    expect(hero).toContain('<div className="hm-hero-cockpit">');
    // Faz 9: tek seçici turun üstünde, kahramanın altındaki tek satır turun altında.
    expect(hero.indexOf("<AudiencePicker")).toBeLessThan(hero.indexOf("<FuturisticGuidedJourney"));
    expect(hero.indexOf("<FuturisticGuidedJourney")).toBeLessThan(hero.indexOf("HERO_FOOT.facts.map"));
    expect(existsSync("src/components/landing/audience-tabs.tsx")).toBe(false);
    // Durağan sahne ve film şeridi dosyaları silindi.
    expect(existsSync("src/components/landing/hero-scene.tsx")).toBe(false);
    expect(existsSync("src/components/landing/feature-reel.tsx")).toBe(false);
  });

  it("kanıt kartı ve tam karşılaştırma Özellikler sayfasında; kısa sürümün bağlantısı oraya gider", () => {
    const features = withoutComments(read("src/app/ozellikler/page.tsx"));
    expect(features).toContain("<AdvantageShowcase />");
    expect(features).toContain("<AdvantageComparison />");
    const sections = read("src/components/marketing/advantage-sections.tsx");
    expect(sections).toContain('<section id="farklar"');
    expect(sections).toContain('href="/ozellikler#farklar"');
    expect(sections).not.toContain('href="/#farklar"');
    // Menü sabit: sayfa içi bağlantının hedefi çubuğun altında kalmaz.
    expect(read("src/styles/parity-marketing.css")).toMatch(/section\[id\] \{\s*scroll-margin-top: 5\.5rem/);
  });

  it("üst menü: logo çekirdeği, şerit ve kaydırmada sabit; kayıt telefonda da görünür", () => {
    const header = read("src/components/marketing/parity-site-header.tsx");
    expect(header).toContain('<CortexMark size={40} priority className="mkh-mark" />');
    expect(header).toContain('className="mkh-rail"');
    // P14 (ui.v2.tanitim): sınıf bayrağa göre seçilir; bayrak kapalıyken ana düğme, telefonda da görünür.
    expect(header).toContain('"mk-btn-primary mkh-cta"');
    expect(header).toContain('"inline-flex min-h-[44px] items-center whitespace-nowrap px-3.5 text-sm sm:px-4"');
    expect(header).not.toMatch(/mk-btn-primary hidden/);
    const shell = read("src/styles/parity-marketing.css");
    expect(shell).toMatch(/:is\(\.cinematic-home, \.cinematic-marketing\) > header\.mkh \{\s*position: sticky;\s*top: 0;/);
    expect(shell).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.mkh-halo,/);
  });
});
