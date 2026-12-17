import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describeValue, makeRecordingDb } from "./helpers/recording-db";

/*
  Hazırlık Motoru Aşama 5 (17 Aralık 2026): bir sonraki adımı önden üretme. Bayrak `prep_engine_prefetch` (kuyruk
  bayrağı `prep_engine_jobs` ile birlikte). Kabul:
  - istasyon bitince yalnız bir sonraki adım kuyruğa yazılır; yalnız ders, konu testi, doğru/yanlış, kartlar;
  - yazım kredisiz, kredi öğrenci açınca düşer; günde en çok 6; maliyet tavanına uyar;
  - iş koşmadan açılırsa iş iptal edilir; aynı adım iki kez yazılmaz; bayrak kapalıyken hiçbir şey yazılmaz.
  Rota gerçek kodla, kayıt veritabanı sahtesiyle koşar; model çağrısı yok.
*/

const h = vi.hoisted(() => {
  process.env.APP_SECRET = "a5-onden-uretim-test-sirri"; // gitleaks:allow (test anahtarı, sır değil)
  return {
    timeline: [] as string[],
    afterTasks: [] as (() => unknown)[],
    service: null as unknown,
    flagsOff: new Set<string>(),
    quizInputs: [] as Record<string, unknown>[],
  };
});

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    h.afterTasks.push(task);
  },
}));
vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: async () => ({ ok: true, ctx: { userId: USER, service: h.service } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => h.service,
  createClient: async () => h.service,
}));
vi.mock("@/lib/admin/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/feature-flags")>()),
  isFeatureEnabled: async (_service: unknown, key: string) =>
    !["free_daily_credits", "referral_v2", "credit_tariff_v2", ...h.flagsOff].includes(key),
}));
vi.mock("@/lib/billing/spend-breaker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/spend-breaker")>()),
  spendBreakerState: async () => ({ enabled: true, tripped: false, spentUsd: 0, cap: null, dayStartIso: "", readAt: "" }),
}));
vi.mock("@/lib/founder-cockpit/breaker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/founder-cockpit/breaker")>()),
  heavyAiProtectionActive: async () => false,
}));
vi.mock("@/lib/learning/teacher-quiz-run", () => ({
  runTeacherQuiz: async (_service: unknown, input: Record<string, unknown>) => {
    h.quizInputs.push(input);
    return { ok: true, questions: [QUIZ_Q1, QUIZ_Q2], stages: [], softKept: 0 };
  },
}));
vi.mock("@/lib/documents/clean-pages", () => ({
  documentRunningHeaders: async () => [],
  ensureCleanPages: async () => [{ page: 1, text: "Mitozda kromozom sayısı korunur.", cleaned: false }],
}));
vi.mock("@/lib/documents/teacher-analysis-run", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/documents/teacher-analysis-run")>()),
  loadPrepDocumentIds: async () => ["doc1"],
  loadTopicTeaching: async () => ({
    brief: "",
    priority: null,
    checklist: [],
    depth: { difficulty: "hard", maxDraftAttempts: 2, quizItems: 5, line: "" },
    examPoints: [],
  }),
}));
vi.mock("@/lib/learning/source-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/learning/source-context")>();
  const block = { block: "[s.1] Mitozda kromozom sayısı korunur.", matches: [], documentName: "Biyoloji.pdf", formulas: [] };
  return {
    ...real,
    loadSourceContext: async () => block,
    loadPageSourceAcrossDocuments: async () => block,
    loadPageSourceContext: async () => block,
    widenSourcePages: async (_s: unknown, _d: unknown, _t: unknown, pages: number[]) => pages,
  };
});
vi.mock("@/lib/learning/lesson-source-resolver", () => ({
  resolveLessonSource: async () => ({
    context: { block: "[s.1] Mitozda kromozom sayısı korunur.", matches: [], documentName: "Biyoloji.pdf", formulas: [] },
    trace: { steps: [] },
    unavailable: null,
  }),
  enrichLessonSource: async (_s: unknown, _u: unknown, context: unknown) => context,
}));
vi.mock("@/lib/learning/student-memory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/learning/student-memory")>()),
  refreshStudentMemory: async () => null,
}));

import { POST } from "@/app/api/learning/exam-prep/node/route";
import { FIRST_LESSON_PREFETCH_HEADER, firstLessonPrefetchToken } from "@/lib/learning/first-lesson-prefetch";
import {
  decideNextStepPrefetch,
  istanbulDayStartIso,
  pickNextStep,
  queueNextStepPrefetch,
  requestNextStepPrefetch,
  type NextStepFacts,
} from "@/lib/learning/next-step-prefetch";
import { NEXT_STEP_DAILY_LIMIT, NEXT_STEP_KINDS } from "@/lib/learning/next-step-prefetch-core";
import { difficultyFromFamiliarity } from "@/lib/learning/lesson-open";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { PREP_JOB_HANDLERS } from "@/lib/learning/prep-job-handlers";

const USER = "00000000-0000-4000-8000-00000000aaaa";
const PREP = "00000000-0000-4000-8000-0000000000a1";
const NODE = "00000000-0000-4000-8000-0000000000b1";
const NEXT = "00000000-0000-4000-8000-0000000000b2";
const AFTER = "00000000-0000-4000-8000-0000000000b3";
const TOPIC = "00000000-0000-4000-8000-0000000000c1";
const REQ = "00000000-0000-4000-8000-0000000000f1";
const NOW = "2026-12-17T09:00:00.000Z";
const ORIGIN = "https://cortexplus.test";

const QUIZ_Q1 = {
  text: "Mitozda kromozom sayısı nasıl değişir?",
  options: ["Yarıya iner", "Değişmez", "İki katına çıkar", "Dörde katlanır", "Sıfırlanır"],
  correct: ["Değişmez"],
  multi: false,
  explanation: "Mitozda kromozom sayısı korunur.",
};
const QUIZ_Q2 = {
  text: "Mayozun sonunda kaç hücre oluşur?",
  options: ["1", "2", "3", "4", "8"],
  correct: ["4"],
  multi: false,
  explanation: "Mayoz dört hücre verir.",
};
const READY_QUIZ = { type: "quiz", questions: [QUIZ_Q1, QUIZ_Q2], teachingStandard: "konu testi", engine: "teacher" };

const facts = (over: Partial<NextStepFacts> = {}): NextStepFacts => ({
  canSign: true,
  next: { id: NEXT, kind: "quiz", status: "ready" },
  nodeOpened: false,
  poolServed: false,
  todayCount: 0,
  spendable: 100,
  breakerTripped: false,
  protectionActive: false,
  costCapReached: false,
  ...over,
});

function seed(
  options: { nextKind?: string; nextMeta?: Record<string, unknown>; nextStatus?: string; balance?: number; jobs?: Record<string, unknown>[]; prefetch?: Record<string, unknown>[]; attempts?: Record<string, unknown>[] } = {},
) {
  const meta = { topicId: "dtn1", topicTitle: "Hücre Bölünmesi", sourcePages: [1] };
  return {
    exam_preps: [
      { id: PREP, user_id: USER, title: "YKS Biyoloji", exam_type: "yks", active_topic_id: null, target_score: 80, learning_preferences: {}, hard_topics_self: [], document_id: "doc1", source_document_ids: ["doc1"] },
    ],
    exam_prep_topics: [
      { id: TOPIC, exam_prep_id: PREP, label: "Hücre Bölünmesi", measured_level: null, document_topic_node_id: "dtn1", source_refs: [{ documentId: "doc1", pages: [1] }], sort_order: 1, familiarity: "basics" },
    ],
    document_topic_nodes: [{ id: "dtn1", document_id: "doc1" }],
    documents: [{ id: "doc1", user_id: USER, source_boundary_mode: "documents_only" }],
    exam_prep_nodes: [
      { id: NODE, exam_prep_id: PREP, kind: "lesson", title: "Ders", status: "done", sort_order: 1, day_index: 1, session_meta: meta },
      { id: NEXT, exam_prep_id: PREP, kind: options.nextKind ?? "quiz", title: "Konu testi", status: options.nextStatus ?? "ready", sort_order: 2, day_index: 1, session_meta: { ...meta, ...(options.nextMeta ?? {}) } },
      { id: AFTER, exam_prep_id: PREP, kind: "flashcards", title: "Kartlar", status: "locked", sort_order: 3, day_index: 1, session_meta: meta },
    ],
    prep_jobs: options.jobs ?? [],
    exam_prep_prefetch: options.prefetch ?? [],
    exam_prep_node_attempts: options.attempts ?? [],
    credit_reservations: [],
    credit_wallets: [{ user_id: USER, period_credits: 0, bonus_topup_credits: options.balance ?? 25 }],
  } as Record<string, Record<string, unknown>[]>;
}

function rpc(name: string): { data?: unknown; error?: unknown } | undefined {
  if (name === "credit_reserve_amount") return { data: "reservation-1" };
  if (name === "credit_claim_operation") return { data: { state: "claimed", amount: CREDIT_COSTS.quiz } };
  return undefined;
}

async function run(tables: Record<string, Record<string, unknown>[]>, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const db = makeRecordingDb(tables, { timeline: h.timeline, rpc });
  h.service = db.client;
  const response = await POST(
    new Request(`${ORIGIN}/api/learning/exam-prep/node`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  for (let round = 0; round < 40 && h.afterTasks.length; round += 1) await h.afterTasks.shift()!();
  return { status: response.status, json, tables: db.tables, timeline: [...h.timeline] };
}

const DIFFICULTY = difficultyFromFamiliarity("basics");
const openBody = { prepId: PREP, nodeId: NEXT, action: "start", familiarity: "basics", mood: "neutral", difficulty: DIFFICULTY, clientRequestId: REQ };

beforeEach(() => {
  h.timeline.length = 0;
  h.afterTasks.length = 0;
  h.quizInputs.length = 0;
  h.flagsOff.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      h.timeline.push(`log.${level} ${describeValue(args)}`);
    });
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("karar (saf)", () => {
  it("uygun sıradaki adım: test, ders, doğru/yanlış, kartlar; podcast ve video yok", () => {
    expect(decideNextStepPrefetch(facts())).toEqual({ ok: true, nodeId: NEXT, kind: "quiz" });
    expect([...NEXT_STEP_KINDS].sort()).toEqual(["flashcards", "lesson", "quiz", "true_false"]);
    for (const kind of ["podcast", "video", "oral", "written_exam"]) {
      expect(decideNextStepPrefetch(facts({ next: { id: NEXT, kind, status: "ready" } }))).toEqual({ ok: false, reason: "kind_not_prefetched" });
    }
  });

  it("her engel kendi gerekçesiyle", () => {
    expect(decideNextStepPrefetch(facts({ canSign: false })).ok).toBe(false);
    expect(decideNextStepPrefetch(facts({ next: null }))).toEqual({ ok: false, reason: "no_next_step" });
    expect(decideNextStepPrefetch(facts({ next: { id: NEXT, kind: "quiz", status: "done" } }))).toEqual({ ok: false, reason: "step_closed" });
    expect(decideNextStepPrefetch(facts({ nodeOpened: true }))).toEqual({ ok: false, reason: "step_opened" });
    expect(decideNextStepPrefetch(facts({ next: { id: NEXT, kind: "lesson", status: "ready" }, poolServed: true }))).toEqual({ ok: false, reason: "pool_lesson" });
    expect(decideNextStepPrefetch(facts({ todayCount: NEXT_STEP_DAILY_LIMIT }))).toEqual({ ok: false, reason: "daily_limit" });
    expect(decideNextStepPrefetch(facts({ spendable: CREDIT_COSTS.quiz - 1 }))).toEqual({ ok: false, reason: "insufficient_credits" });
    expect(decideNextStepPrefetch(facts({ breakerTripped: true }))).toEqual({ ok: false, reason: "spend_cap" });
    expect(decideNextStepPrefetch(facts({ protectionActive: true }))).toEqual({ ok: false, reason: "protection_mode" });
    expect(decideNextStepPrefetch(facts({ costCapReached: true }))).toEqual({ ok: false, reason: "cost_cap" });
    expect(NEXT_STEP_DAILY_LIMIT).toBe(6);
  });

  it("sıradaki adım: biten düğümden sonraki ilk açık düğüm (biten, atlanan, gizli geçilir)", () => {
    const nodes = [
      { id: "a", status: "done", sort_order: 1 },
      { id: "b", status: "skipped", sort_order: 2 },
      { id: "c", status: "hidden", sort_order: 3 },
      { id: "d", status: "locked", sort_order: 4 },
    ];
    expect(pickNextStep(nodes, "a")?.id).toBe("d");
    expect(pickNextStep(nodes, "d")).toBeNull();
    expect(pickNextStep(nodes, "yok")).toBeNull();
  });

  it("gün İstanbul'a göre başlar", () => {
    expect(istanbulDayStartIso(new Date("2026-12-17T22:30:00.000Z"))).toBe("2026-12-17T21:00:00.000Z");
    expect(istanbulDayStartIso(new Date("2026-12-17T09:00:00.000Z"))).toBe("2026-12-16T21:00:00.000Z");
  });
});

describe("kuyruğa yazma (istasyon bitince)", () => {
  async function queue(tables: Record<string, Record<string, unknown>[]>) {
    const db = makeRecordingDb(tables, { timeline: h.timeline, rpc });
    const result = await queueNextStepPrefetch(db.client as never, { origin: ORIGIN, userId: USER, prepId: PREP, completedNodeId: NODE });
    return { result, tables: db.tables };
  }

  it("yalnız bir sonraki adım kuyruğa yazılır ve düğüm 'kuyrukta' diye işaretlenir", async () => {
    const { result, tables } = await queue(seed());
    expect(result).toEqual({ queued: true });
    expect(tables.prep_jobs).toHaveLength(1);
    expect(tables.prep_jobs![0]).toMatchObject({ kind: "next_step", dedupe_key: `${PREP}:next_step:${NEXT}`, payload: { origin: ORIGIN, nodeId: NEXT } });
    expect(tables.exam_prep_nodes!.find((node) => node.id === NEXT)!.session_meta).toMatchObject({ nextStepPrefetch: "queued" });
    expect(tables.exam_prep_nodes!.find((node) => node.id === AFTER)!.session_meta).not.toHaveProperty("nextStepPrefetch");
  });

  it("podcast sıradaysa iş yazılmaz", async () => {
    const { result, tables } = await queue(seed({ nextKind: "podcast" }));
    expect(result).toEqual({ queued: false, reason: "kind_not_prefetched" });
    expect(tables.prep_jobs).toHaveLength(0);
  });

  it("bugün 6 önden üretim yazıldıysa yedincisi yok", async () => {
    const jobs = Array.from({ length: NEXT_STEP_DAILY_LIMIT }, (_, index) => ({
      id: `job-${index}`,
      user_id: USER,
      prep_id: PREP,
      kind: "next_step",
      dedupe_key: `${PREP}:next_step:x${index}`,
      status: "done",
      created_at: NOW,
    }));
    const { result, tables } = await queue(seed({ jobs }));
    expect(result).toEqual({ queued: false, reason: "daily_limit" });
    expect(tables.prep_jobs).toHaveLength(NEXT_STEP_DAILY_LIMIT);
  });

  it("bayrak kapalıyken hiçbir şey yazılmaz (bugünkü gibi)", async () => {
    h.flagsOff.add("prep_engine_prefetch");
    const { result, tables } = await queue(seed());
    expect(result).toEqual({ queued: false, reason: "flag_off" });
    expect(tables.prep_jobs).toHaveLength(0);
    expect(tables.exam_prep_nodes!.find((node) => node.id === NEXT)!.session_meta).not.toHaveProperty("nextStepPrefetch");
  });

  it("kuyruk bayrağı kapalıyken de yazılmaz", async () => {
    h.flagsOff.add("prep_engine_jobs");
    const { result, tables } = await queue(seed());
    expect(result.queued).toBe(false);
    expect(tables.prep_jobs).toHaveLength(0);
  });
});

describe("kuyruk işi: yazımı imzalı iç istekle başlatır", () => {
  async function request(tables: Record<string, Record<string, unknown>[]>) {
    const db = makeRecordingDb(tables, { timeline: h.timeline, rpc });
    const fetch = vi.fn(async () => new Response(null, { status: 202 }));
    const decision = await requestNextStepPrefetch(db.client as never, { origin: ORIGIN, userId: USER, prepId: PREP, nodeId: NEXT }, { fetch: fetch as never });
    return { decision, fetch, tables: db.tables };
  }

  it("düğüm işaretlenir, imzalı istek düğümün varsayılan zorluğuyla gider", async () => {
    const { decision, fetch, tables } = await request(seed({ nextMeta: { nextStepPrefetch: "queued" } }));
    expect(decision).toEqual({ ok: true, nodeId: NEXT, kind: "quiz" });
    expect(tables.exam_prep_nodes!.find((node) => node.id === NEXT)!.session_meta).toMatchObject({ nextStepPrefetch: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/learning/exam-prep/node`);
    expect((init.headers as Record<string, string>)[FIRST_LESSON_PREFETCH_HEADER]).toMatch(new RegExp(`^${USER}\\.${NEXT}\\.`));
    expect(JSON.parse(String(init.body))).toMatchObject({ nodeId: NEXT, action: "start", difficulty: DIFFICULTY });
  });

  it("öğrenci arada açtıysa yazım istenmez", async () => {
    const { decision, fetch, tables } = await request(
      seed({ nextMeta: { nextStepPrefetch: "queued" }, attempts: [{ id: "att-1", node_id: NEXT, user_id: USER, status: "active" }] }),
    );
    expect(decision).toEqual({ ok: false, reason: "step_opened" });
    expect(fetch).not.toHaveBeenCalled();
    expect(tables.exam_prep_nodes!.find((node) => node.id === NEXT)!.session_meta).toMatchObject({ nextStepPrefetch: "queued" });
  });

  it("kredisi türün bedeline yetmiyorsa yazılmaz (açılınca ödeyemeyeceği içerik yazılmaz)", async () => {
    const { decision, fetch } = await request(seed({ balance: CREDIT_COSTS.quiz - 1 }));
    expect(decision).toEqual({ ok: false, reason: "insufficient_credits" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("kuyruk işleyicisi kayıtlı; geçici sonuçta iş yeniden denenir", async () => {
    expect(typeof PREP_JOB_HANDLERS.next_step).toBe("function");
    const db = makeRecordingDb({ exam_preps: [], exam_prep_nodes: [] }, { timeline: h.timeline, rpc });
    await expect(
      PREP_JOB_HANDLERS.next_step(db.client as never, { id: "j", prep_id: PREP, user_id: USER, kind: "next_step", payload: { origin: ORIGIN, nodeId: NEXT }, attempts: 0 }),
    ).rejects.toThrow("facts_unavailable");
  });
});

describe("rota: önden yazım ve öğrencinin açılışı", () => {
  const signed = () => ({ [FIRST_LESSON_PREFETCH_HEADER]: firstLessonPrefetchToken(USER, NEXT)! });

  it("iç istek konu testini kredisiz yazar ve hazır diye bekletir; kayıt açmaz, kredi ayırmaz", async () => {
    const result = await run(seed({ nextMeta: { nextStepPrefetch: true } }), openBody, signed());
    expect(result.status).toBe(202);
    expect(h.quizInputs).toHaveLength(1);
    expect(h.quizInputs[0]!.charge).toBe(false);
    expect(result.tables.exam_prep_prefetch).toHaveLength(1);
    expect(result.tables.exam_prep_prefetch![0]).toMatchObject({ node_id: NEXT, status: "ready" });
    expect((result.tables.exam_prep_prefetch![0]!.payload as { type?: string }).type).toBe("quiz");
    expect(result.tables.exam_prep_node_attempts).toHaveLength(0);
    expect(result.timeline.some((line) => line.startsWith("rpc credit_"))).toBe(false);
  });

  it("işaretsiz düğüm iç istekle yazdırılamaz", async () => {
    const result = await run(seed(), openBody, signed());
    expect(result.status).toBe(202);
    expect(h.quizInputs).toHaveLength(0);
    expect(result.tables.exam_prep_prefetch).toHaveLength(0);
  });

  it("öğrenci açınca hazır test verilir: model yok, türün kredisi açılışta düşer", async () => {
    const result = await run(
      seed({
        nextMeta: { nextStepPrefetch: true },
        prefetch: [{ node_id: NEXT, exam_prep_id: PREP, user_id: USER, topic_id: TOPIC, familiarity: "basics", status: "ready", payload: READY_QUIZ, created_at: NOW, updated_at: NOW }],
      }),
      openBody,
    );
    expect(result.status).toBe(200);
    expect(h.quizInputs).toHaveLength(0);
    expect(result.tables.exam_prep_prefetch).toHaveLength(0);
    expect(result.tables.exam_prep_node_attempts).toHaveLength(1);
    expect((result.tables.exam_prep_node_attempts![0]!.payload as { type?: string }).type).toBe("quiz");
    const reserve = result.timeline.find((line) => line.startsWith("rpc credit_reserve_amount"));
    expect(reserve).toContain(`"p_amount":${CREDIT_COSTS.quiz}`);
    expect(result.timeline.some((line) => line.startsWith("rpc credit_commit"))).toBe(true);
  });

  it("öğrenci başka zorluk seçtiyse hazır test verilmez (canlı yazım; hazır satır yerinde)", async () => {
    const other = DIFFICULTY === "ileri" ? "kolay" : "ileri";
    const result = await run(
      seed({
        nextMeta: { nextStepPrefetch: true },
        prefetch: [{ node_id: NEXT, exam_prep_id: PREP, user_id: USER, topic_id: TOPIC, familiarity: "basics", status: "ready", payload: READY_QUIZ, created_at: NOW, updated_at: NOW }],
      }),
      { ...openBody, difficulty: other },
    );
    expect(h.quizInputs).toHaveLength(1);
    expect(result.tables.exam_prep_prefetch).toHaveLength(1);
  });

  it("iş henüz koşmadan açılırsa kuyruktaki iş iptal edilir", async () => {
    const job = { id: "job-1", user_id: USER, prep_id: PREP, kind: "next_step", dedupe_key: `${PREP}:next_step:${NEXT}`, status: "queued", created_at: NOW };
    const result = await run(seed({ nextMeta: { nextStepPrefetch: "queued" }, jobs: [job] }), openBody);
    expect(h.quizInputs).toHaveLength(1);
    expect(result.tables.prep_jobs![0]).toMatchObject({ status: "done" });
  });
});

describe("bekçiler", () => {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

  it("tamamlama öğretim hafızasından SONRA kuyruğa yazar; bayrak kapalıyken iş planlanmaz", () => {
    const complete = read("src/lib/learning/node/complete.ts");
    expect(complete).toContain("isFeatureEnabled(service, NEXT_STEP_PREFETCH_FLAG, userId)");
    const memory = complete.indexOf("await memoryTask()");
    const next = complete.indexOf("await nextStepTask()");
    expect(memory).toBeGreaterThan(0);
    expect(next).toBeGreaterThan(memory);
  });

  it("test, kart ve doğru/yanlış üreticileri yalnız önden yazımda kredisiz yazar (K4'ün kredisiz ilk konusu bu türlerde aynen)", () => {
    for (const file of ["quiz", "cards", "true-false"]) {
      const source = read(`src/lib/learning/node/${file}.ts`);
      expect(source, file).toContain("...(input.prefetched === true ? { charge: false } : {})");
      expect(source, file).not.toContain("input.charge");
    }
    expect(read("src/lib/learning/node/generation.ts")).toContain("...(prefetch ? { prefetched: true } : {})");
  });

  it("K1'in maliyet tavanına uyar; yönetim panelinde bayrak tanımlı", () => {
    expect(read("src/lib/learning/next-step-prefetch.ts")).toContain("canIssuePrefetch(service, input.userId)");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "prep_engine_prefetch"');
  });
});
