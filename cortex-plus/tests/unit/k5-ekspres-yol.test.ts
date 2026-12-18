import { describe, expect, it, vi } from "vitest";

/*
  K5 Ekspres mod, gözden geçirme bulguları: ekspres düğüm yolda konu bölümünü bölmez ve kendi bölümünde durur (bulgu 1,
  11), yolun etiketleri ve başlığı ekspres düğümü konusuyla ve kendi adıyla gösterir, öbür adımların adını değiştirmez
  (bulgu 10), ekspres ders önden (tam uzunlukta) yazılmaz (bulgu 3). İşaretsiz yolda hiçbiri değişmez.
*/

const h = vi.hoisted(() => ({ prefetchOn: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/feature-flags")>()),
  isFeatureEnabled: async (_service: unknown, key: string) => key === "prep_engine_prefetch" && h.prefetchOn,
}));

import { buildPathSections, EXPRESS_SECTION_TITLE, pathSectionKeys, type PathSectionNode } from "@/lib/learning/path-sections";
import { FINAL_SECTION_TITLE } from "@/lib/learning/final-block";
import { expressInsertPlace, type ExpressPathNode } from "@/lib/learning/express-path";
import { pathStepLabels } from "@/lib/learning/path-step-labels";
import { nodeHeading } from "@/lib/learning/node-heading";
import { PLAN_NODE_META, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { EXPRESS_COPY, expressNodeTitle } from "@/lib/learning/express-mode";
import { decideNextStepPrefetch, queueNextStepPrefetch, type NextStepFacts } from "@/lib/learning/next-step-prefetch";
import { makeFakeDb } from "./helpers/fake-supabase";

type Node = ExpressPathNode & { kind: PlanNodeKind; title: string; sessionMeta: Record<string, unknown> };

const plan = (id: string, kind: PlanNodeKind, sortOrder: number, status: string, topic: string | null, dayIndex = 1): Node => ({
  id,
  kind,
  title: topic ? `${PLAN_NODE_META[kind].title} · ${topic}` : PLAN_NODE_META[kind].title,
  status,
  sortOrder,
  dayIndex,
  sessionMeta: topic ? { topicTitle: topic, topicId: `t-${topic}` } : {},
});

const express = (id: string, kind: "lesson" | "quiz", topic: string, status = "ready", sortOrder = 0): Node => ({
  id,
  kind,
  title: expressNodeTitle(kind, topic),
  status,
  sortOrder,
  dayIndex: 1,
  sessionMeta: { topicTitle: topic, topicId: `t-${topic}`, express: true, expressUnitId: `t-${topic}` },
});

/** Ekspres ucunun yaptığı ekleme: `exam_path_insert_after` gibi kaydırıp afterSort + 1'e koyar. */
function insertExpress(path: readonly Node[], added: Node): Node[] {
  const place = expressInsertPlace(path);
  const shifted = path.map((node) => (node.sortOrder > place.afterSort ? { ...node, sortOrder: node.sortOrder + 1 } : node));
  return [...shifted, { ...added, sortOrder: place.afterSort + 1, dayIndex: place.dayIndex ?? 1 }];
}

const sections = (path: readonly Node[]) => buildPathSections(path as readonly PathSectionNode[], null);
const titles = (path: readonly Node[]) => sections(path).map((section) => section.title);
const activeId = (path: readonly Node[]) =>
  [...path].filter((node) => node.status !== "done" && node.status !== "skipped").sort((a, b) => a.sortOrder - b.sortOrder)[0]?.id;

describe("yol bölümleri ekspres düğümle bölünmez (bulgu 1 ve 11)", () => {
  // Bulgunun örneği: Bölünme'nin dersi bitti, testi etkin, D/Y sırada; Hücre'nin ekspres dersi ekleniyor.
  const base = [
    plan("w1", "lesson", 1, "done", "Bölünme"),
    plan("w2", "quiz", 2, "ready", "Bölünme", 2),
    plan("w3", "true_false", 3, "locked", "Bölünme", 2),
    plan("u1", "lesson", 4, "locked", "Hücre", 3),
    plan("fx", "written_exam", 5, "locked", null, 4),
  ];

  it("konu ortasındaki etkin adım: öbür bölümler aynen, ekspres kendi bölümünde, yeni düğüm etkin adım", () => {
    expect(titles(base)).toEqual(["Bölünme", "Hücre", FINAL_SECTION_TITLE]);
    const after = insertExpress(base, express("E", "lesson", "Hücre"));
    expect(titles(after)).toEqual([EXPRESS_SECTION_TITLE, "Bölünme", "Hücre", FINAL_SECTION_TITLE]);
    expect(activeId(after)).toBe("E");
    // Her basışta tekrarlanmaz: ikinci ekspres düğüm ilkine katılır.
    const done = after.map((node) => (node.id === "E" ? { ...node, status: "done" } : node));
    const twice = insertExpress(done, express("E2", "quiz", "Hücre"));
    expect(titles(twice)).toEqual([EXPRESS_SECTION_TITLE, "Bölünme", "Hücre", FINAL_SECTION_TITLE]);
    expect(sections(twice)[0]!.nodes.map((node) => node.id)).toEqual(["E", "E2"]);
    expect(activeId(twice)).toBe("E2");
  });

  it("etkin adım sınav finalindeyse: bitmiş final adımları son bölümde kalır", () => {
    const finalPath = [
      plan("a", "lesson", 1, "done", "Hücre"),
      plan("b", "quiz", 2, "done", "Hücre"),
      plan("c", "flashcards", 3, "done", null, 5),
      plan("d", "final_check", 4, "ready", null, 6),
      plan("r", "readiness", 5, "locked", null, 6),
    ];
    expect(titles(finalPath)).toEqual(["Hücre", FINAL_SECTION_TITLE]);
    const after = insertExpress(finalPath, express("E", "lesson", "Bölünme"));
    expect(titles(after)).toEqual(["Hücre", EXPRESS_SECTION_TITLE, FINAL_SECTION_TITLE]);
    const final = sections(after).at(-1)!;
    expect(final.nodes.map((node) => node.id)).toEqual(["c", "d", "r"]);
    expect(activeId(after)).toBe("E");
  });

  it("işaretsiz yolda anahtarlar bugünkü gibi (ekspres anahtarı yalnız işaretli düğümde)", () => {
    expect(pathSectionKeys(base).map((key) => key.key)).toEqual(["topic:bölünme", "topic:bölünme", "topic:bölünme", "topic:hücre", "final"]);
    expect(buildPathSections(base as readonly PathSectionNode[], "w2").map((section) => section.id)).toEqual([
      "topic:bölünme:0",
      "topic:hücre:1",
      "final:2",
    ]);
  });
});

describe("yolun etiketleri ve başlığı (bulgu 10)", () => {
  const path = [
    plan("b1", "lesson", 1, "done", "Hücre Zarı"),
    plan("q1", "quiz", 2, "ready", "Hücre Zarı"),
    plan("q2", "quiz", 3, "locked", "Hücre Zarı"),
  ];

  it("ekspres düğüm kendi adını taşır; konunun dersi ve testleri adını korur", () => {
    const before = pathStepLabels(path);
    const withExpress = [express("E", "lesson", "Hücre Zarı", "done", 0), ...path, express("T", "quiz", "Hücre Zarı", "ready", 0)];
    const labels = pathStepLabels(withExpress);
    expect(labels.get("E")).toBe(EXPRESS_COPY.lessonTitle);
    expect(labels.get("T")).toBe(EXPRESS_COPY.quizTitle);
    for (const id of ["b1", "q1", "q2"]) expect(labels.get(id), id).toBe(before.get(id));
    expect(labels.get("b1")).toBe(PLAN_NODE_META.lesson.title);
    expect(labels.get("q1")).toBe(PLAN_NODE_META.quiz.title);
  });

  it("başlık konudur: 'Sıradaki' kartı türü etiketten, konuyu başlıktan okur", () => {
    expect(nodeHeading(express("E", "lesson", "Hücre Zarı"))).toBe("Hücre Zarı");
    expect(nodeHeading(express("T", "quiz", "Hücre Zarı"))).toBe("Hücre Zarı");
    // İşaretsiz düğümde başlık bugünkü gibi.
    expect(nodeHeading({ kind: "lesson", title: "Ekspres ders · Hücre Zarı", sessionMeta: { topicTitle: "Hücre Zarı" } })).toBe("Ekspres ders");
    expect(nodeHeading({ kind: "quiz", title: "Konu testi · Hücre Zarı", sessionMeta: { topicTitle: "Hücre Zarı" } })).toBe(
      nodeHeading({ kind: "quiz", title: "Konu testi · Hücre Zarı", sessionMeta: { topicTitle: "Hücre Zarı", express: false } }),
    );
  });
});

describe("ekspres ders önden yazılmaz (bulgu 3)", () => {
  const facts = (over: Partial<NextStepFacts> = {}): NextStepFacts => ({
    canSign: true,
    next: { id: "n", kind: "lesson", status: "locked" },
    nodeOpened: false,
    poolServed: false,
    todayCount: 0,
    spendable: 100,
    breakerTripped: false,
    protectionActive: false,
    costCapReached: false,
    ...over,
  });

  it("karar: ekspres ders atlanır; ekspres işaretsiz ders ve ekspres test bugünkü gibi", () => {
    expect(decideNextStepPrefetch(facts({ expressLesson: true }))).toEqual({ ok: false, reason: "express_lesson" });
    expect(decideNextStepPrefetch(facts())).toEqual({ ok: true, nodeId: "n", kind: "lesson" });
    expect(decideNextStepPrefetch(facts({ next: { id: "n", kind: "quiz", status: "ready" }, expressLesson: true }))).toEqual({
      ok: true,
      nodeId: "n",
      kind: "quiz",
    });
  });

  it("kuyruk: sıradaki adım ekspres dersse iş yazılmaz ve düğüm işaretlenmez", async () => {
    const PREP = "p1";
    const rows = [
      { id: "done", exam_prep_id: PREP, kind: "quiz", status: "done", sort_order: 1, session_meta: {} },
      { id: "E", exam_prep_id: PREP, kind: "lesson", status: "ready", sort_order: 2, session_meta: { express: true, topicTitle: "Hücre" } },
    ];
    const fake = makeFakeDb({ exam_prep_nodes: rows, prep_jobs: [] });
    const result = await queueNextStepPrefetch(fake.client as never, { origin: "http://x", userId: "u", prepId: PREP, completedNodeId: "done" });
    expect(result).toEqual({ queued: false, reason: "express_lesson" });
    expect(fake.db.tables.prep_jobs).toHaveLength(0);
    expect(fake.db.tables.exam_prep_nodes!.find((row) => row.id === "E")!.session_meta).toEqual({ express: true, topicTitle: "Hücre" });
  });

  it("açılış: ekspres derste önden yazım kaydı kısa dersin yerine verilmez", async () => {
    const { readFileSync } = await import("node:fs");
    const start = readFileSync("src/lib/learning/node/start.ts", "utf8");
    expect(start).toContain("if (freshOpen && !expressLesson && prefetchableNode(kind, node.session_meta, teachingV2)) {");
  });
});
