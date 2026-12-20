import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import records from "../fixtures/lesson-practice.json";
import { fakeSupabase, has } from "./helpers/query-recorder";
import type { NodeContext } from "@/lib/learning/node/context";
import { gradeCheckAction } from "@/lib/learning/node/actions/grade-check";
import { practiceForResume, tutorCheckpoint } from "@/lib/learning/local-practice/server";
import { tutorPracticeContext } from "@/lib/learning/local-practice/tutor";
import { practiceRoot } from "@/lib/learning/local-practice/store";

const p = { ...records[0], userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(), attemptId: randomUUID(),
  generationId: randomUUID(), topicId: randomUUID(), documentId: randomUUID() };
const screens = [{ type: "text", text: "Açıklayıcı örnek metin." }, {
  type: "example", example: { prompt: "Örnek nedir?", solution: "Bu bir örnektir." },
}].map((block) => ({ concept: p.concept, heading: p.concept, source: { page: p.page, file: p.file }, blocks: [block] }));
const lesson = { format: 3, title: p.concept, screens };
let root: string;

beforeEach(async () => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("E2E_FIXTURE", "");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", randomUUID());
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:3177");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "local-test-only");
  vi.stubEnv("SUPABASE_SECRET_KEY", "local-test-only");
  root = practiceRoot()!;
  await mkdir(root, { mode: 0o700 });
  await writeFile(join(root, "clock.json"), "1800000000000");
  await writeFile(join(root, "lessons.json"), JSON.stringify([p]));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

function context(overrides = {}, data = {}, stored: unknown = lesson) {
  const { service } = fakeSupabase((call) => {
    if (call.table === "exam_preps") {
      expect(has(call, "eq", "user_id", p.userId)).toBe(true);
      expect(has(call, "eq", "id", p.prepId)).toBe(true);
      return { data: { id: p.prepId } };
    }
    if (call.table === "exam_prep_nodes") {
      expect(has(call, "eq", "exam_prep_id", p.prepId)).toBe(true);
      expect(has(call, "eq", "id", p.nodeId)).toBe(true);
      expect(has(call, "eq", "status", "ready")).toBe(true);
      return { data: { id: p.nodeId } };
    }
    if (call.table === "exam_prep_topics") {
      expect(has(call, "eq", "exam_prep_id", p.prepId)).toBe(true);
      expect(has(call, "eq", "id", p.topicId)).toBe(true);
      return { data: { source_refs: [{ documentId: p.documentId, pages: [p.page] }] } };
    }
    if (call.table === "documents") {
      expect(has(call, "eq", "user_id", p.userId)).toBe(true);
      expect(has(call, "eq", "id", p.documentId)).toBe(true);
      return { data: { id: p.documentId } };
    }
    expect(call.table).toBe("exam_prep_node_attempts");
    for (const [k, v] of Object.entries({ id: p.attemptId, user_id: p.userId, exam_prep_id: p.prepId, node_id: p.nodeId,
      topic_id: p.topicId, generation_id: p.generationId, status: "active" })) {
      expect(has(call, "eq", k, v)).toBe(true);
    }
    return { data: { payload: { type: "lesson", lesson: stored } } };
  });
  return { kind: "lesson", userId: p.userId, prepId: p.prepId, nodeId: p.nodeId, service, teachingV2: true,
    topic: { id: p.topicId }, topicSourceRefs: [{ documentId: p.documentId, pages: [1] }],
    lessonFormat: 3, node: { status: "ready" }, parsed: { data: { lessonTurn: { action: "board", revision: 0 },
      attemptId: p.attemptId, generationId: p.generationId, clientRequestId: randomUUID(), ...data } }, ...overrides } as unknown as NodeContext;
}

it("sahiplik ve kaynağı doğruladıktan sonra yalnız geçerli adımı açar, anahtarı saklar", async () => {
  const result = await practiceForResume(context(), p.attemptId, p.generationId);
  expect(result).toMatchObject({ practice: { phase: "intro", board: true } });
  expect(JSON.stringify(result)).not.toContain(p.transfer.check.prompt);
  const response = await gradeCheckAction(context());
  expect(response.status).toBe(200);
  const { board } = await response.json();
  expect(board.model.speech.length).toBeGreaterThan(1);
  expect(board.clips).toEqual({});
});

it("başkasının hesabından, yanlış kaynakla ve kapanmış düğümde açık uygulama oluşturmaz", async () => {
  for (const attrs of [{ userId: randomUUID() }, { prepId: randomUUID() }, { nodeId: randomUUID() },
    { topic: { id: randomUUID() } }, { topicSourceRefs: [{ documentId: p.documentId, pages: [2] }] },
    { lessonFormat: 2 }, { teachingV2: false }, { node: { status: "done" } }]) {
    expect((await gradeCheckAction(context(attrs))).status).toBe(404);
  }
  expect((await gradeCheckAction(context({}, { generationId: randomUUID() }))).status).toBe(404);
  expect((await gradeCheckAction(context({}, { attemptId: randomUUID() }))).status).toBe(404);
  expect((await gradeCheckAction(context({}, {}, { ...lesson, screens: [...screens, screens[0]] }))).status).toBe(404);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await gradeCheckAction(context())).status).toBe(404);
});

it("istemci beklemeyi ve sonucu seçemez", async () => {
  const forged = { lessonTurn: { action: "submit", revision: 0 }, checkAnswer: { text: "doğru" },
    dueAt: 1, phase: "transfer", correct: true };
  expect((await gradeCheckAction(context({}, forged))).status).toBe(409);
  const turn = { lessonTurn: { action: "next", revision: 0 }, clientRequestId: randomUUID() };
  const response = await gradeCheckAction(context({}, turn));
  expect(await response.json()).toMatchObject({ practice: { revision: 1, phase: "example" } });
  expect((await gradeCheckAction(context())).status).toBe(409);
  expect((await gradeCheckAction(context({}, turn))).status).toBe(200);
});

it("yazılı ve sesli koç aynı yetkili kaydı okur, yeni uygulamaya ipucu taşımaz", async () => {
  const read = () => tutorPracticeContext(context(), p.attemptId, p.generationId);
  for (const revision of [0, 1, 2]) {
    const result = await gradeCheckAction(context({}, {
      lessonTurn: { action: revision === 2 ? "submit" : "next", revision },
      ...(revision === 2 ? { checkAnswer: { text: "Kırmızı ışık yansır." } } : {}),
    }));
    expect(result.status).toBe(200);
  }
  const service = context().service;
  const checkpoint = () => tutorCheckpoint(service, p.userId, p.prepId);
  expect(await checkpoint()).toContain("kısa tekrar");
  expect(await checkpoint()).toContain(p.concept);
  expect(await tutorCheckpoint(service, randomUUID(), p.prepId)).toBe("");
  expect(await tutorCheckpoint(service, p.userId, randomUUID())).toBe("");
  const written = await read();
  const speech = await read();
  expect(speech).toEqual(written);
  expect(written).toMatchObject({ revision: 3, conceptId: p.conceptId, documentId: p.documentId,
    signals: { openMistakes: [{ question: p.apply.check.prompt }] } });
  expect(JSON.stringify(speech)).not.toContain(p.retry.check.prompt);
  await gradeCheckAction(context({}, { lessonTurn: { action: "next", revision: 3 } }));
  expect(await checkpoint()).toContain("Bağımsız uygulama");
  expect(await checkpoint()).not.toContain(p.retry.check.prompt);
  await writeFile(join(root, "lessons.json"), JSON.stringify([p, p]));
  expect(await checkpoint()).toBe("");
  expect(await read()).toMatchObject({ revision: 4, phase: "retry", unaided: true, signals: { openMistakes: [] } });
  expect(await tutorPracticeContext(context({ userId: randomUUID() }), p.attemptId, p.generationId)).toBeNull();
});

it("kısmi cevabı geri bildirir, anahtarı vermez ve aynı denemeyi tamamlatır", async () => {
  for (const revision of [0, 1]) {
    expect((await gradeCheckAction(context({}, { lessonTurn: { action: "next", revision } }))).status).toBe(200);
  }
  const submit = (text: string) => gradeCheckAction(context({}, {
    lessonTurn: { action: "submit", revision: 2 }, checkAnswer: { text },
  }));
  const irrelevant = await submit("alakasız");
  expect(irrelevant.status).toBe(422);
  expect(await irrelevant.json()).toEqual({ ok: false, error: "unclear" });
  const skip = await submit("Uygulamayı geç");
  expect(skip.status).toBe(422);
  expect((await skip.json()).feedback).toContain("puanlamadım");
  const result = await submit("Kırmızı ışık soğurulur");
  expect(result.status).toBe(422);
  const body = await result.json();
  expect(body.feedback).toContain("kısım doğru");
  expect(JSON.stringify(body)).not.toMatch(/yansır|pointMatches|expectedPoints|correct/);
  expect(await tutorPracticeContext(context(), p.attemptId, p.generationId))
    .toMatchObject({ phase: "apply", revision: 2 });
  expect((await submit("Kırmızı ışık soğurulur ve az ışık yansır")).status).toBe(200);
});

it("eksik birimi ilk denemede sorar, ertesi gün sayıyı doğrulamaz", async () => {
  const numerical = { ...p,
    apply: { check: { type: "numerical", prompt: "30 metreyi 5 saniyede geçen bisikletlinin sürati nedir?",
      answer: "6 m/s", explanation: "Otuz metreyi beş saniyeye böleriz." } },
    transfer: { check: { type: "numerical", prompt: "Saniyede 5 metre ilerleyen araç 40 metreyi ne kadar sürede tamamlar?",
      answer: "8 s", explanation: "Kırk metreyi sürate böleriz." } },
  };
  await writeFile(join(root, "lessons.json"), JSON.stringify([numerical]));
  for (const revision of [0, 1]) {
    expect((await gradeCheckAction(context({}, { lessonTurn: { action: "next", revision } }))).status).toBe(200);
  }
  const submit = (revision: number, text: string) => gradeCheckAction(context({}, {
    lessonTurn: { action: "submit", revision }, checkAnswer: { text },
  }));
  const incomplete = await submit(2, "6");
  expect(incomplete.status).toBe(422);
  expect(await incomplete.json()).toEqual({ ok: false, error: "unclear", feedback: "Sayı doğru. Sonuca birimini de ekler misin?" });
  expect(await tutorPracticeContext(context(), p.attemptId, p.generationId)).toMatchObject({ phase: "apply", revision: 2 });
  expect((await submit(2, "6 m/s")).status).toBe(200);
  await writeFile(join(root, "clock.json"), String(1800000000000 + 86_400_000));
  const delayed = await submit(3, "8");
  expect(delayed.status).toBe(422);
  expect(await delayed.json()).toEqual({ ok: false, error: "unclear" });
  expect((await submit(3, "8 s")).status).toBe(200);
});
