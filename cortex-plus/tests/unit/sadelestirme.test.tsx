// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import { gradeSectionCheck } from "@/lib/learning/lesson-play";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import { lessonRevisit, markRevisit, readyLessonAfter } from "@/lib/learning/lesson-revisit";
import { readLessonV3, screenCheck } from "@/lib/learning/lesson-v3";
import { ResultScreen } from "@/components/parity/exam-node/result";
import type { NodeLifecycle } from "@/components/parity/exam-node/use-node-lifecycle";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { PrepRadio } from "@/components/parity/prep-radio";
import { focusStepNeeded, MATERIAL_READY } from "@/lib/learning/exam-wizard-copy";
import { NEXT_MORE_LABEL, PREP_TOOLS_LABEL } from "@/lib/learning/prep-view";

/*
  Sadeleştirme (29 Kasım 2026, ürün sahibinin canlı kullanıcı testi): her ekranda tek baskın eylem, yardımcı araçlar tek
  menüde ve etiketli, sıfır üst üste binme. Hiçbir özellik silinmedi; yalnız gruplandı.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/prep-1",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const read = (path: string) => readFileSync(path, "utf8");

/* ───────────── 1. Çalışma yolu ───────────── */

const NODES: HomeNode[] = [
  { id: "n0", kind: "lesson", title: "Ders", dayIndex: 1, sortOrder: 0, status: "done", sessionMeta: { topicTitle: "Hücre" } },
  { id: "n1", kind: "quiz", title: "Konu testi", dayIndex: 1, sortOrder: 1, status: "ready", sessionMeta: { topicTitle: "Hücre" } },
  { id: "n2", kind: "flashcards", title: "Kartlarla tekrar", dayIndex: 2, sortOrder: 2, status: "locked", sessionMeta: { topicTitle: "Hücre" } },
  { id: "n3", kind: "true_false", title: "Doğru / Yanlış", dayIndex: 2, sortOrder: 3, status: "locked", sessionMeta: { topicTitle: "Hücre" } },
  { id: "n4", kind: "podcast", title: "Podcast", dayIndex: 3, sortOrder: 4, status: "locked", sessionMeta: { topicTitle: "Hücre" } },
];

function home(extra: Partial<Parameters<typeof ExamPrepHome>[0]> = {}) {
  return render(
    <ExamPrepHome
      prepId="prep-1"
      title="Biyoloji Hazırlığı"
      examType="YKS"
      examDate={null}
      daysLabel=""
      progressPct={20}
      nodes={NODES}
      hasTopic
      needsIntro={false}
      startHref="/deneme-sinavlari"
      topicLabels={["Hücre"]}
      materials={[]}
      {...extra}
    />,
  );
}

describe("çalışma yolu", () => {
  it("üst çubukta tek etiketli 'Araçlar'; etiketsiz simge yok", () => {
    home();
    const toolbar = screen.getByRole("toolbar", { name: "Hazırlık işlemleri" });
    const controls = toolbar.querySelectorAll("a, button");
    expect(controls).toHaveLength(1);
    expect(controls[0]!.textContent?.trim()).toBe(PREP_TOOLS_LABEL);
    expect(controls[0]!.getAttribute("aria-label")).toBeNull();
  });

  it("tek ilerleme göstergesi: Hazırlık ve Tamamlama yan yana değil", () => {
    const { container } = home();
    const progress = container.querySelector('[data-testid="prep-progress"]')!;
    expect(progress.textContent).toMatch(/Tamamlama: %\d+/);
    expect(progress.textContent).not.toMatch(/Hazırlık:/);
    expect(progress.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
  });

  it("araçlar pencerede etiketleriyle: düello, sabah kâğıdı, ikiz sınav, sınıfla paylaş, öğretmene sor, soru çöz", () => {
    home();
    expect(screen.queryByRole("link", { name: /Düello/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: PREP_TOOLS_LABEL }));
    const dialog = screen.getByRole("dialog");
    for (const label of [/Düello/, /Sınav Sabahı Kağıdı/, /İkiz Sınav/, /öğretmene sor/, /Soru çöz/, /yeniden çöz/]) {
      expect(dialog.textContent).toMatch(label);
    }
    expect(screen.getByRole("button", { name: "Sınıfla Paylaş" })).toBeTruthy();
    // Her satırın görünür yazısı var.
    for (const item of dialog.querySelectorAll(".cp-prep-sheet-list a, .cp-prep-sheet-list button")) {
      expect(item.textContent?.trim().length ?? 0).toBeGreaterThan(2);
    }
  });

  it("araçlar penceresi: her satırda tek SVG simge, emoji yok; başlık sola hizalı (boş yer tutucu yok)", () => {
    home();
    fireEvent.click(screen.getByRole("button", { name: PREP_TOOLS_LABEL }));
    const dialog = screen.getByRole("dialog");
    for (const item of dialog.querySelectorAll(".cp-prep-sheet-list a, .cp-prep-sheet-list button")) {
      expect(item.textContent ?? "", item.textContent ?? "").not.toMatch(/\p{Extended_Pictographic}/u);
      expect(item.querySelectorAll("svg"), item.textContent ?? "").toHaveLength(1);
    }
    const bar = dialog.querySelector(".cp-prep-sheet-bar")!;
    expect(bar.getAttribute("data-pane")).toBe("menu");
    expect(bar.firstElementChild?.tagName).toBe("H2");
    const css = read("src/styles/prep-home-cx.css");
    expect(css).toMatch(/\.cp-prep-sheet-bar\[data-pane="menu"\] h2 \{\s*margin: 0;\s*padding: 0;\s*text-align: left;/);
  });

  it("sıradaki kartında tek baskın 'Devam et'; ikincil seçimler görünür yazılı 'Diğer' menüsünde", () => {
    const { container } = home();
    const card = container.querySelector(".cp-path-next--focus")!;
    expect(card.querySelectorAll(".cp-exam-continue--primary")).toHaveLength(1);
    const more = screen.getByRole("button", { name: NEXT_MORE_LABEL });
    expect(more.textContent).toContain("Diğer");
    expect(card.querySelector(".cx-next-secondary")?.textContent).toMatch(/Başka birini seç/);
  });

  it("sıradaki olmayan her adımın adı görünür (kilitli adımlar boş satır gibi durmaz)", () => {
    const { container } = home();
    for (const toggle of container.querySelectorAll('.cp-path-section-toggle[aria-expanded="false"]')) fireEvent.click(toggle);
    const titles = [...container.querySelectorAll('[data-testid="path-node-title"]')].map((node) => node.textContent);
    expect(titles.length).toBeGreaterThanOrEqual(3);
    for (const title of titles) expect(title?.trim().length ?? 0).toBeGreaterThan(2);
  });

  it("seviye tespiti düğümünün (bayrak) adı görünür", () => {
    const { container } = home({ introPending: true });
    const titles = [...container.querySelectorAll('[data-testid="path-node-title"]')].map((node) => node.textContent);
    expect(titles).toContain("Seviye tespiti");
  });

  it("kaynak: kart her genişlikte akışta, yolun başında (yapışkan/sabit değil); üst çubuk her sayfada aynı", () => {
    const css = read("src/styles/prep-home-cx.css");
    // Kural medya sorgusunun dışında: telefonda da geçerli.
    expect(css).toMatch(/\*\/\s*\.cp-prep-layout \.cp-prep-main \{\s*display: flex;\s*flex-direction: column;\s*\}/);
    expect(css).toMatch(/order: -1;\s*position: static;/);
    expect(css).not.toMatch(/position: fixed;\s*left: var\(--cx-gutter\)/);
    expect(css).not.toMatch(/--cp-next-h/);
    expect(read("src/components/parity/exam-prep-home.tsx")).not.toMatch(/ResizeObserver/);
    // Üst çubuk her sayfada aynı (kabuk.spec): "Başla" cam ikincil düğme, hazırlık sayfasında da durur.
    expect(css).not.toMatch(/\.cp-sor-root--minimal-top \.cx-home-start/);
  });

  it("radyo girişi menüde; çubuk dışarıdan açılır", () => {
    const onOpenChange = vi.fn();
    const items = [{ id: "a", title: "Bölüm", topicLabel: "Hücre" }] as never;
    const { rerender } = render(<PrepRadio prepId="p" prepTitle="T" items={items} hideEntry open={false} onOpenChange={onOpenChange} />);
    expect(screen.queryByTestId("prep-radio-entry")).toBeNull();
    rerender(<PrepRadio prepId="p" prepTitle="T" items={items} hideEntry open onOpenChange={onOpenChange} />);
    expect(document.querySelector(".cp-prep-radio-bar, [data-testid=prep-radio-bar]")).toBeTruthy();
  });
});

/* ───────────── 2. Ders bitiş kartı ───────────── */

const noop = () => undefined;
const asyncNoop = async () => undefined;
function life(extra: Record<string, unknown> = {}): NodeLifecycle {
  return {
    prepId: "prep-1",
    kind: "lesson",
    topicId: "topic-1",
    rewriteHref: "/x",
    beginRewrite: asyncNoop,
    resumeEnabled: false,
    isOral: false,
    stage: "result",
    setStage: noop,
    payload: { type: "lesson", title: "Ders" },
    attemptId: null,
    setIndex: noop,
    setAnswers: noop,
    setCardOffer: noop,
    setCardRepeat: noop,
    cardSummary: null,
    setCardSummary: noop,
    score: { score: 4, total: 5, retried: 0 },
    spentMinutes: () => 7,
    oralGrade: null,
    nextHref: "/sonraki",
    levelHint: null,
    topicGain: null,
    pathChange: null,
    reviewScheduled: null,
    gainOpen: false,
    setGainOpen: noop,
    feedback: null,
    setFeedback: noop,
    feedbackLoading: false,
    podcastLoading: false,
    setPodcastCheckOpen: noop,
    lessonPodcast: null,
    setLessonPodcast: noop,
    lessonPodcastStatusId: null,
    lessonPodcastAudioReady: false,
    setLessonPodcastAudioReady: noop,
    isTimedExam: false,
    start: asyncNoop,
    loadLessonPodcast: asyncNoop,
    loadFeedback: asyncNoop,
    structuredLesson: null,
    unscored: false,
    heroScore: 4,
    heroTotal: 5,
    mood: null,
    rewritePending: false,
    regenerateHref: null,
    restudyNextHref: null,
    ...extra,
  } as unknown as NodeLifecycle;
}

describe("ders bitiş kartı", () => {
  const lessonResult = {
    attemptId: "a1", nodeId: "n1", score: { score: 1, total: 2, retried: 0 },
    heroScore: 1, heroTotal: 2, nextHref: "/deneme-sinavlari/prep-1/dugum/n2",
    lessonRevisitItems: [
      { sectionIndex: 2, title: "Payda", prompt: "Payda neyi gösterir?", status: "review", text: "Eş parçaları say.",
        reason: "Payda, bütünün kaç eş parçaya ayrıldığını gösterir." },
      { sectionIndex: 4, title: "Pay", prompt: "Pay neyi gösterir?", status: "correct", text: "Seçilen parçaları say.",
        reason: "Pay, seçilen parça sayısıdır." },
    ],
  };

  it("K016 · iki cevabın notu ders sonundaki kısa tekrarı belirler, hazır ders açık kalır", () => {
    const lesson = readLessonV3({
      format: 3, title: "Kesirler",
      screens: ["Payda", "Pay"].map((heading, index) => ({
        heading, blocks: [{ type: "check", check: {
          type: "mcq", prompt: index ? "Pay neyi gösterir?" : "Payda neyi gösterir?",
          options: ["Seçilen parçalar", "Toplam eş parça", "Bütün sayısı", "Etiket"],
          answerIndex: index ? 0 : 1,
          explanation: index ? "Pay, seçilen parça sayısıdır." : "Payda, bütünün kaç eş parçaya ayrıldığını gösterir.",
        } }],
      })),
    })!;
    const marks = lesson.screens.reduce((prior, section, index) => {
      const check = screenCheck(section)!;
      return markRevisit(prior, index, check.prompt, gradeSectionCheck(check, { pick: 0 }), false);
    }, {});
    const sealed = sealLessonV3ForPlay(lesson);
    expect(JSON.stringify(sealed)).not.toContain("answerIndex");
    const items = lessonRevisit(sealed, marks);
    expect(items.map(item => [item.title, item.status])).toEqual([["Payda", "review"], ["Pay", "correct"]]);
    const readyLessonId = readyLessonAfter([
      { id: "n1", kind: "lesson", status: "done", sortOrder: 1 },
      { id: "n2", kind: "lesson", status: "ready", sortOrder: 2 },
    ], "n1");
    render(<ResultScreen life={life({ ...lessonResult, readyLessonId, lessonRevisitItems: items })} />);
    fireEvent.click(screen.getByRole("button", { name: /Eksiklerimi pekiştir.*2 dk/ }));
    expect(screen.getByText("Payda neyi gösterir?")).toBeTruthy();
    expect(screen.queryByText("Pay neyi gösterir?")).toBeNull();
    expect(screen.getByRole("link", { name: "Sonraki ders" }).getAttribute("href")).toBe(lessonResult.nextHref);
    expect(screen.getByText(/Sınavla bitir/).closest("details")?.open).toBe(false);
  });

  it("K016 · ölçülen iki kavram ayrılır, ücretsiz kısa tekrar ve sonraki ders birbirini zorunlu kılmaz", () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const { container } = render(<ResultScreen life={life({ ...lessonResult, readyLessonId: "n2" })} />);
    const summary = screen.getByLabelText("Bu dersteki yanıtların");
    expect(screen.getByText("Doğru yanıtladın").nextElementSibling?.textContent).toBe("Pay");
    expect(screen.getByText("Tekrar önerisi").nextElementSibling?.textContent).toBe("Payda");
    expect(summary.textContent).not.toMatch(/öğrendin|hâkimiyet/i);
    const next = screen.getByRole("link", { name: "Sonraki ders" });
    expect(next.getAttribute("href")).toBe(lessonResult.nextHref);
    expect(container.querySelectorAll(".cp-exam-continue--primary")).toHaveLength(1);
    expect(screen.getByText(/Sınavla bitir/).closest("details")?.open).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Eksiklerimi pekiştir.*2 dk/ }));
    expect(screen.getByText("Payda neyi gösterir?")).toBeTruthy();
    const compare = screen.getByText("Gerekçeyle karşılaştır").closest("details")!;
    expect(compare.open).toBe(false);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Dört parçaya ayırdım" } });
    fireEvent.click(screen.getByText("Gerekçeyle karşılaştır"));
    expect(compare.open).toBe(true);
    expect(compare.textContent).toContain(lessonResult.lessonRevisitItems[0]!.reason);
    expect(next.getAttribute("href")).toBe(lessonResult.nextHref);
    fireEvent.click(screen.getByText("Tekrarı kapat"));
    expect(screen.queryByDisplayValue("Dört parçaya ayırdım")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("K016 · sınava giden veya doğrulanmamış adımı ders diye sunmaz, aynı hazırlık planına dönüş vardır", () => {
    for (const readyLessonId of ["n3", null]) {
      render(<ResultScreen life={life({ ...lessonResult, readyLessonId })} />);
      expect(screen.queryByText("Sonraki ders")).toBeNull();
      expect(screen.getByRole("link", { name: "Sıradaki adıma geç" }).getAttribute("href")).toBe(lessonResult.nextHref);
      expect(screen.getByRole("link", { name: "Planıma dön" }).getAttribute("href")).toBe("/deneme-sinavlari/prep-1");
      cleanup();
    }
  });

  it("K016 · soru çözülmemişse veya kavram kaydı yoksa puandan ders özeti üretilmez", () => {
    for (const data of [{ score: { score: 0, total: 0, retried: 0 } }, { lessonRevisitItems: [] }]) {
      render(<ResultScreen life={life({ ...lessonResult, ...data })} />);
      expect(screen.queryByLabelText("Bu dersteki yanıtların")).toBeNull();
      expect(screen.queryByText(/Eksiklerimi pekiştir/)).toBeNull();
      cleanup();
    }
  });

  it("1 baskın düğme + en çok 2 ikincil; altı seçeneğin hepsi duruyor", () => {
    const { container } = render(<ResultScreen life={life()} />);
    const actions = container.querySelector('[data-testid="result-actions"]')!;
    const primaries = container.querySelectorAll(".cp-exam-continue--primary");
    expect(primaries).toHaveLength(1);
    expect(primaries[0]!.textContent).toBe("Sıradaki adıma geç");
    // Görünür ikincil: "Dersi tekrarla" ve "Diğer seçenekler".
    const secondary = actions.querySelector(".cp-result-secondary")!;
    const visible = [...secondary.children].map((child) =>
      child.tagName === "DETAILS" ? child.querySelector("summary")!.textContent?.trim() : child.textContent?.trim(),
    );
    expect(visible).toEqual(["Dersi tekrarla", "Diğer seçenekler"]);
    const more = container.querySelector('[data-testid="result-more"]') as HTMLDetailsElement;
    expect(more.open).toBe(false);
    for (const label of ["Sınavla bitir", "Farklı anlat", "Eğitmeninden geri bildirim", "Şimdi dinle", "Arkadaşına meydan oku"]) {
      expect(more.textContent).toContain(label);
    }
  });

  it("konu kazancı varsa tek baskın düğme 'Devam et' (önce kazanç kartı)", () => {
    const setGainOpen = vi.fn();
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const { container } = render(<ResultScreen life={life({ topicGain: { topic: "Hücre", gain: 12, now: 60 }, setGainOpen })} />);
    const primaries = container.querySelectorAll(".cp-exam-continue--primary");
    expect(primaries).toHaveLength(1);
    fireEvent.click(primaries[0]!);
    expect(setGainOpen).toHaveBeenCalledWith(true);
  });
});

/* ───────────── 3. Kurulum sihirbazı ───────────── */

describe("kurulum sihirbazı", () => {
  const wizard = read("src/components/parity/exam-create-wizard.tsx");

  it("odak adımı yalnız birden çok konuda", () => {
    expect(focusStepNeeded(0)).toBe(false);
    expect(focusStepNeeded(1)).toBe(false);
    expect(focusStepNeeded(2)).toBe(true);
    expect(wizard).toContain('onClick={() => (focusStepNeeded(topics.length) ? setStep("focus") : openPlan())}');
  });

  it("eşit odakta konu satırları işaretsiz (ikisi aynı anda seçili görünmez)", () => {
    expect(wizard).toContain("const on = !equalFocus && focusTopics.includes(topic);");
    expect(wizard).not.toContain("const on = equalFocus || focusTopics.includes(topic);");
  });

  it("materyal: aynı anda tek ekleme paneli (telefon da aynı anahtarda); hazır notu satır içinde", () => {
    expect(wizard).not.toMatch(/const \[phoneOpen, setPhoneOpen\]/);
    expect(wizard).toContain('useState<"none" | "phone" | "paste" | "url" | "curriculum">(firstSetup?.curriculum ? "curriculum" : "none")');
    expect(wizard).toContain('{importPanel === "phone" ? (');
    expect(wizard).not.toContain('toast.success("Materyalin hazır."');
    expect(MATERIAL_READY).toBe("Materyalin hazır.");
    expect(read("src/styles/exam-create-wizard.css")).toMatch(/\.apw \.apw-step\[data-panel-open\] > \.apw-cta \{\s*position: static;/);
  });

  it("başlat: tek tıklamada yol; push sonrası refresh yok, düğme sayfa değişene kadar kilitli, yedek tam geçiş", () => {
    const start = wizard.slice(wizard.indexOf("async function startPlan()"));
    const body = start.slice(0, start.search(/\r?\n  \}\r?\n/) + 4);
    expect(body).not.toContain("router.refresh()");
    expect(body).toContain("router.push(href)");
    expect(body).toContain("window.location.assign(href)");
    expect(body).toContain("startingRef.current");
  });
});

/* ───────────── 4. Ders ve soru içi ───────────── */

describe("ders ve soru içi", () => {
  it("'Farklı anlat' satırı çubuğun altında kalmaz: kaydırma hedefi o satır", () => {
    const steps = read("src/components/parity/exam-lesson-steps.tsx");
    expect(steps).toContain('root.querySelector<HTMLElement>(".als-reexplain") ?? explain[explain.length - 1]');
  });

  it("bekleme kartı: 'Okuduklarımla bitir' biçimli düğme, noktalardan ayrık", () => {
    const css = read("src/styles/exam-lesson-steps.css");
    expect(css).toMatch(/\.als-building \.als-primary \{[^}]*margin-top: 1\.25rem;/);
    expect(css).toMatch(/\.als-building \{\s*display: flex;\s*flex-direction: column;/);
  });

  it("soru geçişinde sayfa en üste döner", async () => {
    const QUIZ = {
      type: "quiz",
      questions: [
        { text: "Birinci soru?", options: ["Doğru", "Yanlış"], correct: ["Doğru"], multi: false, explanation: "Açıklama." },
        { text: "İkinci soru?", options: ["Bir", "İki"], correct: ["Bir"], multi: false, explanation: "Açıklama." },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        const data = body.action === "resume" ? { resumed: true, attemptId: "a1", payload: QUIZ } : {};
        return Promise.resolve(new Response(JSON.stringify(data), { status: 200 }));
      }),
    );
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    render(<ExamNodeSession prepId="prep-1" nodeId="node-1" kind="quiz" prepTitle="Biyoloji" topicLabel="Hücre" resumeEnabled />);
    await screen.findByText("Birinci soru?");
    fireEvent.click(screen.getByRole("button", { name: /Doğru/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    scrollTo.mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Devam et" }));
    await screen.findByText("İkinci soru?");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "auto" });
  });

  it("'Kontrol et' çubuğu 'İki şık arasında kaldım'ın üstüne binmez: çubuktan önce boşluk ve kaydırma payı", () => {
    const css = read("src/styles/session-simplify.css");
    expect(css).toMatch(/\.cp-written-review \.cp-two-chip,\s*\.cp-written-review \.cp-two \{\s*scroll-margin-bottom:/);
    expect(css).toMatch(/\.cp-written-review \.cp-quiz-action-bar \{\s*margin-top:/);
  });
});
