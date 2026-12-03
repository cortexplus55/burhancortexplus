import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRecordingDb } from "./helpers/recording-db";

/*
  Merkezi Kredi, kilitli kural D (3 Aralık 2026, Burhan): üretilmiş içeriği tekrar açmak 0 Kredi; bitirdikten sonra
  sıfırdan yeni set istemek türün tarifesiyle ücretlidir ("Yeni Sorularla Üret · 4 Kredi"). Yeniden üretimde konunun
  bütün eski setleri `previousQuestions` olarak motora gider ve yazar/doğrulayıcı istemine Burhan'ın birebir kuralı
  (ANTI_CLONE_RULE) girer. Eski set silinmez, yeni set yeni deneme kaydıdır; eski set "Önceki setler"den 0 Kredi açılır.

  Yol rotası gerçek kodla koşar; öğretmen motorları ve kaynak yükleyicileri sahte (node-route-contract ile aynı düzen).
  Örnekler farklı derslerden; kod ders bağımsız.
*/

const h = vi.hoisted(() => ({
  afterTasks: [] as (() => unknown)[],
  service: null as unknown,
  engineInputs: [] as Record<string, unknown>[],
  engine: null as ((input: Record<string, unknown>) => unknown) | null,
}));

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
vi.mock("@/lib/billing/free-topic-gate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/free-topic-gate")>()),
  freeTopicGate: async () => null,
}));
vi.mock("@/lib/billing/first-lesson-cycle", () => ({ firstLessonCycleFree: async () => false }));
vi.mock("@/lib/billing/free-lesson-gate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/free-lesson-gate")>()),
  freeLessonGate: async () => "open",
  freeLessonRefused: async () => false,
}));
vi.mock("@/lib/admin/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/feature-flags")>()),
  isFeatureEnabled: async () => true,
}));
vi.mock("@/lib/ai/generate", () => ({
  generateJson: async () => ({ ok: false, status: 502, error: "invalid_ai_response" }),
  isPremiumUser: async () => false,
}));
vi.mock("@/lib/learning/teacher-quiz-run", () => ({
  runTeacherQuiz: async (_service: unknown, input: Record<string, unknown>) => {
    h.engineInputs.push(input);
    return h.engine ? h.engine(input) : { ok: false, status: 502, error: "generation_failed", reasons: [] };
  },
}));
vi.mock("@/lib/learning/teacher-lesson-run", () => ({
  runTeacherLesson: async () => ({ ok: false, status: 502, error: "generation_failed", reasons: [] }),
}));
vi.mock("@/lib/learning/teacher-podcast-run", () => ({
  runTeacherPodcast: async () => ({ ok: false, status: 502, error: "generation_failed", reasons: [] }),
}));
vi.mock("@/lib/learning/teacher-engine-run", () => ({
  runWithTeacherModel: async () => ({ ok: false, status: 502, error: "generation_failed", reasons: [] }),
}));
vi.mock("@/lib/documents/clean-pages", () => ({
  documentRunningHeaders: async () => [],
  ensureCleanPages: async () => [{ page: 1, text: "Asitler suda H+ iyonu verir. Bazlar OH- iyonu verir.", cleaned: false }],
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
  const block = { block: "[s.1] Asitler suda H+ iyonu verir.", matches: [], documentName: "Kimya.pdf", formulas: [] };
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
    context: { block: "[s.1] Asitler suda H+ iyonu verir.", matches: [], documentName: "Kimya.pdf", formulas: [] },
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
import { ANTI_CLONE_RULE } from "@/lib/learning/anti-clone";
import { CREDIT_COSTS, actionCreditCost } from "@/lib/credits/config";

const USER = "00000000-0000-4000-8000-00000000aaaa";
const PREP = "00000000-0000-4000-8000-0000000000a1";
const NODE = "00000000-0000-4000-8000-0000000000b1";
const OTHER_NODE = "00000000-0000-4000-8000-0000000000b3";
const TOPIC = "00000000-0000-4000-8000-0000000000c1";
const SET1 = "00000000-0000-4000-8000-0000000000d1";
const SET2 = "00000000-0000-4000-8000-0000000000d2";
const TF_ATTEMPT = "00000000-0000-4000-8000-0000000000d3";
const NEW_REQ = "00000000-0000-4000-8000-0000000000f2";

const OLD_Q1 = {
  text: "Bir çözeltide H+ derişimi artınca pH nasıl değişir?",
  options: ["Azalır", "Artar", "Değişmez", "Önce artar sonra azalır", "Sıfırlanır"],
  correct: ["Azalır"],
  multi: false,
  explanation: "H+ arttıkça pH düşer.",
};
const OLD_Q2 = {
  text: "Turnusol kâğıdını kırmızıya çeviren madde hangi sınıftandır?",
  options: ["Asit", "Baz", "Tuz", "Nötr", "Metal"],
  correct: ["Asit"],
  multi: false,
  explanation: "Asitler mavi turnusolü kırmızıya çevirir.",
};
const NEW_Q = {
  text: "Nötrleşme tepkimesinde asit ile bazın ürünleri nelerdir?",
  options: ["Tuz ve su", "Yalnız su", "Yalnız tuz", "Hidrojen gazı", "Oksijen"],
  correct: ["Tuz ve su"],
  multi: false,
  explanation: "Asit + baz → tuz + su.",
};

function seed() {
  const meta = { topicId: "dtn1", topicTitle: "Asitler ve Bazlar", sourcePages: [1] };
  const attempt = (id: string, nodeId: string, payload: Record<string, unknown>, created: string) => ({
    id,
    node_id: nodeId,
    user_id: USER,
    exam_prep_id: PREP,
    topic_id: TOPIC,
    status: "completed",
    payload,
    answers: {},
    answer_meta: null,
    score: 1,
    total: 2,
    generation_id: `gen-${id}`,
    client_request_id: `req-${id}`,
    complete_request_id: null,
    content_version: 1,
    updated_at: created,
    created_at: created,
    difficulty: "orta",
    voice_mode: false,
    started_at: created,
    expires_at: null,
  });
  return {
    exam_preps: [
      {
        id: PREP,
        user_id: USER,
        title: "TYT Kimya",
        exam_type: "yks",
        active_topic_id: null,
        target_score: 80,
        learning_preferences: { style: "examples" },
        hard_topics_self: [],
        document_id: "doc1",
        source_document_ids: ["doc1"],
      },
    ],
    exam_prep_topics: [
      { id: TOPIC, exam_prep_id: PREP, label: "Asitler ve Bazlar", measured_level: null, document_topic_node_id: "dtn1", source_refs: [{ documentId: "doc1", pages: [1] }], sort_order: 1 },
    ],
    document_topic_nodes: [{ id: "dtn1", document_id: "doc1" }],
    documents: [{ id: "doc1", user_id: USER, source_boundary_mode: "documents_only" }],
    exam_prep_nodes: [
      { id: NODE, exam_prep_id: PREP, kind: "quiz", title: "Konu testi", status: "done", sort_order: 1, day_index: 1, session_meta: meta },
      { id: OTHER_NODE, exam_prep_id: PREP, kind: "true_false", title: "Doğru / Yanlış", status: "done", sort_order: 2, day_index: 1, session_meta: meta },
    ],
    exam_prep_node_attempts: [
      attempt(SET1, NODE, { type: "quiz", questions: [OLD_Q1] }, "2026-12-01T09:00:00.000Z"),
      attempt(SET2, NODE, { type: "quiz", questions: [OLD_Q2] }, "2026-12-02T09:00:00.000Z"),
      attempt(TF_ATTEMPT, OTHER_NODE, { type: "true_false", items: [{ text: "Bazlar suda OH- iyonu verir.", correct: true }] }, "2026-12-02T10:00:00.000Z"),
    ],
    credit_wallets: [{ user_id: USER, balance: 500 }],
    subscriptions: [],
  } as Record<string, Record<string, unknown>[]>;
}

const rpcCalls: string[] = [];
function rpc(name: string): { data?: unknown; error?: unknown } | undefined {
  rpcCalls.push(name);
  if (name === "credit_reserve_amount" || name === "credit_reserve_metered" || name === "credit_reserve") return { data: "reservation-1" };
  if (name === "credit_claim_operation") return { data: { state: "claimed", amount: 4 } };
  return undefined;
}

async function run(tables: Record<string, Record<string, unknown>[]>, body: Record<string, unknown>) {
  const db = makeRecordingDb(tables, { timeline: [], rpc });
  h.service = db.client;
  const response = await POST(
    new Request("https://cortexplus.test/api/learning/exam-prep/node", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await response.json().catch(() => null);
  for (let round = 0; round < 20 && h.afterTasks.length; round += 1) {
    try {
      await h.afterTasks.shift()!();
    } catch {
      // arka plan işi bu testin konusu değil
    }
  }
  return { status: response.status, json: json as Record<string, unknown> | null, tables: db.tables };
}

beforeEach(() => {
  h.afterTasks.length = 0;
  h.engineInputs.length = 0;
  h.engine = null;
  rpcCalls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true }, { status: 202 })));
  for (const level of ["info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Yeni Sorularla Üret (yol adımı)", () => {
  it("bitmiş testte yeni set: standart tarife (test 4 Kredi), konunun bütün eski setleri previousQuestions olarak motora gider", async () => {
    h.engine = async () => ({ ok: true, questions: [NEW_Q], stages: [], softKept: 0 });
    const tables = seed();
    const before = tables.exam_prep_node_attempts!.map((row) => ({ id: row.id, payload: JSON.stringify(row.payload) }));
    const out = await run(tables, { prepId: PREP, nodeId: NODE, action: "start", regenerate: true, clientRequestId: NEW_REQ, lessonFormat: 3 });
    expect(out.status).toBe(200);
    expect(h.engineInputs).toHaveLength(1);
    const input = h.engineInputs[0]!;
    // Ücret: motor kendi tarifesini ayırır (kesim A1'in eşlemesinde), önceden yazım gibi ücretsiz değil.
    expect(input.actionCode).toBe("QUIZ_GENERATE");
    expect(input.charge).not.toBe(false);
    expect(actionCreditCost("QUIZ_GENERATE")).toBe(CREDIT_COSTS.quiz);
    expect(CREDIT_COSTS.quiz).toBe(4);
    // Bu adımın iki eski seti ve aynı konunun öbür etkinliği.
    const previous = input.previousQuestions as string[];
    expect(previous).toEqual(expect.arrayContaining([OLD_Q1.text, OLD_Q2.text, "Bazlar suda OH- iyonu verir."]));
    // Bu adımın setleri önce gelir.
    expect(previous.indexOf(OLD_Q2.text)).toBeLessThan(previous.indexOf("Bazlar suda OH- iyonu verir."));
    // Eski setler silinmez ve değişmez; yeni set yeni deneme kaydıdır.
    const after = out.tables.exam_prep_node_attempts!;
    for (const old of before) {
      const row = after.find((item) => item.id === old.id);
      expect(row, String(old.id)).toBeTruthy();
      expect(JSON.stringify(row!.payload)).toBe(old.payload);
    }
    expect(after).toHaveLength(before.length + 1);
    const fresh = after.find((row) => !before.some((old) => old.id === row.id))!;
    expect((fresh.payload as { questions: { text: string }[] }).questions[0]!.text).toBe(NEW_Q.text);
    expect(fresh.client_request_id).toBe(NEW_REQ);
  });

  it("aynı içeriği tekrar açmak kredi çağrısı ve model çağrısı yapmaz", async () => {
    const out = await run(seed(), { prepId: PREP, nodeId: NODE, action: "start", review: true });
    expect(out.status).toBe(200);
    expect(h.engineInputs).toHaveLength(0);
    expect(rpcCalls.filter((name) => name.startsWith("credit_"))).toEqual([]);
    expect((out.json?.payload as { reviewed?: unknown } | undefined)?.reviewed).toBe(true);
  });

  it("bitmiş adımın düz açılışı da (bayraksız) kayıttan, 0 Kredi", async () => {
    const out = await run(seed(), { prepId: PREP, nodeId: NODE, action: "start", clientRequestId: NEW_REQ, lessonFormat: 3 });
    expect(out.status).toBe(200);
    expect(h.engineInputs).toHaveLength(0);
    expect(rpcCalls.filter((name) => name.startsWith("credit_"))).toEqual([]);
  });

  it("'Önceki setler': belirli eski set kayıttan ve 0 Kredi açılır; başka adımın kaydı açılmaz", async () => {
    const out = await run(seed(), { prepId: PREP, nodeId: NODE, action: "start", review: true, fromAttemptId: SET1 });
    expect(out.status).toBe(200);
    expect(h.engineInputs).toHaveLength(0);
    expect(rpcCalls.filter((name) => name.startsWith("credit_"))).toEqual([]);
    const questions = (out.json?.payload as { questions?: { text: string }[] } | undefined)?.questions ?? [];
    expect(questions.map((question) => question.text)).toEqual([OLD_Q1.text]);
    // Başka adımın kaydı bu adımın "önceki seti" değildir.
    const foreign = await run(seed(), { prepId: PREP, nodeId: NODE, action: "start", review: true, fromAttemptId: TF_ATTEMPT });
    expect(foreign.status).toBe(404);
  });

  it("yeni set isteğinde kural metni motorun istemine gider (birebir)", async () => {
    const { quizUserPrompt, quizVerifyUserPrompt } = await import("@/lib/learning/teacher-quiz");
    const input = {
      topicLabel: "Asitler ve Bazlar",
      prepTitle: "TYT Kimya",
      pages: [{ page: 1, text: "Asitler suda H+ iyonu verir." }],
      count: 5,
      previousQuestions: [OLD_Q1.text, OLD_Q2.text],
    };
    for (const prompt of [quizUserPrompt(input), quizVerifyUserPrompt([NEW_Q], input)]) {
      expect(prompt).toContain(ANTI_CLONE_RULE);
      expect(prompt).toContain(OLD_Q1.text);
      expect(prompt).toContain(OLD_Q2.text);
    }
    // Yeniden üretim değilse istem değişmez.
    const { previousQuestions: _unused, ...plain } = input;
    void _unused;
    expect(quizUserPrompt(plain)).not.toContain(ANTI_CLONE_RULE);
  });
});
