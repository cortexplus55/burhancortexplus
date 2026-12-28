// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

import { tidyTitleSpacing } from "@/lib/text/title-spacing";
import { FOLLOW_UP_QUIZ_LABEL, isDistinctStepLabel, pathStepLabel, pathStepLabels } from "@/lib/learning/path-step-labels";
import { sectionSketchHref } from "@/lib/learning/path-section-media";
import { buildPathSections, sectionStatusLine } from "@/lib/learning/path-sections";
import { countPathSteps, pathCompletion } from "@/lib/learning/prep-metrics";
import {
  isRestudyTourNode,
  nextRestudyHref,
  restudySequence,
  restudyToken,
  RESTUDY_SOLVABLE_KINDS,
  type RestudyNode,
} from "@/lib/learning/free-restudy";
import { savedNodeIds } from "@/lib/learning/restudy-nodes";
import {
  markProgressStale,
  PROGRESS_CLOCK_SKEW_MS,
  PROGRESS_SCOPE_OVERVIEW,
  PROGRESS_SCOPE_PREP_LIST,
  prepProgressScope,
  takeProgressStale,
} from "@/lib/learning/progress-freshness";
import { progressPaths, revalidatePrepProgress } from "@/lib/learning/progress-revalidate";
import { resetRouteFreshnessForTests } from "@/lib/ui/route-freshness";
import { useProgressFreshness } from "@/components/parity/progress-freshness";

afterEach(cleanup);
const ROOT = path.resolve(__dirname, "../..");
const source = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("başlık boşlukları (otomatik hazırlık, ünite ve konu adları)", () => {
  it("noktalama öncesi boşluk ve çift boşluk düşer, virgülden sonra tek boşluk kalır", () => {
    expect(tidyTitleSpacing("Birinci konu , ikinci konu  ve üçüncü konu")).toBe("Birinci konu, ikinci konu ve üçüncü konu");
    expect(tidyTitleSpacing("Ünite adı : alt başlık")).toBe("Ünite adı: alt başlık");
    expect(tidyTitleSpacing("( Ek bilgi )  ve sonu .")).toBe("(Ek bilgi) ve sonu.");
    expect(tidyTitleSpacing("A,B ve C")).toBe("A, B ve C");
  });

  it("sayıların içindeki virgül ve nokta bozulmaz", () => {
    expect(tidyTitleSpacing("Oran 2,5 ve 3.14 değerleri")).toBe("Oran 2,5 ve 3.14 değerleri");
  });
});

describe("aynı konu bloğunda aynı tür adımlar ayırt edilir", () => {
  const topicA = { topicTitle: "Birinci konu", topicId: "t-a" };
  const topicB = { topicTitle: "İkinci konu", topicId: "t-b" };
  const nodes = [
    { id: "l1", kind: "lesson", sortOrder: 1, sessionMeta: topicA },
    { id: "q1", kind: "quiz", sortOrder: 2, sessionMeta: topicA },
    { id: "q2", kind: "quiz", sortOrder: 3, sessionMeta: topicA },
    { id: "q3", kind: "quiz", sortOrder: 4, sessionMeta: topicA },
    { id: "tf1", kind: "true_false", sortOrder: 5, sessionMeta: topicA },
    { id: "tf2", kind: "true_false", sortOrder: 6, sessionMeta: topicA },
    { id: "q4", kind: "quiz", sortOrder: 7, sessionMeta: topicB },
    { id: "fc", kind: "final_check", sortOrder: 8, sessionMeta: null },
    { id: "rd", kind: "readiness", sortOrder: 9, sessionMeta: null },
  ];

  it("ilk test 'Konu testi', sonrakiler 'Pekiştirme testi', 'Pekiştirme testi 2'; öbür türlerde sıra numarası", () => {
    const labels = pathStepLabels(nodes);
    expect(labels.get("q1")).toBe("Konu testi");
    expect(labels.get("q2")).toBe(FOLLOW_UP_QUIZ_LABEL);
    expect(labels.get("q3")).toBe(`${FOLLOW_UP_QUIZ_LABEL} 2`);
    expect(labels.get("tf1")).toBe("Doğru/Yanlış");
    expect(labels.get("tf2")).toBe("Doğru/Yanlış 2");
    // Başka konunun ilk testi yine "Konu testi"; konu bloğu dışındaki adımlar türün adını taşır.
    expect(labels.get("q4")).toBe("Konu testi");
    expect(labels.get("fc")).toBe("Son kontrol");
  });

  it("konu bloğunda hiçbir iki adım aynı etiketi taşımaz", () => {
    const labels = pathStepLabels(nodes);
    const inA = nodes.filter((node) => node.sessionMeta?.topicId === "t-a").map((node) => labels.get(node.id));
    expect(new Set(inA).size).toBe(inA.length);
  });

  it("kardeşler bilinmiyorsa kayıttaki test sırası okunur; bölünmüş ünitenin dersi kendi parçasını yazar", () => {
    expect(pathStepLabel({ kind: "quiz", title: "İkinci test" })).toBe(FOLLOW_UP_QUIZ_LABEL);
    expect(pathStepLabel({ kind: "quiz", sessionMeta: { practiceVariant: 2 } })).toBe(`${FOLLOW_UP_QUIZ_LABEL} 2`);
    expect(pathStepLabel({ kind: "quiz" })).toBe("Konu testi");
    expect(pathStepLabel({ kind: "lesson", sessionMeta: { lessonPart: 2, lessonParts: 3 } })).toBe("Ders 2/3");
    expect(isDistinctStepLabel("quiz", "Konu testi")).toBe(false);
    expect(isDistinctStepLabel("quiz", FOLLOW_UP_QUIZ_LABEL)).toBe(true);
  });

  it("yol, Sıradaki kartı ve Sınavlar kartı aynı işlevi okur", () => {
    expect(source("src/components/parity/exam-prep-home.tsx")).toMatch(/pathStepLabels\(nodes\)/);
    expect(source("src/lib/learning/prep-cards.ts")).toMatch(/pathStepLabel\(own, steps\)/);
    expect(source("src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/page.tsx")).toMatch(/pathStepLabel\(/);
  });
});

describe("her konu bloğunda 1 Dk Çizimli Video kısayolu", () => {
  const topics = [
    { id: "row-1", label: "Birinci konu", documentTopicNodeId: "doc-1" },
    { id: "row-2", label: "İkinci konu", documentTopicNodeId: "doc-2" },
    { id: "row-3", label: "Üçüncü konu" },
  ];

  it("konu belge konu düğümünün kimliğiyle de, adıyla da bulunur; bulunamazsa konu seçimli sayfa", () => {
    const byDocId = sectionSketchHref("p", { id: "topic:0", title: "x", nodes: [{ sessionMeta: { topicId: "doc-2" } }] }, topics);
    expect(byDocId).toBe("/deneme-sinavlari/p/video?topicId=row-2&mode=sketch_reel");
    const byLabel = sectionSketchHref("p", { id: "topic:1", title: "Üçüncü konu", nodes: [{ sessionMeta: null }] }, topics);
    expect(byLabel).toBe("/deneme-sinavlari/p/video?topicId=row-3&mode=sketch_reel");
    const unknown = sectionSketchHref("p", { id: "topic:2", title: "Bilinmeyen", nodes: [] }, topics);
    expect(unknown).toBe("/deneme-sinavlari/p/video?mode=sketch_reel");
  });

  it("konu bloğu olmayan bölümde (sınav finali, tarihli tekrar) kısayol yok", () => {
    expect(sectionSketchHref("p", { id: "final:3", title: "Final", nodes: [] }, topics)).toBeNull();
    expect(sectionSketchHref("p", { id: "topic:4", title: "Tekrar", review: true, nodes: [] }, topics)).toBeNull();
  });

  it("kısayol bölüm açık olmasa da çizilir (konu sayısından bağımsız)", () => {
    const home = source("src/components/parity/exam-prep-home.tsx");
    expect(home).toMatch(/const sketchHref = sectionSketchHref\(prepId, section, topics\);/);
    expect(home).not.toMatch(/open && sketchHref/);
  });
});

describe("üst sayaç ve yol bölümleri tek kaynaktan", () => {
  const meta = { topicTitle: "Birinci konu" };
  const nodes = [
    { id: "a", kind: "lesson" as const, sortOrder: 1, status: "done", sessionMeta: meta },
    { id: "b", kind: "quiz" as const, sortOrder: 2, status: "ready", sessionMeta: meta },
    { id: "c", kind: "podcast" as const, sortOrder: 3, status: "locked", sessionMeta: meta },
    { id: "d", kind: "final_check" as const, sortOrder: 4, status: "locked", sessionMeta: null },
    { id: "e", kind: "readiness" as const, sortOrder: 5, status: "locked", sessionMeta: null },
  ];

  it("bölümlerin adım toplamı üst sayacın paydasına eşit; 'Hazırsın' sayılmaz", () => {
    const sections = buildPathSections(nodes, "b");
    const sum = sections.reduce((total, section) => total + section.total, 0);
    expect(sum).toBe(pathCompletion(nodes).total);
    expect(sum).toBe(4);
  });

  it("ücretsiz hesapta açılamayan Plus adımı ikisinde de sayılmaz", () => {
    const skip = new Set(["podcast"]);
    const sections = buildPathSections(nodes, "b", { skipKinds: skip });
    const sum = sections.reduce((total, section) => total + section.total, 0);
    expect(sum).toBe(pathCompletion(nodes, skip).total);
    expect(countPathSteps(nodes, skip)).toEqual({ done: 1, total: 3 });
  });

  it("yalnız kilometre taşı olan bölüm '0 adım' yazmaz", () => {
    expect(sectionStatusLine({ done: 0, total: 0, locked: true, complete: false, active: false }, null)).toBe("Kilitli");
    expect(sectionStatusLine({ done: 0, total: 2, locked: true, complete: false, active: false }, null)).toBe("2 adım · Kilitli");
  });
});

describe("'Karışık sırayla çöz' ilk çözülebilir adımı açar", () => {
  const nodes: RestudyNode[] = [
    { id: "lesson", kind: "lesson", status: "done", sortOrder: 1 },
    { id: "podcast", kind: "podcast", status: "done", sortOrder: 2 },
    { id: "cards", kind: "flashcards", status: "done", sortOrder: 3 },
    { id: "quiz", kind: "quiz", status: "done", sortOrder: 4 },
    { id: "skipped", kind: "quiz", status: "done", sortOrder: 5, saved: false },
    { id: "written", kind: "written_exam", status: "done", sortOrder: 6 },
    { id: "tf", kind: "true_false", status: "done", sortOrder: 7 },
    { id: "locked", kind: "quiz", status: "locked", sortOrder: 8 },
    { id: "ready", kind: "quiz", status: "ready", sortOrder: 9 },
  ];

  it("karışık tur her tohumda doğrudan çözülebilir bir soru/testle başlar", () => {
    for (let index = 0; index < 60; index += 1) {
      const sequence = restudySequence(nodes, "mixed", `seed${index}`);
      const first = nodes.find((node) => node.id === sequence[0]);
      expect(first && RESTUDY_SOLVABLE_KINDS.has(first.kind)).toBe(true);
      expect(first?.status).toBe("done");
    }
  });

  it("kilitli, hazırlanmamış, gövdesi olmayan adım ve yazılı deneme tura girmez; adım eksilmez", () => {
    const mixed = restudySequence(nodes, "mixed", "abcd1234");
    expect([...mixed].sort()).toEqual(["cards", "lesson", "podcast", "quiz", "tf"]);
    expect(restudySequence(nodes, "path", "")).toEqual(["lesson", "podcast", "cards", "quiz", "tf"]);
    expect(isRestudyTourNode({ kind: "written_exam", status: "done" })).toBe(false);
    expect(isRestudyTourNode({ kind: "quiz", status: "done", saved: false })).toBe(false);
  });

  it("aynı tohum aynı sırayı verir: düğüm sayfasının 'sıradaki adım'ı turla tutarlı", () => {
    const seed = "k9f2a1";
    const sequence = restudySequence(nodes, "mixed", seed);
    expect(restudySequence(nodes, "mixed", seed)).toEqual(sequence);
    const token = restudyToken("mixed", seed);
    const next = nextRestudyHref({ prepId: "p", nodes, token, currentNodeId: sequence[0]! });
    expect(next).toContain(`/dugum/${sequence[1]}?`);
  });

  it("çözülebilir adım yoksa tur olduğu gibi kalır", () => {
    const only = nodes.filter((node) => node.kind === "lesson" || node.kind === "podcast");
    expect(restudySequence(only, "mixed", "abcd").sort()).toEqual(["lesson", "podcast"]);
  });

  it("kayıtlı gövde: atlama kaydı ve yazımı süren kayıt gövde sayılmaz", () => {
    const saved = savedNodeIds([
      { node_id: "a", body_type: "quiz", building: null },
      { node_id: "b", body_type: "skipped", building: null },
      { node_id: "c", body_type: "lesson", building: "true" },
      { node_id: "d", body_type: null, building: null },
    ]);
    expect([...saved]).toEqual(["a"]);
  });

  it("yönlendirici ve düğüm sayfası aynı listeyi okur", () => {
    expect(source("src/app/deneme-sinavlari/[prepId]/yeniden/page.tsx")).toMatch(/loadRestudyNodes\(/);
    expect(source("src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/page.tsx")).toMatch(/loadRestudyNodes\(service/);
  });
});

describe("İlerleme önbelleği tamamlanınca anında geçersiz", () => {
  beforeEach(() => {
    revalidatePath.mockReset();
    window.localStorage.clear();
  });

  it("sunucu: hazırlığın sayfası, hazırlık listesi ve genel İlerleme yeniden doğrulanır; hata tamamlamayı düşürmez", () => {
    expect(progressPaths("prep-1")).toEqual(["/deneme-sinavlari/prep-1", "/deneme-sinavlari", "/ilerleme"]);
    expect(revalidatePrepProgress("prep-1")).toEqual(progressPaths("prep-1"));
    expect(revalidatePath.mock.calls.map((call) => call[0])).toEqual(progressPaths("prep-1"));
    revalidatePath.mockImplementation(() => {
      throw new Error("Invariant: static generation store missing");
    });
    expect(() => revalidatePrepProgress("prep-1")).not.toThrow();
    expect(revalidatePrepProgress(null)).toEqual([]);
  });

  it("her tamamlama yolu doğru hazırlık için sunucu geçersizleştirmesini çağırır", () => {
    const complete = source("src/lib/learning/node/complete.ts");
    const rpcCheck = complete.indexOf("if (completeError || !completed)");
    const call = complete.indexOf("revalidatePrepProgress(prepId);");
    expect(rpcCheck).toBeGreaterThan(0);
    expect(call).toBeGreaterThan(rpcCheck);
    expect(source("src/lib/learning/node/actions/skip-learned.ts")).toMatch(/revalidatePrepProgress\(prepId\)/);
    expect(source("src/lib/learning/mock-exam/grade-exam.ts")).toMatch(/revalidatePrepProgress\(\s*typeof exam\.exam_prep_id === "string"/);
    for (const route of ["quiz/grade", "oral/grade", "mistakes/review"]) {
      expect(source(`src/app/api/learning/${route}/route.ts`)).toMatch(/revalidatePrepProgress\(null\)/);
    }
  });

  it("istemci: tamamlayan her ekran ilgili hazırlığı bayat işaretler", () => {
    expect(source("src/components/parity/exam-node/use-node-lifecycle.ts")).toMatch(/markProgressStale\(prepId\)/);
    expect(source("src/components/parity/exam-runner.tsx")).toMatch(/markProgressStale\(prepId\)/);
    expect(source("src/components/parity/paper-exam-runner.tsx")).toMatch(/markProgressStale\(prepId\)/);
    expect(source("src/components/parity/learned-skip-bar.tsx")).toMatch(/markProgressStale\(prepId\)/);
    for (const file of [
      "src/components/learning/studio/quiz-studio.tsx",
      "src/components/learning/studio/oral-studio.tsx",
      "src/components/learning/studio/written-studio.tsx",
      "src/components/parity/mistake-runner.tsx",
    ]) {
      expect(source(file)).toMatch(/markProgressStale\(null\)/);
    }
  });

  it("işaret bir kez okunur; işaretten açıkça sonra çizilen sayfa yenilenmez, saat farkı payı eskiyi taze saymaz", () => {
    const store = memoryStore();
    markProgressStale("prep-1", { now: 1_000_000, store });
    expect(takeProgressStale(PROGRESS_SCOPE_OVERVIEW, 999_000, { now: 1_000_100, store })).toBe(true);
    expect(takeProgressStale(PROGRESS_SCOPE_OVERVIEW, 999_000, { now: 1_000_100, store })).toBe(false);
    // Çizim işaretten birkaç saniye sonra (saat farkı payı içinde): yine bir kez yenilenir.
    expect(takeProgressStale(prepProgressScope("prep-1"), 1_000_500, { now: 1_000_600, store })).toBe(true);
    // Çizim işaretten payı aşacak kadar sonra: taze, yenilenmez.
    const late = 1_000_000 + PROGRESS_CLOCK_SKEW_MS + 1;
    expect(takeProgressStale(PROGRESS_SCOPE_PREP_LIST, late, { now: late + 10, store })).toBe(false);
  });

  it("kanca: işaret varsa sayfa açılışında bir kez router.refresh(), önbellekten dönüşte de", () => {
    const refresh = vi.fn();
    const router = { refresh };
    function Probe({ renderedAt }: { renderedAt: number }) {
      useProgressFreshness(prepProgressScope("prep-1"), renderedAt, router);
      return null;
    }
    const renderedAt = Date.now() - 60_000;
    markProgressStale("prep-1");
    render(<Probe renderedAt={renderedAt} />);
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new Event("pageshow"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    markProgressStale("prep-1");
    act(() => {
      window.dispatchEvent(new Event("pageshow"));
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("K081 · başka cihazın ilerlemesi için dönüşte yerel işaret olmadan bir kez yeniler", () => {
    resetRouteFreshnessForTests();
    const refresh = vi.fn();
    function Probe() {
      useProgressFreshness(PROGRESS_SCOPE_OVERVIEW, Date.now(), { refresh });
      return null;
    }
    const view = render(<Probe />);
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      window.dispatchEvent(new Event("online"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    view.unmount();
    resetRouteFreshnessForTests();
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it("ilk yüklemede işaret yoksa yenileme yok", () => {
    const refresh = vi.fn();
    function Probe() {
      useProgressFreshness(PROGRESS_SCOPE_OVERVIEW, Date.now(), { refresh });
      return null;
    }
    render(<Probe />);
    expect(refresh).not.toHaveBeenCalled();
  });
});
