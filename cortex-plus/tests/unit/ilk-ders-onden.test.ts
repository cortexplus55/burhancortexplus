import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describeValue, makeRecordingDb } from "./helpers/recording-db";

/*
  İlk dersin önden yazımı (10 Aralık 2026, T-2; ürün sahibinin kararı). "Önceden üretim yok" kuralının (3 Aralık 2026)
  tek istisnası: hesabın ilk hazırlığının ilk ders adımı kurulumdan sonra kredisiz yazılır; öğrenci açınca 5 Kredi düşer;
  yazım sürerken açarsa devralır. Kabul: ilk hazırlıkta ders önceden yazılıyor ve açılışta 5 Kredi düşüyor; açılmazsa
  kredi düşmüyor; kredisi 5'in altındaki hesapta yazılmıyor. Bekçi: ikinci hazırlıkta, ikinci derste, test/kart/
  podcast'te önceden yazım yok. Rota gerçek kodla, kayıt veritabanı sahtesiyle koşar; model çağrısı yok.
*/

const h = vi.hoisted(() => {
  process.env.APP_SECRET = "ilk-ders-onden-test-sirri";
  return {
    timeline: [] as string[],
    afterTasks: [] as (() => unknown)[],
    service: null as unknown,
    engineInputs: [] as Record<string, unknown>[],
    breakerTripped: false,
    protection: false,
    /** Motor yazarken olan şey (öğrencinin dersi açıp yazımı devralması). */
    duringEngine: null as (() => void) | null,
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
  isFeatureEnabled: async (_service: unknown, key: string) => !["free_daily_credits", "referral_v2", "credit_tariff_v2"].includes(key),
}));
vi.mock("@/lib/billing/spend-breaker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/spend-breaker")>()),
  spendBreakerState: async () => ({ enabled: true, tripped: h.breakerTripped, spentUsd: 0, cap: null, dayStartIso: "", readAt: "" }),
}));
vi.mock("@/lib/founder-cockpit/breaker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/founder-cockpit/breaker")>()),
  heavyAiProtectionActive: async () => h.protection,
}));
vi.mock("@/lib/learning/teacher-lesson-run", () => ({
  runTeacherLesson: async (_service: unknown, input: Record<string, unknown>) => {
    h.engineInputs.push(input);
    (input.onFirstToken as (() => void) | undefined)?.();
    // Önden yazım da kavram kavram yayımlar: ilk kavram yazılınca devralan öğrenci onu görür.
    const publish = input.onPublish as ((published: Record<string, unknown>) => Promise<void>) | undefined;
    if (publish) await publish({ lesson: { ...LESSON, screens: [LESSON.screens[0]] }, upcoming: ["Mayoz"] });
    h.duringEngine?.();
    return { ok: true, lesson: LESSON, calls: 1, ms: 0, remainingLow: [], fixTriggers: [], dropped: [], draftNote: null };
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
import {
  FIRST_LESSON_PREFETCH_HEADER,
  decideFirstLessonPrefetch,
  firstLessonPrefetchToken,
  requestFirstLessonPrefetch,
  verifyFirstLessonPrefetchToken,
  type FirstLessonFacts,
} from "@/lib/learning/first-lesson-prefetch";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { readNodeStage, resetNodeStagesForTests } from "@/lib/learning/node-stage";

const USER = "00000000-0000-4000-8000-00000000aaaa";
const PREP = "00000000-0000-4000-8000-0000000000a1";
const NODE = "00000000-0000-4000-8000-0000000000b1";
const NEXT = "00000000-0000-4000-8000-0000000000b2";
const TOPIC = "00000000-0000-4000-8000-0000000000c1";
const REQ = "00000000-0000-4000-8000-0000000000f1";
const NOW = "2026-12-10T09:00:00.000Z";

const check = {
  type: "check",
  check: {
    type: "mcq",
    prompt: "Kromozomlar hangi evrede dizilir?",
    options: ["Profaz", "Metafaz", "Anafaz", "Telofaz", "İnterfaz"],
    answerIndex: 1,
    explanation: "Kromozomlar metafazda ortada dizilir.",
    optionWhy: ["Erken evre.", "Doğru.", "Ayrılma.", "Son evre.", "Bölünme dışı."],
  },
};
const LESSON = {
  format: 3,
  title: "Hücre Bölünmesi",
  overview: "Mitoz eş hücre verir.",
  screens: [
    { heading: "Mitoz", concept: "Mitoz", blocks: [{ type: "text", text: "Mitoz eş hücre verir." }, check] },
    { heading: "Mayoz", concept: "Mayoz", blocks: [{ type: "text", text: "Mayoz dört hücre verir." }, check] },
  ],
  summary: ["Mitoz eş hücre verir.", "Mayoz dört hücre verir."],
};
const READY_PAYLOAD = { type: "lesson", lesson: LESSON, title: "Hücre Bölünmesi", engine: "teacher", refunded: false };

function seed(options: { flagged?: boolean; kind?: string; balance?: number; prefetch?: Record<string, unknown>[]; attempts?: Record<string, unknown>[]; reservations?: Record<string, unknown>[] } = {}) {
  const meta = { topicId: "dtn1", topicTitle: "Hücre Bölünmesi", sourcePages: [1], ...(options.flagged === false ? {} : { firstLessonPrefetch: true }) };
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
      { id: NODE, exam_prep_id: PREP, kind: options.kind ?? "lesson", title: "Ders", status: "ready", sort_order: 1, day_index: 1, session_meta: meta },
      { id: NEXT, exam_prep_id: PREP, kind: "quiz", title: "Konu testi", status: "locked", sort_order: 2, day_index: 1, session_meta: meta },
    ],
    exam_prep_prefetch: options.prefetch ?? [],
    exam_prep_node_attempts: options.attempts ?? [],
    credit_reservations: options.reservations ?? [],
    credit_wallets: [{ user_id: USER, period_credits: 0, bonus_topup_credits: options.balance ?? 25 }],
  } as Record<string, Record<string, unknown>[]>;
}

function rpc(name: string): { data?: unknown; error?: unknown } | undefined {
  if (name === "credit_reserve_amount") return { data: "reservation-1" };
  if (name === "credit_claim_operation") return { data: { state: "claimed", amount: CREDIT_COSTS.lesson } };
  return undefined;
}

async function run(
  tables: Record<string, Record<string, unknown>[]>,
  body: Record<string, unknown>,
  options: { headers?: Record<string, string>; rpc?: typeof rpc } = {},
) {
  const db = makeRecordingDb(tables, { timeline: h.timeline, rpc: options.rpc ?? rpc });
  h.service = db.client;
  const response = await POST(
    new Request("https://cortexplus.test/api/learning/exam-prep/node", {
      method: "POST",
      headers: { "content-type": "application/json", ...(options.headers ?? {}) },
      body: JSON.stringify(body),
    }),
  );
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  for (let round = 0; round < 40 && h.afterTasks.length; round += 1) await h.afterTasks.shift()!();
  return { status: response.status, json, tables: db.tables, timeline: [...h.timeline] };
}

const prefetchBody = { prepId: PREP, nodeId: NODE, action: "start", familiarity: "basics", mood: "neutral", difficulty: "orta", lessonFormat: 3, clientRequestId: REQ };
const signed = (nodeId = NODE) => ({ [FIRST_LESSON_PREFETCH_HEADER]: firstLessonPrefetchToken(USER, nodeId)! });

beforeEach(() => {
  h.timeline.length = 0;
  h.afterTasks.length = 0;
  h.engineInputs.length = 0;
  h.breakerTripped = false;
  h.protection = false;
  h.duringEngine = null;
  resetNodeStagesForTests();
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

describe("uygunluk kararı (saf)", () => {
  const base: FirstLessonFacts = {
    otherPreps: 0,
    prefetchedBefore: false,
    lessonNode: { id: NODE, status: "ready" },
    nodeOpened: false,
    poolServed: false,
    spendable: 25,
    breakerTripped: false,
    protectionActive: false,
    canSign: true,
  };
  it("ilk hazırlığın açılmamış ilk dersi, kredisi yeten hesapta yazılır", () => {
    expect(decideFirstLessonPrefetch(base)).toEqual({ ok: true, nodeId: NODE });
    expect(decideFirstLessonPrefetch({ ...base, spendable: Number.POSITIVE_INFINITY })).toEqual({ ok: true, nodeId: NODE });
    expect(decideFirstLessonPrefetch({ ...base, spendable: CREDIT_COSTS.lesson }).ok).toBe(true);
  });
  it.each([
    ["not_first_prep", { otherPreps: 1 }],
    ["prefetched_before", { prefetchedBefore: true }],
    ["no_lesson", { lessonNode: null }],
    ["lesson_closed", { lessonNode: { id: NODE, status: "done" } }],
    ["lesson_opened", { nodeOpened: true }],
    ["pool_lesson", { poolServed: true }],
    ["insufficient_credits", { spendable: CREDIT_COSTS.lesson - 1 }],
    ["spend_cap", { breakerTripped: true }],
    ["protection_mode", { protectionActive: true }],
    ["no_secret", { canSign: false }],
  ] as const)("%s → yazılmaz", (reason, patch) => {
    expect(decideFirstLessonPrefetch({ ...base, ...(patch as Partial<FirstLessonFacts>) })).toEqual({ ok: false, reason });
  });
});

describe("imzalı başlık", () => {
  it("doğru imza kimliği verir; bozuk, süresi geçmiş ya da başka düğümün imzası geçmez", () => {
    const token = firstLessonPrefetchToken(USER, NODE)!;
    expect(verifyFirstLessonPrefetchToken(token)).toEqual({ userId: USER, nodeId: NODE });
    expect(verifyFirstLessonPrefetchToken(`${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`)).toBeNull();
    expect(verifyFirstLessonPrefetchToken(token.replace(NODE, NEXT))).toBeNull();
    expect(verifyFirstLessonPrefetchToken(token, Date.now() + 3 * 60_000)).toBeNull();
    expect(verifyFirstLessonPrefetchToken(null)).toBeNull();
  });
});

describe("kurulumdan tetik", () => {
  async function trigger(tables: Record<string, Record<string, unknown>[]>) {
    const db = makeRecordingDb(tables, { timeline: h.timeline, rpc });
    const fetch = vi.fn(async () => new Response(null, { status: 202 }));
    const decision = await requestFirstLessonPrefetch(db.client as never, { origin: "https://cortexplus.test", userId: USER, prepId: PREP }, { fetch: fetch as never });
    return { decision, fetch, tables: db.tables };
  }

  it("ilk hazırlıkta ilk ders düğümü işaretlenir ve imzalı istek gider", async () => {
    const { decision, fetch, tables } = await trigger(seed({ flagged: false }));
    expect(decision).toEqual({ ok: true, nodeId: NODE });
    expect(tables.exam_prep_nodes![0]!.session_meta).toMatchObject({ firstLessonPrefetch: true, topicId: "dtn1" });
    expect(tables.exam_prep_nodes![1]!.session_meta).not.toHaveProperty("firstLessonPrefetch");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://cortexplus.test/api/learning/exam-prep/node");
    expect(verifyFirstLessonPrefetchToken((init.headers as Record<string, string>)[FIRST_LESSON_PREFETCH_HEADER]!)).toEqual({ userId: USER, nodeId: NODE });
    expect(JSON.parse(String(init.body))).toMatchObject({ prepId: PREP, nodeId: NODE, action: "start", lessonFormat: 3 });
  });

  it("ikinci hazırlıkta hiçbir şey yazılmaz (deneme ve hedef kaydı hazırlık sayılmaz)", async () => {
    const second = seed({ flagged: false });
    second.exam_preps!.push({ id: "00000000-0000-4000-8000-0000000000a2", user_id: USER, exam_type: "tyt" });
    const blocked = await trigger(second);
    expect(blocked.decision).toEqual({ ok: false, reason: "not_first_prep" });
    expect(blocked.fetch).not.toHaveBeenCalled();
    expect(blocked.tables.exam_prep_nodes![0]!.session_meta).not.toHaveProperty("firstLessonPrefetch");
    const studio = seed({ flagged: false });
    studio.exam_preps!.push({ id: "00000000-0000-4000-8000-0000000000a3", user_id: USER, exam_type: "deneme" });
    studio.exam_preps!.push({ id: "00000000-0000-4000-8000-0000000000a4", user_id: USER, exam_type: "hedef" });
    expect((await trigger(studio)).decision).toEqual({ ok: true, nodeId: NODE });
  });

  it("kredisi 5'in altındaki hesapta yazılmaz; sigorta ya da koruma modu açıkken de", async () => {
    const poor = await trigger(seed({ flagged: false, balance: CREDIT_COSTS.lesson - 1 }));
    expect(poor.decision).toEqual({ ok: false, reason: "insufficient_credits" });
    expect(poor.fetch).not.toHaveBeenCalled();
    h.breakerTripped = true;
    expect((await trigger(seed({ flagged: false }))).decision).toEqual({ ok: false, reason: "spend_cap" });
    h.breakerTripped = false;
    h.protection = true;
    expect((await trigger(seed({ flagged: false }))).decision).toEqual({ ok: false, reason: "protection_mode" });
  });

  it("hesapta daha önce önden yazım olduysa (hazırlık silinip yeniden kurulsa da) yazılmaz", async () => {
    const before = seed({ flagged: false });
    (before as Record<string, Record<string, unknown>[]>).ai_usage_events = [{ id: "u1", user_id: USER, action_code: "LESSON_PREFETCH" }];
    expect((await trigger(before)).decision).toEqual({ ok: false, reason: "prefetched_before" });
  });

  it("ilk ders adımı test olan yolda dersi arar; dersi olmayan yolda yazılmaz", async () => {
    const quizFirst = seed({ flagged: false, kind: "quiz" });
    expect((await trigger(quizFirst)).decision).toEqual({ ok: false, reason: "no_lesson" });
  });
});

describe("önden yazım (imzalı iç istek)", () => {
  it("imzasız ya da başka düğümün imzasıyla istek reddedilir", async () => {
    expect((await run(seed(), prefetchBody, { headers: { [FIRST_LESSON_PREFETCH_HEADER]: "bozuk" } })).status).toBe(401);
    expect((await run(seed(), prefetchBody, { headers: signed(NEXT) })).status).toBe(403);
    expect(h.engineInputs).toHaveLength(0);
  });

  it("işaretli ilk ders kredisiz yazılır, kayıt açılmaz, hazır diye bekler", async () => {
    const result = await run(seed(), prefetchBody, { headers: signed() });
    expect(result.status).toBe(202);
    expect(h.engineInputs).toHaveLength(1);
    expect(h.engineInputs[0]).toMatchObject({ charge: false });
    expect(result.tables.exam_prep_node_attempts).toHaveLength(0);
    expect(result.timeline.some((line) => line.startsWith("rpc credit_"))).toBe(false);
    const row = result.tables.exam_prep_prefetch![0]!;
    expect(row).toMatchObject({ node_id: NODE, user_id: USER, status: "ready" });
    expect((row.payload as { lesson: { screens: unknown[] } }).lesson.screens).toHaveLength(2);
  });

  it("işaretsiz ders, test ya da öğrencinin açtığı düğüm önden yazılmaz (bekçi)", async () => {
    await run(seed({ flagged: false }), prefetchBody, { headers: signed() });
    await run(seed({ kind: "quiz" }), prefetchBody, { headers: signed() });
    await run(seed({ kind: "flashcards" }), prefetchBody, { headers: signed() });
    await run(seed({ kind: "podcast" }), prefetchBody, { headers: signed() });
    const opened = await run(seed({ attempts: [{ id: "a0", node_id: NODE, user_id: USER, exam_prep_id: PREP, status: "active", payload: READY_PAYLOAD }] }), prefetchBody, { headers: signed() });
    expect(h.engineInputs).toHaveLength(0);
    expect(opened.tables.exam_prep_prefetch).toHaveLength(0);
  });

  it("yazım sürerken devralındıysa ders öğrencinin kaydına düşer ve kredisi burada kesinleşir", async () => {
    const key = `exam_node_start_${USER}_${NODE}_${REQ}_prefetched`;
    const tables = seed();
    // Öğrenci yazım sürerken açtı: kayıt yayımlanmış kısımla açıldı, kredi ayrıldı (bekliyor).
    h.duringEngine = () => {
      tables.exam_prep_node_attempts!.push({ id: "adopted", node_id: NODE, user_id: USER, exam_prep_id: PREP, status: "active", generation_id: "g1", client_request_id: REQ, created_at: NOW, payload: { type: "lesson", building: true, adoptedPrefetch: true } });
      tables.credit_reservations!.push({ id: "reservation-9", user_id: USER, idempotency_key: key, status: "pending" });
    };
    const result = await run(tables, prefetchBody, { headers: signed() });
    expect(h.engineInputs).toHaveLength(1);
    const attempt = result.tables.exam_prep_node_attempts![0]!;
    expect((attempt.payload as { lesson: { screens: unknown[] }; building?: boolean }).lesson.screens).toHaveLength(2);
    expect((attempt.payload as { building?: boolean }).building).toBeUndefined();
    expect(result.timeline).toContain('rpc credit_commit {"p_reservation_id":"reservation-9"}');
    expect(result.tables.exam_prep_prefetch).toHaveLength(0);
  });
});

describe("öğrencinin açılışı", () => {
  const studentBody = { prepId: PREP, nodeId: NODE, action: "start", clientRequestId: REQ, lessonFormat: 3, lessonStream: true, familiarity: "basics", mood: "neutral" };

  it("hazır ders hemen açılır ve 5 Kredi düşer (ayırma + kesinleşme); motor çağrılmaz", async () => {
    const result = await run(seed({ prefetch: [{ node_id: NODE, exam_prep_id: PREP, user_id: USER, topic_id: TOPIC, familiarity: "basics", status: "ready", payload: READY_PAYLOAD, created_at: NOW, updated_at: NOW }] }), studentBody);
    expect(result.status).toBe(200);
    expect(h.engineInputs).toHaveLength(0);
    const reserve = result.timeline.find((line) => line.startsWith("rpc credit_reserve_amount"))!;
    expect(reserve).toContain("STUDY_PLAN_GENERATE");
    expect(reserve).toContain(`exam_node_start_${USER}_${NODE}_${REQ}_prefetched`);
    expect(result.timeline.some((line) => line.startsWith("rpc credit_commit"))).toBe(true);
    expect(result.tables.exam_prep_prefetch).toHaveLength(0);
    expect(result.tables.exam_prep_node_attempts).toHaveLength(1);
    expect(result.tables.exam_prep_node_attempts![0]).toMatchObject({ node_id: NODE, user_id: USER, status: "active" });
    expect(result.json).toMatchObject({ ok: true, kind: "lesson" });
  });

  it("kredi yetmiyorsa 402; hazır ders yerinde kalır (kredi alınca açılır)", async () => {
    const result = await run(
      seed({ prefetch: [{ node_id: NODE, exam_prep_id: PREP, user_id: USER, topic_id: TOPIC, familiarity: "basics", status: "ready", payload: READY_PAYLOAD, created_at: NOW, updated_at: NOW }] }),
      studentBody,
      { rpc: (name) => (name === "credit_reserve_amount" ? { error: { message: "insufficient_credits:5:2" } } : rpc(name)) },
    );
    expect(result.status).toBe(402);
    expect(result.json).toMatchObject({ code: "INSUFFICIENT_CREDITS" });
    expect(result.tables.exam_prep_prefetch).toHaveLength(1);
    expect(result.tables.exam_prep_node_attempts).toHaveLength(0);
  });

  it("yazım sürüyorsa devralınır: yayımlanmış kısım hemen açılır, kredi ayrılır ama kesinleşmez", async () => {
    const building = { type: "lesson", lesson: { ...LESSON, screens: [LESSON.screens[0]] }, building: true, builtAt: NOW };
    const result = await run(seed({ prefetch: [{ node_id: NODE, exam_prep_id: PREP, user_id: USER, topic_id: TOPIC, familiarity: "basics", status: "creating", payload: building, created_at: NOW, updated_at: NOW }] }), studentBody);
    expect(result.status).toBe(200);
    expect(h.engineInputs).toHaveLength(0);
    expect(result.tables.exam_prep_node_attempts![0]!.payload).toMatchObject({ adoptedPrefetch: true, building: true });
    expect(result.timeline.some((line) => line.startsWith("rpc credit_reserve_amount"))).toBe(true);
    expect(result.timeline.some((line) => line.startsWith("rpc credit_commit"))).toBe(false);
    expect(result.tables.exam_prep_prefetch).toHaveLength(1);
  });

  it("işaretsiz düğümde önden yazım tablosuna hiç bakılmaz (öbür açılışlar aynı); bekleme ekranı gerçek aşamayı okur", async () => {
    const result = await run(seed({ flagged: false }), studentBody);
    expect(result.timeline.some((line) => line.includes("exam_prep_prefetch"))).toBe(false);
    expect(h.engineInputs).toHaveLength(1);
    expect(h.engineInputs[0]).not.toHaveProperty("charge");
    // Yazım başladı (1), ilk jeton geldi (2); notun 1 sayfasından.
    expect(await readNodeStage(USER, NODE)).toMatchObject({ stage: 2, pages: 1, documentFree: false });
  });

  it("önden yazım öğrencinin bekleme aşamasını yazmaz", async () => {
    await run(seed(), prefetchBody, { headers: signed() });
    expect(h.engineInputs).toHaveLength(1);
    expect(await readNodeStage(USER, NODE)).toBeNull();
  });
});

describe("bekçi: tek istisna", () => {
  const ROOT = path.resolve(__dirname, "../..");
  const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

  it("önden yazımı tetikleyen tek yer kurulum ucu; işaret yalnız ders düğümüne, yalnız ilk derse", () => {
    const source = read("src/lib/learning/first-lesson-prefetch.ts");
    expect(source).toContain('.eq("kind", "lesson")');
    expect(source).toContain('.order("sort_order")');
    expect(read("src/app/api/learning/exam-prep/create/route.ts")).toContain("requestFirstLessonPrefetch(");
    for (const file of ["src/app/api/learning/exam-prep/node/route.ts", "src/lib/learning/node/start.ts", "src/lib/learning/node/generation.ts"]) {
      expect(read(file)).not.toContain("requestFirstLessonPrefetch(");
    }
  });

  it("kredisiz yazım (`charge: false`) yalnız önden yazım kolunda ve K4 ilk konu istisnasında", () => {
    const generation = read("src/lib/learning/node/generation.ts");
    // K4 (17 Aralık 2026): ücretsiz planda ilk hazırlığın ilk konusu da kredisiz (bayrak free_daily_credits).
    expect(generation).toContain("...(prefetch ? { charge: false } : {})");
    expect(generation).toContain("...(freeFirstTopic ? { charge: false } : {})");
    expect(generation).toContain("firstTopicFree(service, { userId, prepId, kind, topicId: topic?.id })");
    expect(generation.match(/charge: false/g)).toHaveLength(2);
    const runner = read("src/lib/learning/node/first-lesson.ts");
    // Aşama 5 (17 Aralık 2026, bayrak prep_engine_prefetch): önden yazılan düğüm tek kapıdan; ders yine yeni motoru ister,
    // öbür türler yalnız bir sonraki adım işaretiyle (ilk dersin önden yazımı yine yalnız ders).
    expect(runner).toContain('if (!prefetchableNode(kind, node.session_meta, teachingV2)) return skipped("not_first_lesson")');
    expect(runner).toContain('if (kind === "lesson" && !teachingV2) return false;');
    expect(runner).toContain('if (kind === "lesson" && isFirstLessonPrefetchNode(sessionMeta)) return true;');
    expect(runner).toContain("return NEXT_STEP_KINDS.has(kind) && isNextStepPrefetchNode(sessionMeta);");
  });

  it("günlük bakım 14 gün açılmayan kaydı siler", () => {
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("cleanupFirstLessonPrefetch(service)");
    expect(read("src/lib/learning/first-lesson-prefetch.ts")).toContain("FIRST_LESSON_PREFETCH_TTL_DAYS = 14");
  });
});
