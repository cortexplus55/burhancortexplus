// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import { creditLabel } from "@/lib/credits/config";
import { buildExamScheduleV2, scheduleSessionsToNodeDrafts } from "@/lib/learning/exam-schedule-v2";
import { mergeStudyPathTemplate } from "@/lib/learning/exam-prep-plan";
import { daysBetween } from "@/lib/learning/path-dates";
import { readProgramGoal } from "@/lib/learning/target-plan";
import { PATH_STEP_COPY, openStepLabel, stepChargeNow, stepCreditChip, stepCreditCost } from "@/lib/learning/path-step-access";
import { PrepDueReviewCard } from "@/components/parity/prep-review-card";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  push.mockReset();
});

const lesson: HomeNode = {
  id: "lesson-1",
  kind: "lesson",
  title: "Giriş Dersi",
  dayIndex: 1,
  sortOrder: 0,
  status: "ready",
};

const podcast: HomeNode = {
  id: "pod-1",
  kind: "podcast",
  title: "Podcast Dinle",
  dayIndex: 1,
  sortOrder: 1,
  status: "locked",
};

function renderHome(overrides: Partial<Parameters<typeof ExamPrepHome>[0]> = {}) {
  return render(
    <ExamPrepHome
      prepId="prep-1"
      title="Termodinamik"
      examType="Okul"
      examDate={null}
      daysLabel=""
      progressPct={0}
      nodes={[lesson, podcast]}
      hasTopic
      needsIntro={false}
      startHref="/deneme-sinavlari/prep-1/sonraki"
      topicCount={2}
      topicsDone={0}
      topicLabels={["Sistemler", "Enerji"]}
      materials={[
        {
          id: "doc-a",
          name: "pdf-a.pdf",
          kindLabel: "PDF · 10 sayfa",
          href: "/dokumanlar/doc-a",
        },
      ]}
      {...overrides}
    />,
  );
}

function openOptions() {
  fireEvent.click(screen.getByRole("button", { name: "Araçlar" }));
}

describe("K039 · YKS bölüm hedefi", () => {
  const preferences = {
    examTrack: "yks", officialPlan: { exam: "yks", alan: "say", singleSubject: false },
    programGoal: { programId: "buu-2026-tip", targetRank: 8000 },
  };
  const programGoal = readProgramGoal(preferences);
  // İstanbul'da 28 Aralık Pazartesi. Bu haftanın son üç günü yeni yılda.
  const props = { programGoal, examType: "YKS", renderedAt: Date.parse("2026-12-27T21:05:00Z") };
  const scheduled = (index: number, calendarDate: string, extra: Partial<HomeNode> = {}): HomeNode => ({
    ...lesson, id: "scheduled-" + index, sortOrder: index, sessionMeta: { calendarDate }, ...extra,
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("öğrencinin sırasını resmî yıldan ayırır ve haftayı ay sonunda kesmez", () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    renderHome({ ...props, nodes: [
      scheduled(0, "2026-12-27"), scheduled(1, "2026-12-28"), scheduled(2, "2026-12-31", { status: "locked" }),
      scheduled(3, "2027-01-03"), scheduled(4, "2027-01-04"),
      scheduled(5, "2026-12-28", { status: "done" }), scheduled(6, "2026-12-29", { status: "skipped" }),
      scheduled(7, "2026-12-30", { kind: "readiness" }), scheduled(8, "2026-12-31", { planLocked: true }),
      scheduled(9, "2026-12-31", { sessionMeta: { calendarDate: "2026-12-31", outsideWindow: true } }),
    ] });
    const goal = screen.getByRole("region", { name: "YKS bölüm hedefin" });
    expect(goal.textContent).toContain("Bursa Uludağ Üniversitesi · Tıp");
    expect(goal.textContent).toContain("Hedefin ilk 8.000");
    expect(screen.getByRole("link", { name: /2026 taban sırası 8.920/ }).getAttribute("href")).toBe(programGoal?.url);
    expect(goal.textContent).toContain("Bu hafta 3 adım");
    expect(goal.textContent).toContain("Bu ay 2 adım");
    expect(goal.textContent).not.toMatch(/yerleşirsin|tahmin|garanti|%/);
    expect(push).not.toHaveBeenCalled();
  });

  it("ayın sonraki haftalarını sayar, şubatın geçersiz gününü ve kapsam dışı adımı saymaz", () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    renderHome({ ...props, renderedAt: Date.parse("2027-02-01T08:00:00Z"), pathSkipKinds: ["podcast"], nodes: [
      scheduled(0, "2027-02-07"), scheduled(1, "2027-02-08"), scheduled(2, "2027-02-28"),
      scheduled(3, "2027-02-29"), scheduled(4, "2027-02-06", { kind: "podcast" }),
    ] });
    expect(screen.getByRole("region", { name: "YKS bölüm hedefin" }).textContent)
      .toContain("Bu hafta 1 adım · Bu ay 3 adım");
  });

  it("takvimsiz adımlardan ya da sınavdan sonraki günlerden iş türetmez", () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    renderHome({ ...props, examDate: "2026-12-30", nodes: [lesson, scheduled(1, "2026-12-31")] });
    const goal = screen.getByRole("region", { name: "YKS bölüm hedefin" });
    expect(goal.textContent).toContain("Hedefin ilk 8.000");
    expect(goal.textContent).not.toMatch(/Bu hafta|Bu ay/);
  });

  it("bayrak kapalıyken veya doğrulanmış seçim yokken mevcut görünümü korur", () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "0");
    renderHome(props);
    expect(screen.queryByRole("region", { name: "YKS bölüm hedefin" })).toBeNull();
    cleanup();
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    renderHome({ ...props, programGoal: readProgramGoal({ ...preferences, examTrack: "lgs" }) });
    expect(screen.queryByRole("region", { name: "YKS bölüm hedefin" })).toBeNull();
  });
});

describe("K011 · kayıtlı planın ilk görünümü", () => {
  const initialPlan = { requiredMinutes: 125, dailyMinutes: 35, daysLeft: 9 };
  const first = { ...lesson, title: "Isı ve sıcaklık", firstLessonCredits: 5 };
  const later = { ...lesson, id: "lesson-2", sortOrder: 2, title: "Denge", status: "locked" as const };
  const fresh = { initialPlan, uiV2: true, topicCount: 1, nodes: [later, podcast, first] };

  it("K011 · ilk ders açılışında doğru düğüm bir kez istenir ve dönen ders ekrana gelir", async () => {
    const { ExamNodeSession } = await import("@/components/parity/exam-node-session");
    const starts: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.action !== "start") return Response.json({ ok: true });
      starts.push(body);
      return Response.json({ ok: true, attemptId: "a1", generationId: "g1", contentVersion: 1,
        payload: { type: "lesson", title: first.title, contentMd: "Isı, sıcaklık farkı nedeniyle aktarılan enerjidir." } });
    }));
    try {
      const view = renderHome(fresh);
      fireEvent.click(screen.getByRole("button", { name: "İlk derse başla" }));
      const launch = screen.getByTestId("path-open-step") as HTMLAnchorElement;
      expect(starts).toHaveLength(0);
      const url = new URL(launch.href);
      const [, , prepId, , nodeId] = url.pathname.split("/");
      expect([prepId, nodeId]).toEqual(["prep-1", first.id]);
      view.unmount();
      render(<ExamNodeSession prepId={prepId!} nodeId={nodeId!} kind="lesson"
        prepTitle="Termodinamik" topicLabel={first.title} todayMood="ready" initialFamiliarity="basics"
        openAttempt={false} resumeEnabled autoStart={url.searchParams.get("ac") === "1"} />);
      expect(await screen.findByText(/Isı, sıcaklık farkı nedeniyle aktarılan enerjidir/)).toBeTruthy();
      expect(starts).toEqual([expect.objectContaining({ prepId: "prep-1", nodeId: "lesson-1", lessonFormat: 3 })]);
    } finally {
      vi.unstubAllGlobals();
      sessionStorage.clear();
    }
  });

  it("kayıtlı süreyi, ders sayısını ve ilk etkin dersi gösterir, Aç onayını atlamaz", () => {
    renderHome(fresh);
    const summary = screen.getByTestId("saved-plan-overview");
    expect(summary.textContent).toContain("1 konu");
    expect(summary.textContent).toContain("2 ders");
    expect(summary.textContent).toContain("İlk dersin · Isı ve sıcaklık");
    expect(summary.textContent).toContain("2 saat 5 dakika");
    expect(summary.textContent).toContain("Günde 35 dakika");
    expect(summary.textContent).toContain("9 gün kaldı");
    expect(screen.queryByTestId("path-open-step")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "İlk derse başla" }));
    const open = screen.getByTestId("path-open-step");
    expect(document.activeElement).toBe(open);
    expect(open.textContent).toBe(openStepLabel("lesson"));
    expect(open.getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/lesson-1?ac=1");
    expect(screen.getByTestId("path-skip-step")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("üretilen takvimde şablonun eklediği testleri ders, kullanılabilir bütçeyi çalışma süresi saymaz", () => {
    const daysLeft = daysBetween("2026-11-02", "2026-11-11");
    const dailyMinutes = 45;
    const schedule = buildExamScheduleV2({
      daysToExam: daysLeft, fromDate: new Date("2026-11-02T09:00:00Z"), dailyMinutes,
      topics: [{ id: "t1", title: "Isı ve sıcaklık" }, { id: "t2", title: "Basınç" }],
      studyDays: [1, 2, 3, 4, 5, 6, 7],
    });
    const steps = mergeStudyPathTemplate(scheduleSessionsToNodeDrafts(schedule.sessions));
    const nodes = steps.map((step, i): HomeNode => ({
      id: `step-${i}`, firstLessonCredits: i === 0 ? 5 : undefined, kind: step.kind, title: step.title, sortOrder: step.sortOrder,
      dayIndex: step.dayIndex, status: i === 0 ? "ready" : "locked", sessionMeta: step.meta,
    }));
    const { requiredMinutes } = schedule;
    expect(requiredMinutes).not.toBe(schedule.availableMinutes);
    expect(steps.length).toBeGreaterThan(2);
    renderHome({ nodes, uiV2: true, initialPlan: { requiredMinutes, daysLeft, dailyMinutes } });
    const summary = screen.getByTestId("saved-plan-overview").textContent;
    expect(summary).toContain("2 ders");
    expect(summary).toContain("İlk dersin · Isı ve sıcaklık");
    expect(summary).toContain("9 gün kaldı");
    expect(summary).toContain(`${Math.floor(requiredMinutes / 60)} saat`);
    if (requiredMinutes % 60) expect(summary).toContain(`${requiredMinutes % 60} dakika`);
  });

  it.each([0, 6])("ilk dersin sunucu fiyatı hem özette hem açılış onayında %i kredidir", firstLessonCredits => {
    renderHome({ ...fresh, nodes: [{ ...first, firstLessonCredits }, later] });
    expect(screen.getByTestId("saved-plan-overview").textContent).toContain(creditLabel(firstLessonCredits));
    fireEvent.click(screen.getByRole("button", { name: "İlk derse başla" }));
    expect(screen.getByTestId("path-open-step").textContent).toBe(`Aç (${creditLabel(firstLessonCredits)})`);
  });

  it("bugün sınav varsa yarın demez ve Planımı gör tam çalışma yoluna odaklanır", () => {
    const { container } = renderHome({ ...fresh, initialPlan: { ...initialPlan, requiredMinutes: 60, daysLeft: 0 } });
    const summary = screen.getByTestId("saved-plan-overview");
    expect(summary.textContent).toContain("1 saat.");
    expect(summary.textContent).toContain("Sınav bugün.");
    fireEvent.click(screen.getByRole("button", { name: "Planımı gör" }));
    expect(screen.queryByTestId("saved-plan-overview")).toBeNull();
    const sections = container.querySelector(".cp-path-sections");
    expect(sections?.querySelectorAll("button").length).toBeGreaterThan(1);
    expect(sections?.contains(document.activeElement)).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });

  it("eski veya eksik takvim, devam eden çalışma ve kilitli derste yolu değiştirmez", () => {
    for (const overrides of [
      { nodes: [lesson] }, { uiV2: false }, { initialPlan: null }, { initialPlan: { ...initialPlan, requiredMinutes: 0 } },
      { initialPlan: { ...initialPlan, dailyMinutes: Number.NaN } }, { openedNodeIds: [first.id] },
      { nodes: [podcast, later] }, { nodes: [{ ...first, planLocked: true }, later] },
      { nodes: [{ ...first, status: "skipped" as const }, later] }, { pendingMaterials: 1 },
      { lockedPickId: later.id },
    ]) {
      const { container } = renderHome({ ...fresh, ...overrides });
      expect(screen.queryByTestId("saved-plan-overview")).toBeNull();
      expect(container.querySelector(".cp-path-sections")).toBeTruthy();
      cleanup();
    }
  });
});

describe("exam prep home path (kıyas ürünü düzeni, 29 Eylül 2026)", () => {
  it("draws the path and the next-activity card before any progress", () => {
    const { container } = renderHome();
    // Aşama başlıkları yok.
    expect(screen.queryByRole("heading", { name: "Bugün başla" })).toBeNull();
    const card = container.querySelector(".cp-path-next") as HTMLElement;
    // 17 Ekim 2026, kıyas ürünüyle yan yana: kartta "SIRADAKİ" ve tür rozeti.
    expect([...card.querySelectorAll(".cp-prep-badge")].map((item) => item.textContent)).toEqual(["Sıradaki adım", "Giriş Dersi"]);
    // 3 Aralık 2026 (Merkezi Kredi): etkin adım "Aç ({X} Kredi)" (içerik o an yazılır) ya da "Atla (0 Kredi)".
    const start = screen.getByRole("link", { name: openStepLabel("lesson") });
    expect(start.getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/lesson-1?ac=1");
    expect(screen.getByRole("button", { name: PATH_STEP_COPY.skip })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Öğren ve Pratik Yap/ }).getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelectorAll(".cp-exam-trail-item")).toHaveLength(1);
    // 13 Kasım 2026 (3C): 3B kaide yok; her düğüm düz 40 px nokta, sıradaki marka dolgulu.
    expect(container.querySelectorAll(".cx-node").length).toBe(container.querySelectorAll(".cp-exam-trail-node").length);
    expect(container.querySelectorAll('.cx-node[data-state="current"]')).toHaveLength(1);
    expect(container.querySelector(".cp-puck, .cp-path-beam")).toBeNull();
  });

  it("kıyas ürünü sol kartı: başlık altında tek ilerleme göstergesi ve tamamlanan ders özeti, simgeli sekmeler", () => {
    const { container } = renderHome({ nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }], topicsDone: 1 });
    const aside = container.querySelector(".cp-prep-aside") as HTMLElement;
    expect(aside).toBeTruthy();
    // 29 Kasım 2026 sadeleştirme: tek ilerleme göstergesi (Tamamlama + çubuk); Hazırlık puanı İlerleme sekmesinde.
    expect(aside.querySelector(".cp-prep-hero-meta")?.textContent).toMatch(/Tamamlama: %\d+\d+ \/ \d+ adım1 ders tamamlandı/);
    expect(aside.querySelector(".cp-prep-hero-meta")?.textContent).not.toMatch(/Hazırlık:/);
    expect(aside.querySelector('[role="progressbar"]')).toBeTruthy();
    // Simgeli düğme satırı kalktı; araçlar "Araçlar" penceresinde.
    expect(aside.querySelector(".cp-prep-hero-actions")).toBeNull();
    expect(aside.querySelectorAll(".cp-prep-tab-icon")).toHaveLength(2);
    expect(container.querySelector(".cp-prep-main .cp-path-next")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Bugün başla/ }).textContent).toMatch(/Tamamlandı/);
  });

  it("once a node is done the next step becomes the active one: Aç or Atla (0 Kredi)", () => {
    renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }],
      topicsDone: 1,
    });
    const next = screen.getByRole("link", { name: openStepLabel("podcast") });
    expect(next.getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/pod-1?ac=1");
    expect(screen.getByRole("button", { name: PATH_STEP_COPY.skip })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Hadi öğrenmeye başlayalım" })).toBeNull();
  });

  it("an opened active step continues for 0 Kredi without a skip button", () => {
    renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }],
      openedNodeIds: ["pod-1"],
    });
    const next = screen.getByRole("link", { name: `Devam et (${creditLabel(0)})` });
    expect(next.getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/pod-1");
    expect(screen.queryByRole("button", { name: PATH_STEP_COPY.skip })).toBeNull();
  });

  // P2 (12 Aralık 2026): aynı ekranda "Devam et (0 Kredi)" ve yolda "4 Kredi" yazıyordu. Tek kaynak `stepChargeNow`.
  it("düğme ve yoldaki Sıradaki satırı aynı krediyi yazar (açılmış adım 0, açılmamış tarife)", () => {
    expect(stepChargeNow("podcast", true)).toBe(0);
    expect(stepChargeNow("podcast", false)).toBe(stepCreditCost("podcast"));
    expect(openStepLabel("podcast", true)).toBe(`Aç (${creditLabel(0)})`);

    const opened = renderHome({ nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }], openedNodeIds: ["pod-1"] });
    const meta = opened.container.querySelector(".cp-path-current-meta")?.textContent ?? "";
    expect(meta).toContain(creditLabel(0));
    expect(meta).not.toContain(creditLabel(stepCreditCost("podcast")));
    cleanup();

    const fresh = renderHome({ nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }] });
    expect(screen.getByRole("link", { name: openStepLabel("podcast") })).toBeTruthy();
    expect(fresh.container.querySelector(".cp-path-current-meta")?.textContent ?? "").toContain(creditLabel(stepCreditCost("podcast")));
  });

  it("yıldız mono rozet; emoji ve 'Ort. ~' satırı yok; Tekrara başla zayıf hap", () => {
    const { container } = renderHome();
    const text = container.textContent ?? "";
    expect(text).toMatch(/\+\d+ YILDIZ/);
    expect(text).not.toContain("⭐");
    expect(text).not.toContain("🎬");
    expect(text).not.toContain("🎯");
    expect(text).not.toMatch(/Ort\. ~/);
    cleanup();
    render(<PrepDueReviewCard prepId="prep-1" count={3} />);
    expect(screen.getByRole("link", { name: "Tekrara başla" }).className).toContain("cp-prep-due-go--weak");
  });

  // 18 Ekim 2026 canlı deneme: etiket "Soru-Cevap · Büyüme" derken Devam et Beslenme'nin
  // kartlarını açıyordu. Kart, bağlantının gerçekten açtığı düğümü anlatmalı.
  it("Sıradaki kartı Devam et'in açtığı düğümü anlatır, yoldaki ilk açık düğümü değil", () => {
    const cards: HomeNode = {
      id: "cards-3",
      kind: "flashcards",
      title: "Kartlar",
      dayIndex: 2,
      sortOrder: 2,
      status: "ready",
      sessionMeta: { topicTitle: "Beslenme" },
    };
    const { container } = renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }, cards],
      topicsDone: 1,
      startHref: "/deneme-sinavlari/prep-1/dugum/cards-3",
    });
    const card = container.querySelector(".cp-path-next") as HTMLElement;
    expect(card.querySelector(".cp-path-next-title")?.textContent).toBe("Kartlar");
    const badges = [...card.querySelectorAll(".cp-prep-badge")].map((item) => item.textContent);
    expect(badges[0]).toBe("Sıradaki adım");
    expect(badges[1]).not.toBe("Podcast Dinle");
    expect(screen.getByRole("link", { name: "Devam et" }).getAttribute("href")).toBe(
      "/deneme-sinavlari/prep-1/dugum/cards-3",
    );
  });

  it("has only two views: path and progress with a percentage", () => {
    renderHome();
    const tabs = screen.getAllByRole("tab").filter((tab) =>
      tab.closest("[aria-label=\"Hazırlık görünümü\"]"),
    );
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Çalışma Yolu", "İlerleme%0"]);
  });

  it("lists source documents under Kaynaklar in the options menu", () => {
    renderHome();
    openOptions();
    fireEvent.click(screen.getByRole("button", { name: "Kaynaklar" }));
    const doc = screen.getByRole("link", { name: /pdf-a.pdf/ });
    expect(doc.getAttribute("href")).toBe("/dokumanlar/doc-a");
    expect(screen.getByText("PDF · 10 sayfa")).toBeTruthy();
  });

  it("keeps a locked podcast closed on the path and starts a new one from the hub", () => {
    renderHome({
      topicOptions: [
        { id: "topic-sistemler", label: "Sistemler" },
        { id: "topic-enerji", label: "Enerji" },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /Öğren ve Pratik Yap/ }));
    const locked = screen.getByRole("button", { name: /Podcast Dinle/ });
    expect(locked.getAttribute("aria-label")).toMatch(/kilitli/);
    // 3 Aralık 2026: ilerideki adım açılmaz ("Bu Etkinliği Şimdi Başlat" kalktı); kart kredisini şeffaf söyler.
    fireEvent.click(locked);
    expect(screen.queryByRole("button", { name: "Bu Etkinliği Şimdi Başlat" })).toBeNull();
    expect(screen.getByTestId("path-locked-credit").textContent).toBe(stepCreditChip("Podcast Dinle", "podcast"));
    expect(screen.getByText(PATH_STEP_COPY.locked)).toBeTruthy();
    expect(locked.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Sıradakine dön" }));
    expect(screen.queryByTestId("path-locked-credit")).toBeNull();
    expect(screen.queryByRole("link", { name: "Podcast oluştur" })).toBeNull();
    openOptions();
    fireEvent.click(screen.getByRole("button", { name: "Ders oluştur" }));
    fireEvent.change(screen.getByLabelText("Konu seç"), { target: { value: "Sistemler" } });
    const podcast = screen.getByRole("link", { name: "Podcast" });
    expect(podcast.getAttribute("href")).toBe(
      "/deneme-sinavlari/prep-1/podcast?topicId=topic-sistemler",
    );
  });

  it("shows the kıyas ürünü progress view: score, target, sub-tabs and topics", () => {
    renderHome();
    fireEvent.click(screen.getByRole("tab", { name: /İlerleme/ }));
    expect(screen.getByText("Hazırlık puanı")).toBeTruthy();
    expect(screen.getAllByText("hedef %75").length).toBeGreaterThan(0);
    expect(screen.getByText("hedefe ulaşan konu")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Denemeler" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tempo" })).toBeTruthy();
    // Konu adı hem konu listesinde hem haftalık tabloda geçiyor.
    expect(screen.getAllByText("Sistemler").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Enerji").length).toBeGreaterThan(0);
    expect(screen.getByText("Tahmin için biraz daha veri gerekiyor")).toBeTruthy();
  });

  it("shows a lock icon (not a step number) on a locked trail node", () => {
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: /Öğren ve Pratik Yap/ }));
    const locked = screen.getByRole("button", { name: /Podcast Dinle/ });
    expect(locked.querySelector("svg.lucide-lock")).toBeTruthy();
  });

  it("shows the activity glyph on a done node, marked done", () => {
    renderHome({ nodes: [{ ...lesson, status: "done" }, podcast] });
    fireEvent.click(screen.getByRole("button", { name: /Bugün başla/ }));
    const done = screen.getByRole("button", { name: /Giriş Dersi/ });
    expect(done.className).toMatch(/cp-exam-trail-node--done/);
    expect(done.querySelector("svg.lucide-lock")).toBeNull();
    expect(done.querySelector("svg")).toBeTruthy();
  });

  it("lays the nodes out as a straight vertical path and marks the next one as current", () => {
    const quiz: HomeNode = { ...podcast, id: "quiz-1", kind: "quiz", title: "Test", status: "locked", sortOrder: 2 };
    const { container } = renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }, quiz],
    });
    const items = Array.from(container.querySelectorAll<HTMLElement>(".cp-exam-trail-item"));
    expect(items).toHaveLength(2);
    // 13 Kasım 2026 (3C): zikzak ve eğri çizgi yok; düğümler alt alta, bağlantı 2 px dikey çizgi (CSS).
    expect(items.map((item) => item.style.left)).toEqual(["", ""]);
    expect(container.querySelector(".cp-path-lines")).toBeNull();
    expect(container.querySelector('.cp-exam-trail-node.is-current .cx-node[data-state="current"]')).toBeTruthy();
    expect(container.querySelectorAll('.cx-node[data-state="current"]')).toHaveLength(1);
    const current = container.querySelector(".cp-exam-trail-node.is-current");
    expect(current?.getAttribute("aria-label")).toMatch(/Podcast Dinle/);
  });

  it("uses letters for tests and a hexagon for podcasts", () => {
    const quiz: HomeNode = { ...podcast, id: "quiz-1", kind: "quiz", title: "Test", status: "ready" };
    const { container } = renderHome({ nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "done" }, quiz] });
    expect(container.querySelector(".cp-path-node--hex")).toBeTruthy();
    expect(container.querySelector(".cp-path-letters")?.textContent).toBe("ABCD");
  });
});

// 17 Ekim 2026, kıyas ürünüyle yan yana: başlık alanı, sıradaki etiketi, son sonuç kartı,
// hazırlık düzeyi (radar + tahmin) ve "Deneme sınavı oluştur".
describe("hazırlık sayfası: kıyas ürünü düzeni (17 Ekim 2026)", () => {
  it("başlık alanında ders etiketi; üst çubukta tek etiketli 'Araçlar'; araçlar pencerede etiketleriyle", () => {
    const { container } = renderHome({ canShare: true });
    expect(container.querySelector(".cp-prep-hero-kicker")?.textContent).toBe("Okul");
    expect(screen.getByRole("heading", { level: 1, name: "Termodinamik" })).toBeTruthy();
    // 29 Kasım 2026 sadeleştirme: üst çubukta Sınıfla Paylaş + üç etiketsiz simge yerine tek "Araçlar".
    const toolbar = screen.getByRole("toolbar", { name: "Hazırlık işlemleri" });
    expect(toolbar.querySelectorAll("a, button")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Düello/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Araçlar" }));
    expect(screen.getByRole("link", { name: /Düello/ }).getAttribute("href")).toBe("/deneme-sinavlari/prep-1/duello");
    expect(screen.getByRole("button", { name: "Okulundaki arkadaşlarınla paylaş" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sınıfla Paylaş" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Soru çöz/ }).getAttribute("href")).toBe("/soru-coz?hazirlik=prep-1");
    expect(screen.getByRole("link", { name: /öğretmene sor/ }).getAttribute("href")).toBe("/deneme-sinavlari/prep-1/sohbet");
    expect(screen.getByRole("button", { name: "Ders oluştur" })).toBeTruthy();
  });

  it("sıradaki düğümün yanında 'Sıradaki' ve konunun adı", () => {
    const { container } = renderHome();
    const label = container.querySelector(".cp-path-current-label");
    expect(label?.textContent).toContain("Sıradaki");
    expect(label?.textContent).toContain("Giriş Dersi");
  });

  it("son biten etkinlik yüzdesiyle kart; 'Sonuçları gör' sonucu açar, etkinliği baştan kurmaz", () => {
    renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }],
      lastResult: { nodeId: "lesson-1", pct: 80 },
    });
    const card = screen.getByRole("region", { name: "Son etkinlik" });
    expect(card.textContent).toContain("%80");
    // 17 Ekim 2026: düğümü açmak etkinliği baştan kuruyordu; kıyas ürünü önceki sonucu gösteriyor.
    expect(screen.getByRole("link", { name: "Sonuçları gör" }).getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/lesson-1/sonuc");
  });

  it("yolun sonunda hazırlık düzeyi; radar ve tahmin ilerleme sekmesinde", () => {
    const { container } = renderHome();
    const goal = screen.getByRole("region", { name: "Hazırlık düzeyi" });
    expect(goal.querySelector(".cp-radar-svg")).toBeNull();
    expect(goal.querySelector(".cp-forecast-svg")).toBeNull();
    expect(goal.textContent).toContain("Gerçek sınavda nasıl yapacağını merak ediyor musun?");
    fireEvent.click(screen.getByRole("tab", { name: /İlerleme/ }));
    const progress = screen.getByRole("region", { name: "İlerleme" });
    expect(progress.querySelector(".cp-radar-svg")).toBeTruthy();
    expect(progress.querySelector(".cp-forecast-svg")).toBeTruthy();
    expect(container.querySelector(".cp-prep-goal .cp-radar-svg")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Çalışma Yolu" }));
    // 30 Ekim 2026 (Paket I #12): pencere açmadan doğrudan deneme kurulumu.
    expect(screen.getByRole("link", { name: /Deneme sınavı oluştur/ }).getAttribute("href")).toMatch(
      /^\/deneme-sinavlari\/[^/]+\/deneme\/kurulum$/,
    );
  });
});

// kıyas ürünüyle yan yana (18 Ekim 2026): sıradaki kartta konunun adı, biten adımda yüzde.
describe("path labels like kıyas ürünü", () => {
  it("titles a generic next activity with its topic and shows the done score", () => {
    renderHome({
      nodes: [
        { ...lesson, status: "done" },
        { ...podcast, status: "ready", sessionMeta: { topicTitle: "Hücre zarı ve madde geçişi" } },
      ],
      nodeScores: { "lesson-1": 80 },
    });
    expect(screen.getByRole("heading", { name: "Hücre zarı ve madde geçişi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Bugün başla/ }).textContent).toMatch(/%80/);
    fireEvent.click(screen.getByRole("button", { name: /Bugün başla/ }));
    expect(screen.getByRole("button", { name: /^Giriş Dersi, tamamlandı, %80/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Başka birini seç" })).toBeTruthy();
  });

  it("K030 · yeni ve eski ücretsiz adımlarda Atla açık kalır, yıldız veya 4 Kredi gösterilmez", () => {
    const review: HomeNode = { ...podcast, kind: "focused", title: "Odaklı pratik · İvme",
      sessionMeta: { adaptiveReason: "mock", mockReview: { examId: "e", firstQuestionId: "q" } } };
    for (const openedNodeIds of [[], [review.id]]) {
      const { container } = renderHome({ nodes: [{ ...lesson, status: "done" }, { ...review, status: "ready" }], openedNodeIds });
      expect(screen.getByTestId("path-open-step").textContent).toContain(creditLabel(0));
      expect(screen.getByTestId("path-skip-step")).toBeTruthy();
      expect(container.querySelector(".cp-path-current-meta")?.textContent).toContain(creditLabel(0));
      expect(container.querySelector(".cp-path-current-meta")?.textContent).not.toContain("YILDIZ");
      expect(container.querySelector(".cp-path-next-meta")?.textContent).toContain("Puanlanmaz");
      cleanup();
    }
    renderHome({ nodes: [lesson, review], lockedPickId: review.id });
    expect(screen.getByTestId("path-locked-credit").textContent).toContain(creditLabel(0));
    cleanup();
    renderHome({ nodes: [lesson, { ...review, sessionMeta: null }], lockedPickId: review.id });
    expect(screen.getByTestId("path-locked-credit").textContent).toContain(creditLabel(stepCreditCost("focused")));
  });

  it("K030 · açık tekrarı atladığında sıradaki etkinlik açılır ve tekrar ücretsiz ulaşılabilir kalır", async () => {
    const review: HomeNode = { ...lesson, kind: "focused", title: "Deneme tekrarı",
      sessionMeta: { adaptiveReason: "mock", mockReview: { examId: "e", firstQuestionId: "q" } } };
    const post = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", post);
    try {
      renderHome({ nodes: [review, podcast], openedNodeIds: [review.id] });
      fireEvent.click(screen.getByTestId("path-skip-step"));
      await waitFor(() => expect(screen.getByTestId("path-skip-step").hasAttribute("disabled")).toBe(false));
      expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "skip", prepId: "prep-1", nodeId: review.id });
      cleanup();
      renderHome({ nodes: [{ ...review, status: "skipped" }, { ...podcast, status: "ready" }] });
      expect(screen.getByTestId("path-open-step").getAttribute("href")).toContain(podcast.id);
      fireEvent.click(screen.getByRole("button", { name: /Bilgi boşluklarını kapat/ }));
      fireEvent.click(screen.getByRole("button", { name: /atlandı/i }));
      expect(screen.getByTestId("path-open-skipped").textContent).toContain(creditLabel(0));
    } finally { vi.unstubAllGlobals(); }
  });

  it("shows the lock card when a locked node's address was opened", () => {
    renderHome({ lockedPickId: "pod-1" });
    expect(screen.getByTestId("path-locked-credit").textContent).toBe(stepCreditChip("Podcast Dinle", "podcast"));
    expect(screen.getByText(PATH_STEP_COPY.locked)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bu Etkinliği Şimdi Başlat" })).toBeNull();
  });

  it("a skipped step is faded and can be opened later for its credit", () => {
    const { container } = renderHome({
      nodes: [{ ...lesson, status: "skipped" }, { ...podcast, status: "ready" }],
    });
    fireEvent.click(screen.getByRole("button", { name: /Bugün başla/ }));
    const skipped = screen.getByRole("button", { name: /Giriş Dersi/ });
    expect(skipped.getAttribute("aria-label")).toMatch(/atlandı/);
    expect(container.querySelector('[data-testid="path-node-skipped"]')).toBeTruthy();
    fireEvent.click(skipped);
    expect(screen.getByTestId("path-open-skipped").getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/lesson-1?ac=1");
  });
});

describe("kompakt yol ve bitmiş adım (25 Ekim 2026)", () => {
  it("bitmiş dersi yoldan seçince kredisiz inceleme ve sıradaki adımı sunar", () => {
    renderHome({
      nodes: [{ ...lesson, status: "done" }, { ...podcast, status: "ready" }],
    });
    fireEvent.click(screen.getByRole("button", { name: /Bugün başla/ }));
    fireEvent.click(screen.getByRole("button", { name: /Giriş Dersi/ }));
    expect(screen.getByRole("region", { name: "Tamamlanan adım" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "📖 Dersi / İçeriği Tekrar İncele (Kredisiz)" }).getAttribute("href")).toBe(
      "/deneme-sinavlari/prep-1/dugum/lesson-1?incele=1",
    );
    expect(screen.getByRole("link", { name: "⏭️ Sıradaki Etkinliğe Git" }).getAttribute("href")).toBe(
      "/deneme-sinavlari/prep-1/sonraki",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("yalnız aktif konunun düğümlerini açık tutar", () => {
    const topics = ["Hücre", "Doku", "Organ", "Sistem", "Enerji", "Kalıtım"];
    const kinds = ["lesson", "quiz", "podcast", "oral"] as const;
    const nodes: HomeNode[] = topics.flatMap((topic, topicIndex) =>
      kinds.map((kind, step) => ({
        id: `${topic}-${kind}`,
        kind,
        title: `${topic} ${kind}`,
        dayIndex: topicIndex + 1,
        sortOrder: topicIndex * 4 + step,
        status: topicIndex === 0 && step === 0 ? "ready" : "locked",
        sessionMeta: { topicTitle: topic },
      })),
    );
    const { container } = renderHome({ nodes, topicCount: 6, topicLabels: topics });
    expect(container.querySelectorAll(".cp-path-section")).toHaveLength(3);
    expect(container.querySelectorAll(".cp-exam-trail-item")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /^Kalan kilitli konular \(3 konu\)( · .*Hafta.*)?$/ })).toBeTruthy();
    const collapsed = screen.getByRole("button", { name: /Doku/ });
    expect(collapsed.getAttribute("aria-expanded")).toBe("false");
    expect(collapsed.textContent).toMatch(/4 adım · Kilitli/);
    fireEvent.click(collapsed);
    expect(container.querySelectorAll(".cp-exam-trail-item")).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: /^Kalan kilitli konular \(3 konu\)( · .*Hafta.*)?$/ }));
    expect(container.querySelectorAll(".cp-path-section")).toHaveLength(6);
  });

  it("ilerleme listesi ilk 8 konudan sonrasını açılır tutar", () => {
    const topicLabels = Array.from({ length: 10 }, (_, index) => `Konu ${index + 1}`);
    renderHome({ topicLabels, topicCount: 10 });
    fireEvent.click(screen.getByRole("tab", { name: /İlerleme/ }));
    expect(screen.getByRole("button", { name: "Konu 8 için ders oluştur" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Konu 9 için ders oluştur" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tüm Konuları Göster (10 konu)" }));
    expect(screen.getByRole("button", { name: "Konu 10 için ders oluştur" })).toBeTruthy();
  });
});

it("K039 · aynı tarihte ilerlemeye göre haftalık ve aylık konu gerekçesi değişir, hedef şartı yok", () => {
  vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
  try {
    const nodes: HomeNode[] = ["Enerji", "Sistemler", "Isı"].map((topicTitle, index) => ({
      ...lesson, id: String(index), sortOrder: index, status: index === 2 ? "done" : "ready",
      sessionMeta: { topicTitle, calendarDate: "2026-12-29" },
    }));
    const props = { nodes, examType: "YKS", examDate: "2027-06-01", renderedAt: Date.parse("2026-12-28T09:00Z") };
    const programGoal = readProgramGoal({ examTrack: "yks", officialPlan: { exam: "yks", alan: "say", singleSubject: false },
      programGoal: { programId: "buu-2026-tip", targetRank: 8000 } });
    const snapshot = JSON.stringify(nodes);
    for (const weak of ["Enerji", "Sistemler"]) {
      renderHome({ ...props, programGoal, topicBadges: {
        enerji: weak === "Enerji" ? "weak" : "learned", sistemler: weak === "Sistemler" ? "weak" : "learned", ısı: "weak",
      } });
      const plan = screen.getByRole("region", { name: "YKS bölüm hedefin" }).textContent;
      expect(plan).toContain("Haftanın önceliği " + weak);
      expect(plan).toContain("Ayın önceliği " + weak);
      expect(plan).toContain("zorlandığın");
      expect(plan).not.toMatch(/Isı|%|yerleşirsin/u);
      cleanup();
    }
    renderHome({ ...props, programGoal: null, topicBadges: { enerji: "weak" } });
    expect(screen.getByText(/Haftanın önceliği Enerji/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "YKS bölüm hedefin" })).toBeNull();
    expect(JSON.stringify(nodes)).toBe(snapshot);
  } finally { vi.unstubAllEnvs(); }
});

it("K039 · konu neti ve kalan gerçek tarihler iki dönem için ayrı çalışmaya dönüşür", () => {
  vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
  try {
    const programGoal = readProgramGoal({ examTrack: "yks", officialPlan: { exam: "yks", alan: "ea", singleSubject: false },
      programGoal: { programId: "bilkent-2026-hukuk-tam", targetRank: 8000 } });
    const nodes: HomeNode[] = ["Üslü sayılar", "Tarih", "Tarih", "Eski"].map((topicTitle, i) => ({
      ...lesson, id: String(i), sortOrder: i, status: i === 3 ? "done" : "ready",
      sessionMeta: { topicTitle, calendarDate: ["2027-02-02", "2027-02-03", "2027-02-18", "2027-02-01"][i] },
    }));
    const props = { programGoal, nodes, examDate: "2027-03-12", renderedAt: Date.parse("2027-02-01T08:00Z"),
      topicBadges: { "üslü sayılar": "weak", tarih: "weak", eski: "weak" } as const };
    const practice = [
      { topic: "Üslü sayılar", wrong: 2, net: 2.5, answered: 5, priority: 0.066, focus: "reference" as const },
      { topic: "Tarih", wrong: 3, net: 1.25, answered: 5, priority: 0.0525, focus: "reference" as const },
    ];
    const plan = () => screen.getByRole("region", { name: "YKS bölüm hedefin" }).textContent;
    renderHome({ ...props, programPractice: practice });
    expect(plan()).toContain("Haftanın önceliği Üslü sayılar");
    expect(plan()).toContain("5 alıştırmada 2,5 net");
    expect(plan()).toContain("Test ağırlığını");
    expect(plan()).not.toContain("Eski");
    cleanup();
    renderHome({ ...props, programPractice: practice.slice(1), topicBadges: { tarih: "weak", "üslü sayılar": "learned" } });
    expect(plan()).toContain("3 Şubat gününe kadar 3 yanlışını yeniden çöz");
    expect(plan()).toContain("18 Şubat gününe kadar aynı konuda");
    cleanup();
    renderHome(props);
    expect(plan()).toContain("gereken net bilinmiyor");
    expect(plan()).not.toContain("alıştırmada");
  } finally { vi.unstubAllEnvs(); }
});

it.each([
  ["LGS", "puan", 454.25, "454,25 puan"],
  ["TUS", "sıralama", 1500, "ilk 1.500"],
] as const)("K039 · %s kişisel hedefiyle kendi takvimini sunar, puanı ustalık veya nete dönüştürmez", (examType, kind, value, copy) => {
  vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
  try {
    const props = {
      examType, examGoal: { exam: examType === "LGS" ? "lgs" as const : "tus" as const, kind, value },
      renderedAt: Date.parse("2027-02-01T08:00Z"), examDate: "2027-03-01",
      nodes: ["2027-02-03", "2027-02-20"].map((calendarDate, i) => ({
        ...lesson, id: "ders" + i, sortOrder: i, sessionMeta: { calendarDate, topicTitle: "Enerji" },
      })),
    };
    const first = renderHome(props);
    const goal = screen.getByRole("region", { name: examType + " hedefin" });
    expect(goal.textContent).toContain(copy);
    expect(goal.textContent).toContain("Bu hafta 1 adım · Bu ay 2 adım");
    expect(goal.textContent).toContain("Haftanın önceliği Enerji");
    expect(goal.textContent).not.toMatch(/net|%|taban|garanti/);
    first.unmount();
    const stale = renderHome({ ...props, examType: "DUS" });
    expect(screen.queryByText(new RegExp(copy))).toBeNull();
    stale.unmount();
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "0");
    renderHome(props);
    expect(screen.queryByText(new RegExp(copy))).toBeNull();
  } finally { vi.unstubAllEnvs(); }
});
