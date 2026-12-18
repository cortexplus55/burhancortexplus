import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";

/*
  K5 Ekspres mod ucu (`POST /api/learning/exam-prep/express`): sahiplik, bayrak (öğrencinin hesabında), pencere (sınava en
  çok 2 gün), göçsüz tercih ve sıra. Karar gerçek `loadDecisionFacts` + `decideNext`'ten (sahte veritabanı); uç kararı
  kaydetmez ve kredi kesmez.
*/

const USER = "user-1";
const PREP = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  service: null as unknown,
  flagOn: true,
  premium: true,
  rpcCalls: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: async () => ({ ok: true, ctx: { userId: USER, service: h.service } }),
}));
vi.mock("@/lib/admin/feature-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/feature-flags")>()),
  isFeatureEnabled: async (_service: unknown, key: string, userId?: string) => key === "express_mode" && userId === USER && h.flagOn,
}));
vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: async () => h.premium }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Row = Record<string, unknown>;

function setup(examDate: string | null, prefs: Row = { style: "examples" }) {
  const tables: Record<string, Row[]> = {
    exam_preps: [{ id: PREP, user_id: USER, exam_date: examDate, learning_preferences: prefs }],
    exam_prep_topics: [
      { id: "t1", exam_prep_id: PREP, label: "Hücre", sort_order: 1, document_topic_node_id: null },
      { id: "t2", exam_prep_id: PREP, label: "Bölünme", sort_order: 2, document_topic_node_id: null },
    ],
    exam_prep_nodes: [
      { id: "n1", exam_prep_id: PREP, kind: "lesson", title: "Hücre", status: "done", sort_order: 1, day_index: 1, session_meta: { topicId: "t1", topicTitle: "Hücre", sourcePages: [2, 3] } },
      { id: "n2", exam_prep_id: PREP, kind: "quiz", title: "Konu testi", status: "ready", sort_order: 2, day_index: 2, session_meta: { topicId: "t1", topicTitle: "Hücre" } },
      { id: "n3", exam_prep_id: PREP, kind: "lesson", title: "Bölünme", status: "locked", sort_order: 3, day_index: 3, session_meta: { topicId: "t2", topicTitle: "Bölünme" } },
      { id: "n4", exam_prep_id: PREP, kind: "written_exam", title: "Yazılı deneme", status: "locked", sort_order: 4, day_index: 4, session_meta: {} },
    ],
    prep_topic_state: [],
    exam_prep_review_items: [],
  };
  const fake = makeFakeDb(tables);
  const rpc = fake.client.rpc;
  let seq = 0;
  fake.client.rpc = async (name: string, args: Record<string, unknown>) => {
    h.rpcCalls.push(name);
    if (name !== "exam_path_insert_after") return rpc(name, args);
    const nodes = fake.db.tables.exam_prep_nodes!;
    const after = Number(args.p_after_sort);
    for (const row of nodes) if (row.exam_prep_id === args.p_prep_id && Number(row.sort_order) > after) row.sort_order = Number(row.sort_order) + 1;
    const id = `x${++seq}`;
    nodes.push({
      id,
      exam_prep_id: args.p_prep_id,
      kind: args.p_kind,
      title: args.p_title,
      day_index: args.p_day_index,
      sort_order: after + 1,
      status: "locked",
      session_meta: args.p_session_meta,
    });
    return { data: id, error: null };
  };
  h.service = fake.client;
  return fake;
}

async function post(body: unknown = { prepId: PREP }) {
  const { POST } = await import("@/app/api/learning/exam-prep/express/route");
  const response = await POST(new Request("http://localhost/api/learning/exam-prep/express", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const node = (fake: ReturnType<typeof setup>, id: string) => fake.db.tables.exam_prep_nodes!.find((row) => row.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T09:00:00.000Z"));
  h.flagOn = true;
  h.premium = true;
  h.rpcCalls = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ekspres uç: kapılar", () => {
  it("geçersiz gövde 400, başkasının hazırlığı 404", async () => {
    setup("2026-12-20");
    expect((await post({ prepId: "yok" })).status).toBe(400);
    expect((await post({ prepId: "22222222-2222-4222-8222-222222222222" })).status).toBe(404);
  });

  it("bayrak öğrencinin hesabında kapalıysa 404; hiçbir şey yazılmaz", async () => {
    const fake = setup("2026-12-20");
    h.flagOn = false;
    expect((await post()).status).toBe(404);
    expect(fake.db.tables.exam_preps![0]!.learning_preferences).toEqual({ style: "examples" });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(4);
  });

  it.each([["2026-12-21"], ["2026-12-17"], [null]])("pencere dışı (sınav %s) 409", async (examDate) => {
    const fake = setup(examDate);
    const reply = await post();
    expect(reply.status).toBe(409);
    expect(reply.body.code).toBe("express_window_closed");
    expect(String(reply.body.error)).toContain("2 gün");
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(4);
  });
});

describe("ekspres uç: sıra", () => {
  it("kısa ders → aynı ders yeniden → soru seti → sıradaki ünite → Sınav Sabahı Kağıdı", async () => {
    const fake = setup("2026-12-20", { style: "examples", examTime: "10:00" });

    // 1) Tercih yazılır (öbür tercihler kalır); en zayıf ünite (puan yok: yol sırası) Hücre: kısa ders etkin adımın önüne.
    const first = await post();
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, step: "lesson", created: true });
    const prefs = fake.db.tables.exam_preps![0]!.learning_preferences as Record<string, unknown>;
    expect(prefs).toMatchObject({ style: "examples", examTime: "10:00", expressMode: { on: true, at: "2026-12-18T09:00:00.000Z" } });
    const lessonId = String(first.body.nodeId);
    expect(first.body.href).toBe(`/deneme-sinavlari/${PREP}/dugum/${lessonId}`);
    const lesson = node(fake, lessonId);
    expect(lesson).toMatchObject({ kind: "lesson", title: "Ekspres ders · Hücre", status: "ready", sort_order: 2, day_index: 2 });
    expect(lesson.session_meta).toMatchObject({
      express: true,
      expressUnitId: "t1",
      activityMinutes: 5,
      topicId: "t1",
      topicTitle: "Hücre",
      sourcePages: [2, 3],
      studentPicked: true,
    });
    // Önceki etkin adım bir sıra geri itildi.
    expect(node(fake, "n2").sort_order).toBe(3);

    // 2) Ders bitmeden: aynı ders, yeni düğüm yok; tercih ikinci kez yazılmaz.
    vi.setSystemTime(new Date("2026-12-18T10:00:00.000Z"));
    const again = await post();
    expect(again.body).toMatchObject({ step: "lesson", nodeId: lessonId, created: false });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(5);
    expect((fake.db.tables.exam_preps![0]!.learning_preferences as { expressMode: { at: string } }).expressMode.at).toBe("2026-12-18T09:00:00.000Z");

    // 3) Ders bitti: aynı ünitenin soru seti (konu testi).
    lesson.status = "done";
    const quiz = await post();
    expect(quiz.body).toMatchObject({ step: "quiz", created: true });
    expect(node(fake, String(quiz.body.nodeId))).toMatchObject({ kind: "quiz", title: "Ekspres test · Hücre", status: "ready" });
    expect(node(fake, String(quiz.body.nodeId)).session_meta).not.toHaveProperty("activityMinutes");

    // 4) Soru seti bitti: sıradaki ünite (Bölünme) kısa ders.
    node(fake, String(quiz.body.nodeId)).status = "done";
    const next = await post();
    expect(next.body).toMatchObject({ step: "lesson", created: true });
    expect(node(fake, String(next.body.nodeId))).toMatchObject({ title: "Ekspres ders · Bölünme" });

    // 5) Bölünme'nin ders ve testi geçildi: hazır olmayan ünite kalmadı, Sınav Sabahı Kağıdı.
    node(fake, String(next.body.nodeId)).status = "skipped";
    const lastQuiz = await post();
    node(fake, String(lastQuiz.body.nodeId)).status = "done";
    const cram = await post();
    expect(cram.body).toMatchObject({ ok: true, step: "cram", href: `/deneme-sinavlari/${PREP}/sinav-sabahi`, created: false });

    // Uç karar kaydetmez, kredi kesmez; ücretli planda da yazılı deneme önerilmez.
    expect(fake.db.log.some((entry) => entry.table === "prep_decisions")).toBe(false);
    expect(h.rpcCalls.every((name) => name === "exam_path_insert_after")).toBe(true);
  });

  it("sınav günü de açık; yol bittiyse yeni düğüm sona eklenir", async () => {
    const fake = setup("2026-12-18");
    for (const row of fake.db.tables.exam_prep_nodes!) row.status = "done";
    const reply = await post();
    expect(reply.body).toMatchObject({ step: "lesson", created: true });
    expect(node(fake, String(reply.body.nodeId))).toMatchObject({ sort_order: 5, day_index: 4, status: "ready" });
  });
});
