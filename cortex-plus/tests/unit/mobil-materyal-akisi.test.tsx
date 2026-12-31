// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { actionCreditCost } from "@/lib/credits/config";
import {
  filterTopics,
  flowCost,
  flowCreateLabel,
  flowHref,
  flowJobForStudio,
  flowLaunchHref,
  isFlowJob,
  materialAllowed,
  topicFilters,
  validTypedTopic,
  WHOLE_DOCUMENT_TOPIC,
  type FlowPrep,
  type FlowTopic,
} from "@/lib/mobile/material-flow";
import { homeChipHref, plusGroups } from "@/lib/mobile/home";
import {
  podcastStageLine,
  productionCost,
  productionCreateLabel,
  productionReadyHref,
  productionTarget,
  PRODUCTION_READY_LABEL,
  videoStageLine,
} from "@/lib/mobile/chat-production";
import { resolveContextPrepId, teacherContextOptions } from "@/lib/mobile/teacher-context";
import { PODCAST_STATUS_LABEL } from "@/lib/learning/podcast-status";
import { videoJobStages } from "@/lib/learning/video-job-view";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/uret/podcast" }));

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const PREP_ID = "11111111-1111-4111-8111-111111111111";
const TOPIC_ID = "22222222-2222-4222-8222-222222222222";

const measured: FlowTopic[] = [
  { id: TOPIC_ID, label: "Mitoz bölünme", subtopics: ["Evreler"], status: "weak" },
  { id: "t2", label: "Mayoz bölünme", subtopics: [], status: "unlearned" },
  { id: "t3", label: "Hücre döngüsü", subtopics: [], status: "learned" },
];
const unmeasured: FlowTopic[] = measured.map((topic) => ({ ...topic, status: null }));

const PREP: FlowPrep = { id: PREP_ID, title: "Biyoloji · Hücre", progressPct: 34, daysLeft: 12, documentId: null, topics: measured };

function setNative(on: boolean) {
  const win = window as unknown as { Capacitor?: unknown };
  if (on) win.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
  else delete win.Capacitor;
}

afterEach(() => {
  cleanup();
  setNative(false);
  push.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("akışın kuralları", () => {
  // 10 Aralık 2026: çoklu konuyla Sözlü, Yazılı deneme ve Anlatarak Öğren de akışa girdi (önce beş işti).
  it("sekiz iş tanınır, stüdyoya eşlenir, adresi /uret/<iş>", () => {
    for (const job of ["podcast", "kartlar", "test", "dogru-yanlis", "video", "sozlu", "yazili", "anlat"]) expect(isFlowJob(job)).toBe(true);
    expect(isFlowJob("radyo")).toBe(false);
    expect(flowJobForStudio("flashcard")).toBe("kartlar");
    expect(flowJobForStudio("quiz")).toBe("test");
    expect(flowJobForStudio("yazili")).toBe("yazili");
    expect(flowJobForStudio("radyo")).toBeNull();
    expect(flowHref("podcast")).toBe("/uret/podcast");
  });

  it("bedel tek kaynaktan, kredi sayısıyla yazılır", () => {
    expect(flowCost("podcast")).toBe(actionCreditCost("PODCAST_GENERATE"));
    expect(flowCost("video")).toBe(actionCreditCost("SKETCH_VIDEO_GENERATE"));
    expect(flowCreateLabel("test")).toBe(`Testi oluştur · ${actionCreditCost("QUIZ_GENERATE")} Kredi`);
    expect(productionCreateLabel("podcast")).toBe(`Oluştur · ${productionCost("podcast")} Kredi`);
  });

  it("seçim → bugünkü stüdyo uç adresi (tek konu ya da tamamı; baslat=1)", () => {
    const topic = flowLaunchHref("kartlar", { kind: "prep-topic", prepId: PREP_ID, prepTitle: "P", topicId: TOPIC_ID, topicLabel: "Mitoz bölünme", documentId: "d1" });
    expect(topic).toBe("/studio/flashcard?topic=Mitoz+b%C3%B6l%C3%BCnme&documentId=d1&baslat=1");
    const all = flowLaunchHref("podcast", { kind: "prep-all", prepId: PREP_ID, prepTitle: "Biyoloji", documentId: "d1" });
    expect(new URL(`https://x${all}`).searchParams.get("topic")).toBe(WHOLE_DOCUMENT_TOPIC);
    const allNoDoc = flowLaunchHref("test", { kind: "prep-all", prepId: PREP_ID, prepTitle: "Biyoloji", documentId: null });
    expect(new URL(`https://x${allNoDoc}`).searchParams.get("topic")).toBe("Biyoloji");
    const doc = flowLaunchHref("dogru-yanlis", { kind: "document", documentId: "d9", fileName: "not.pdf" });
    expect(doc).toContain("/studio/dogru-yanlis?");
    expect(doc).toContain("documentId=d9");
    const typed = flowLaunchHref("test", { kind: "text", topic: "Mitoz ve mayoz farkı" });
    expect(new URL(`https://x${typed}`).searchParams.get("topic")).toBe("Mitoz ve mayoz farkı");
  });

  it("video yalnız hazırlığın tek konusundan, çizimli kiple", () => {
    expect(materialAllowed("video", { kind: "prep-all", prepId: PREP_ID, prepTitle: "P", documentId: null })).toBe(false);
    expect(materialAllowed("video", { kind: "text", topic: "abc" })).toBe(false);
    const href = flowLaunchHref("video", { kind: "prep-topic", prepId: PREP_ID, prepTitle: "P", topicId: TOPIC_ID, topicLabel: "M", documentId: null });
    expect(href).toBe(`/deneme-sinavlari/${PREP_ID}/video?topicId=${TOPIC_ID}&mode=sketch_reel`);
  });

  it("süzgeç yalnız ölçüm varsa", () => {
    expect(topicFilters(unmeasured)).toEqual(["all"]);
    expect(topicFilters(measured)).toEqual(expect.arrayContaining(["all", "unlearned", "weak"]));
    expect(filterTopics(measured, "weak").map((topic) => topic.id)).toEqual([TOPIC_ID]);
    expect(validTypedTopic("ab")).toBe(false);
    expect(validTypedTopic("abc")).toBe(true);
  });

  it("uygulamada '+' ve çipler akışa, web bugünkü stüdyolara gider", () => {
    const appRows = plusGroups(null, { flow: true }).flatMap((group) => group.items);
    const webRows = plusGroups(null).flatMap((group) => group.items);
    expect(appRows.find((row) => row.id === "podcast")?.href).toBe("/uret/podcast");
    expect(appRows.find((row) => row.id === "quiz")?.href).toBe("/uret/test");
    expect(webRows.find((row) => row.id === "podcast")?.href).toBe("/studio/podcast");
    expect(appRows.find((row) => row.id === "sozlu")?.href).toBe("/uret/sozlu");
    expect(webRows.find((row) => row.id === "sozlu")?.href).toBe("/studio/sozlu");
    expect(appRows.find((row) => row.id === "radyo")?.href).toBe(webRows.find((row) => row.id === "radyo")?.href);
    expect(homeChipHref("flashcard", null, { flow: true })).toBe("/uret/kartlar");
    expect(homeChipHref("flashcard", null)).toBe("/studio/flashcard");
  });
});

describe("sohbetteki üretim kartı: kurallar", () => {
  it("hedef yalnız konulu podcast ve çizimli video bağlantısından", () => {
    expect(productionTarget(`/deneme-sinavlari/${PREP_ID}/podcast?topicId=${TOPIC_ID}`)).toEqual({ job: "podcast", prepId: PREP_ID, topicId: TOPIC_ID });
    expect(productionTarget(`/deneme-sinavlari/${PREP_ID}/podcast`)).toBeNull();
    expect(productionTarget(`/deneme-sinavlari/${PREP_ID}/video?topicId=${TOPIC_ID}`)).toBeNull();
    expect(productionTarget(`/deneme-sinavlari/${PREP_ID}/video?topicId=${TOPIC_ID}&mode=sketch_reel`)?.job).toBe("video");
    expect(productionTarget("/studio/podcast")).toBeNull();
  });

  it("aşama satırı yalnız iş kaydından; kayıt yoksa satır yok", () => {
    expect(podcastStageLine("generating_script")).toBe(PODCAST_STATUS_LABEL.generating_script);
    expect(podcastStageLine(undefined)).toBeNull();
    expect(podcastStageLine("failed")).toBeNull();
    expect(podcastStageLine("uydurma")).toBeNull();
    expect(videoStageLine("audio")).toBe(videoJobStages(true).find((item) => item.stage === "audio")?.label);
    expect(videoStageLine(null)).toBeNull();
  });

  it("hazır bağlantısı aynı isteği 0 Kredi ile açar", () => {
    const target = { job: "video" as const, prepId: PREP_ID, topicId: TOPIC_ID };
    expect(productionReadyHref(target, "v1")).toBe(`/deneme-sinavlari/${PREP_ID}/video?v=v1`);
    expect(productionReadyHref({ ...target, job: "podcast" })).toBe(`/deneme-sinavlari/${PREP_ID}/podcast?topicId=${TOPIC_ID}&kayitli=1`);
  });
});

describe("bağlam şeridi", () => {
  it("Genel seçilince bağlam yok; elle verilen bağlam önce; değişmediyse bugünkü kural", () => {
    expect(resolveContextPrepId({ explicit: "x", general: true, cockpit: "c", fallback: "f" })).toBe("x");
    expect(resolveContextPrepId({ general: true, cockpit: "c", fallback: "f" })).toBeUndefined();
    expect(resolveContextPrepId({ general: false, cockpit: null, fallback: "f" })).toBe("f");
    expect(resolveContextPrepId({ general: false, cockpit: "c", fallback: "f" })).toBe("c");
  });

  it("seçenekler ana ekranın hazırlıklarından, yoksa son çalışılandan", () => {
    const options = teacherContextOptions([{ id: "a", title: "A", daysLeft: 3, progress: { done: 1, total: 4, pct: 25 } }], null);
    expect(options).toEqual([{ id: "a", title: "A", detail: "3 gün kaldı · %25" }]);
    expect(teacherContextOptions([], { id: "f", title: "F" })).toEqual([{ id: "f", title: "F", detail: null }]);
    expect(teacherContextOptions([], null)).toEqual([]);
  });

  it("konu kilidi kuralı aynen; şerit yalnız uygulamada ve boş durumda", () => {
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("nativeApp && welcomeOpen && !liveOn && !liveTalkSlot && contextOptions.length");
    expect(panel).toContain("minimal={nativeApp}");
    expect(read("src/lib/teacher/topic-freedom.ts")).toContain("TOPIC_FREEDOM_RULE");
  });
});

describe("ekranlar", () => {
  it("üç ekran: kaynak → konular → materyal; düğme stüdyoyu seçimle açar", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="podcast" preps={[PREP]} />);
    expect(screen.getByRole("heading", { name: "Ne hakkında olsun?" })).toBeTruthy();
    expect(screen.getByText("Fotoğraf çek")).toBeTruthy();
    fireEvent.click(screen.getByText("Biyoloji · Hücre"));
    expect(screen.getByRole("heading", { name: "Hangi konu?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hazırlığın tamamını kullan" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Mitoz bölünme/ }));
    fireEvent.click(screen.getByRole("button", { name: "Seçilenleri kullan (1)" }));
    expect(screen.getByRole("heading", { name: "Materyal" })).toBeTruthy();
    const create = screen.getByRole("button", { name: `Podcast oluştur · ${flowCost("podcast")} Kredi` });
    fireEvent.click(create);
    expect(push).toHaveBeenCalledWith("/studio/podcast?topic=Mitoz+b%C3%B6l%C3%BCnme&baslat=1");
  });

  it("Android geri tuşu her ekranda bir geri; ilk ekranda sayfaya bırakır", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="test" preps={[PREP]} />);
    fireEvent.click(screen.getByText("Biyoloji · Hücre"));
    fireEvent.click(screen.getByRole("button", { name: "Hazırlığın tamamını kullan" }));
    expect(screen.getByRole("heading", { name: "Materyal" })).toBeTruthy();
    act(() => void runNativeBackHandler());
    expect(screen.getByRole("heading", { name: "Hangi konu?" })).toBeTruthy();
    act(() => void runNativeBackHandler());
    expect(screen.getByRole("heading", { name: "Ne hakkında olsun?" })).toBeTruthy();
    let handled = true;
    act(() => {
      handled = runNativeBackHandler();
    });
    expect(handled).toBe(false);
  });

  it("video: konu seçmeden devam yok, tamamı seçeneği yok", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="video" preps={[PREP]} />);
    expect(screen.queryByText("Fotoğraf çek")).toBeNull();
    fireEvent.click(screen.getByText("Biyoloji · Hücre"));
    const next = screen.getByRole("button", { name: "Bir konu seç" }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
  });

  it("süzgeç çipleri yalnız ölçüm varken", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="kartlar" preps={[{ ...PREP, topics: unmeasured }]} />);
    fireEvent.click(screen.getByText("Biyoloji · Hücre"));
    expect(screen.queryByRole("group", { name: "Süzgeç" })).toBeNull();
  });

  it("sade selam: yalnız selam, ad harf harf; hap ve gövde yok", async () => {
    const { TeacherV3Welcome } = await import("@/components/chat/teacher-v3/teacher-v3-welcome");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { container } = render(<TeacherV3Welcome firstName="Deniz" minimal onPick={() => undefined} onResume={() => undefined} />);
    expect(screen.getByText("Selam Deniz!")).toBeTruthy();
    expect(container.querySelectorAll(".cxm-hello-letter")).toHaveLength(5);
    expect(container.querySelector(".cx-v3-haps")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    const css = read("src/styles/mobile.css");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.cxm-hello-name/);
  });

  it("bağlam şeridi seçici sayfası: Genel ve hazırlıklar, işaretli seçim", async () => {
    const { TeacherContextStrip } = await import("@/components/mobile/teacher-context-strip");
    const onSelect = vi.fn();
    render(<TeacherContextStrip options={[{ id: "a", title: "Biyoloji", detail: null }]} selectedId="a" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Bağlam: Biyoloji/ }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Biyoloji/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Genel/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});

describe("üretim kartı: uçlar ve iş kaydı", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("podcast: arka plan işi, aşama kayıttan, bitince Hazır · Aç (0 Kredi)", async () => {
    const { ChatProductionCard } = await import("@/components/mobile/chat-production-card");
    let jobState = "running";
    const bodies: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST") {
        bodies.push(JSON.parse(String(init.body)));
        return json(202, { ok: true, pending: true, job: "j" });
      }
      if (url.includes("/podcast/status")) return json(200, { ok: true, status: "generating_script" });
      return json(200, { ok: true, job: { status: jobState } });
    });
    render(<ChatProductionCard target={{ job: "podcast", prepId: PREP_ID, topicId: TOPIC_ID }} context="Biyoloji · Mitoz" />);
    fireEvent.click(screen.getByRole("button", { name: productionCreateLabel("podcast") }));
    expect(await screen.findByText(PODCAST_STATUS_LABEL.generating_script)).toBeTruthy();
    expect(bodies[0]).toMatchObject({ prepId: PREP_ID, topicId: TOPIC_ID, background: true });
    jobState = "done";
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    const open = await screen.findByRole("link", { name: PRODUCTION_READY_LABEL });
    expect(open.getAttribute("href")).toBe(`/deneme-sinavlari/${PREP_ID}/podcast?topicId=${TOPIC_ID}&kayitli=1`);
  });

  it("kredi yetmezse tek Yetersiz Kredi penceresi", async () => {
    const { ChatProductionCard } = await import("@/components/mobile/chat-production-card");
    const events: Event[] = [];
    const listener = (event: Event) => events.push(event);
    window.addEventListener("cp:insufficient-credits", listener);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(402, { code: "INSUFFICIENT_CREDITS", required: 8, available: 2, deficit: 6 }));
    render(<ChatProductionCard target={{ job: "video", prepId: PREP_ID, topicId: TOPIC_ID }} context="X" />);
    fireEvent.click(screen.getByRole("button", { name: productionCreateLabel("video") }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    window.removeEventListener("cp:insufficient-credits", listener);
    expect(events).toHaveLength(1);
    expect(screen.getByRole("button", { name: productionCreateLabel("video") })).toBeTruthy();
  });

  it("uygulamada kart, web'de bugünkü bağlantı", async () => {
    const { V3StudioActions } = await import("@/components/chat/teacher-v3/teacher-v3-reply");
    const action = { kind: "podcast" as const, label: "🎧 Podcast", context: "Biyoloji", href: `/deneme-sinavlari/${PREP_ID}/podcast?topicId=${TOPIC_ID}` };
    const web = render(<V3StudioActions actions={[action]} />);
    expect(web.container.querySelector("[data-production]")).toBeNull();
    expect(web.container.querySelector("a.cx-v3-tool")).toBeTruthy();
    web.unmount();
    setNative(true);
    const app = render(<V3StudioActions actions={[action]} />);
    expect(app.container.querySelector("[data-production='podcast']")).toBeTruthy();
    expect(app.container.querySelector("a.cx-v3-tool")).toBeNull();
  });
});

describe("stüdyoların kendiliğinden başlatması", () => {
  it("baslat=1 bir kez başlatır ve adresten silinir; kaynak hazır değilse başlamaz", async () => {
    const { useStudioAutoStart, autoStartReady } = await import("@/components/learning/studio/studio-setup");
    window.history.replaceState(null, "", "/studio/podcast?topic=Mitoz&baslat=1");
    const start = vi.fn();
    function Probe({ ready }: { ready: boolean }) {
      useStudioAutoStart(true, "Mitoz", ready, start);
      return null;
    }
    const first = render(<Probe ready />);
    first.rerender(<Probe ready />);
    expect(start).toHaveBeenCalledTimes(1);
    expect(window.location.search).not.toContain("baslat");
    first.unmount();
    window.history.replaceState(null, "", "/studio/podcast?topic=Mitoz&baslat=1");
    render(<Probe ready={false} />);
    expect(start).toHaveBeenCalledTimes(1);
    expect(autoStartReady({ conversation: false, sourceMode: "topic", hasDocument: false, topic: WHOLE_DOCUMENT_TOPIC })).toBe(false);
    expect(autoStartReady({ conversation: false, sourceMode: "document", hasDocument: true, topic: WHOLE_DOCUMENT_TOPIC })).toBe(true);
  });

  it("dört stüdyo ve iki sayfa parametreyi geçirir", () => {
    for (const file of ["podcast-studio", "quiz-studio", "flashcard-studio", "true-false-studio"]) {
      expect(read(`src/components/learning/studio/${file}.tsx`)).toContain("useStudioAutoStart(");
    }
    expect(read("src/app/studio/podcast/page.tsx")).toContain('autoStart={params.baslat === "1"');
    expect(read("src/app/studio/dogru-yanlis/page.tsx")).toContain('autoStart={params.baslat === "1"}');
  });

  it("/uret korumalı; yeni öğrenci metninde yapay zekâ sözü yok", () => {
    expect(read("src/lib/supabase/middleware.ts")).toContain('"/uret",');
    for (const file of ["src/components/mobile/material-flow.tsx", "src/components/mobile/chat-production-card.tsx", "src/lib/mobile/material-flow.ts", "src/lib/mobile/chat-production.ts", "src/lib/mobile/teacher-context.ts"]) {
      const text = read(file);
      expect(text).not.toMatch(/yapay zek|\bAI\b|Plus'a özel/);
    }
  });
});
