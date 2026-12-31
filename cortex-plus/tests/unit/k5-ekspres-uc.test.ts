import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import { buildPathSections, EXPRESS_SECTION_TITLE } from "@/lib/learning/path-sections";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";

/*
  K5 Ekspres mod ucu (`POST /api/learning/exam-prep/express`): sahiplik, bayrak (öğrencinin hesabında), pencere (sınava en
  çok 24 saat), göçsüz tercih ve sıra. Karar gerçek `loadDecisionFacts` + `decideNext`'ten (sahte veritabanı); uç kararı
  kaydetmez ve kredi kesmez.
*/

const USER = "user-1";
const PREP = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  service: null as unknown,
  flagOn: true,
  premium: true,
  rpcCalls: [] as string[],
  /** Eşzamanlı ikinci isteği taklit eder: bu isteğin eklemesinden hemen önce/sonra başka bir istek ikiz ekler. */
  twin: null as null | "earlier" | "later",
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
      { id: "n1", exam_prep_id: PREP, kind: "lesson", title: "Hücre", status: "done", sort_order: 1, day_index: 1, created_at: "2026-12-01T00:00:00.000Z", session_meta: { topicId: "t1", topicTitle: "Hücre", sourcePages: [2, 3] } },
      { id: "n2", exam_prep_id: PREP, kind: "quiz", title: "Konu testi", status: "ready", sort_order: 2, day_index: 2, created_at: "2026-12-01T00:00:00.000Z", session_meta: { topicId: "t1", topicTitle: "Hücre" } },
      { id: "n3", exam_prep_id: PREP, kind: "lesson", title: "Bölünme", status: "locked", sort_order: 3, day_index: 3, created_at: "2026-12-01T00:00:00.000Z", session_meta: { topicId: "t2", topicTitle: "Bölünme" } },
      { id: "n4", exam_prep_id: PREP, kind: "written_exam", title: "Yazılı deneme", status: "locked", sort_order: 4, day_index: 4, created_at: "2026-12-01T00:00:00.000Z", session_meta: {} },
    ],
    prep_topic_state: [],
    exam_prep_review_items: [],
  };
  const fake = makeFakeDb(tables);
  const rpc = fake.client.rpc;
  let seq = 0;
  const insert = (args: Record<string, unknown>, id: string, createdAt: string) => {
    const nodes = fake.db.tables.exam_prep_nodes!;
    const after = Number(args.p_after_sort);
    for (const row of nodes) if (row.exam_prep_id === args.p_prep_id && Number(row.sort_order) > after) row.sort_order = Number(row.sort_order) + 1;
    nodes.push({
      id,
      exam_prep_id: args.p_prep_id,
      kind: args.p_kind,
      title: args.p_title,
      day_index: args.p_day_index,
      sort_order: after + 1,
      status: "locked",
      created_at: createdAt,
      session_meta: args.p_session_meta,
    });
  };
  fake.client.rpc = async (name: string, args: Record<string, unknown>) => {
    h.rpcCalls.push(name);
    if (name !== "exam_path_insert_after") return rpc(name, args);
    seq += 1;
    const id = `x${seq}`;
    const at = new Date(Date.UTC(2026, 11, 18, 9, 0, seq * 2)).toISOString();
    const twinAt = new Date(Date.UTC(2026, 11, 18, 9, 0, seq * 2 + (h.twin === "earlier" ? -1 : 1))).toISOString();
    if (h.twin === "earlier") insert(args, `${id}-twin`, twinAt);
    insert(args, id, at);
    if (h.twin === "later") insert(args, `${id}-twin`, twinAt);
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

/** Yolun bölümleri (hazırlık sayfasıyla aynı işlev): başlık sırası. */
function sectionTitles(fake: ReturnType<typeof setup>): string[] {
  const nodes = fake.db.tables.exam_prep_nodes!.map((row) => ({
    id: String(row.id),
    kind: row.kind as PlanNodeKind,
    sortOrder: Number(row.sort_order),
    status: String(row.status),
    sessionMeta: row.session_meta as Record<string, unknown>,
  }));
  return buildPathSections(nodes, null).map((section) => section.title);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T09:00:00.000Z"));
  h.flagOn = true;
  h.premium = true;
  h.rpcCalls = [];
  h.twin = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ekspres uç: kapılar", () => {
  it("geçersiz gövde 400, başkasının hazırlığı 404", async () => {
    setup("2026-12-19");
    expect((await post({ prepId: "yok" })).status).toBe(400);
    expect((await post({ prepId: "22222222-2222-4222-8222-222222222222" })).status).toBe(404);
  });

  it("bayrak öğrencinin hesabında kapalıysa 404; hiçbir şey yazılmaz", async () => {
    const fake = setup("2026-12-19");
    h.flagOn = false;
    expect((await post()).status).toBe(404);
    expect(fake.db.tables.exam_preps![0]!.learning_preferences).toEqual({ style: "examples" });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(4);
  });

  it.each([["2026-12-20"], ["2026-12-21"], ["2026-12-17"], [null]])("pencere dışı (sınav %s) 409", async (examDate) => {
    const fake = setup(examDate);
    const reply = await post();
    expect(reply.status).toBe(409);
    expect(reply.body.code).toBe("express_window_closed");
    expect(String(reply.body.error)).toContain("24 saat");
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(4);
  });

  it("K034 · saat kayıtlıysa 25 saat kala yazmaz, 23 saat kala açar, sınav başladıktan sonra yeni adım eklemez", async () => {
    const fake = setup("2026-12-19", { examTime: "13:00" });
    expect((await post()).status).toBe(409);
    expect(fake.db.tables.exam_preps![0]!.learning_preferences).toEqual({ examTime: "13:00" });
    expect(h.rpcCalls).toHaveLength(0);
    vi.setSystemTime(new Date("2026-12-18T11:00:00Z"));
    expect((await post()).status).toBe(200);
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(5);
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    expect((await post()).status).toBe(409);
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(5);
  });

  it("adım çözülemezse (okuma düştü) 503 ve tercih yazılmaz (kart 'açık' demesin)", async () => {
    const fake = setup("2026-12-19");
    const from = fake.client.from.bind(fake.client);
    fake.client.from = ((table: string) =>
      table === "exam_prep_topics"
        ? { select: () => ({ eq: async () => ({ data: null, error: { message: "down" } }) }) }
        : from(table)) as typeof fake.client.from;
    const reply = await post();
    expect(reply.status).toBe(503);
    expect(fake.db.tables.exam_preps![0]!.learning_preferences).toEqual({ style: "examples" });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(4);
  });
});

describe("ekspres uç: sıra", () => {
  it("kısa ders → aynı ders yeniden → planın konu testi → sıradaki ünite → Sınav Sabahı Kağıdı; bölümler bölünmez", async () => {
    const fake = setup("2026-12-19", { style: "examples", examTime: "10:00" });
    expect(sectionTitles(fake)).toEqual(["Hücre", "Bölünme", "🏁 Sınav Finali ve Eksik Kapatma"]);

    // 1) En zayıf ünite (puan yok: yol sırası) Hücre: kısa ders, etkin adımın (n2) bölümünün başına (n1'den önce).
    const first = await post();
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, step: "lesson", created: true });
    // Tercih adım hazır olunca yazılır (öbür tercihler kalır).
    const prefs = fake.db.tables.exam_preps![0]!.learning_preferences as Record<string, unknown>;
    expect(prefs).toMatchObject({ style: "examples", examTime: "10:00", expressMode: { on: true, at: "2026-12-18T09:00:00.000Z" } });
    const lessonId = String(first.body.nodeId);
    expect(first.body.href).toBe(`/deneme-sinavlari/${PREP}/dugum/${lessonId}`);
    const lesson = node(fake, lessonId);
    expect(lesson).toMatchObject({ kind: "lesson", title: "Ekspres ders · Hücre", status: "ready", sort_order: 1, day_index: 2 });
    expect(lesson.session_meta).toMatchObject({
      express: true,
      expressUnitId: "t1",
      activityMinutes: 5,
      topicId: "t1",
      topicTitle: "Hücre",
      sourcePages: [2, 3],
      studentPicked: true,
    });
    expect([node(fake, "n1").sort_order, node(fake, "n2").sort_order]).toEqual([2, 3]);
    // Hücre konusu tek bölüm kalır; ekspres ders kendi bölümünde.
    expect(sectionTitles(fake)).toEqual([EXPRESS_SECTION_TITLE, "Hücre", "Bölünme", "🏁 Sınav Finali ve Eksik Kapatma"]);

    // 2) Ders bitmeden: aynı ders, yeni düğüm yok; tercih ikinci kez yazılmaz.
    vi.setSystemTime(new Date("2026-12-18T10:00:00.000Z"));
    const again = await post();
    expect(again.body).toMatchObject({ step: "lesson", nodeId: lessonId, created: false });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(5);
    expect((fake.db.tables.exam_preps![0]!.learning_preferences as { expressMode: { at: string } }).expressMode.at).toBe("2026-12-18T09:00:00.000Z");

    // 3) Ders bitti: ünitenin konu testi planda var ve etkin adım (n2): yeni test eklenmez, n2 tura alınır.
    lesson.status = "done";
    const quiz = await post();
    expect(quiz.body).toMatchObject({ step: "quiz", nodeId: "n2", created: false, href: `/deneme-sinavlari/${PREP}/dugum/n2` });
    expect(fake.db.tables.exam_prep_nodes).toHaveLength(5);
    expect(node(fake, "n2")).toMatchObject({ kind: "quiz", title: "Konu testi", status: "ready" });
    expect(node(fake, "n2").session_meta).toEqual({ topicId: "t1", topicTitle: "Hücre", expressUnitId: "t1" });
    // Aynı istek yeniden: aynı test, yine yeni düğüm yok.
    expect((await post()).body).toMatchObject({ step: "quiz", nodeId: "n2", created: false });

    // 4) Test bitti: sıradaki ünite (Bölünme) kısa ders, kendi bölümünün başına.
    node(fake, "n2").status = "done";
    const next = await post();
    expect(next.body).toMatchObject({ step: "lesson", created: true });
    expect(node(fake, String(next.body.nodeId))).toMatchObject({ title: "Ekspres ders · Bölünme", sort_order: 4 });

    // 5) Bölünme'nin ekspres dersi geçildi; planda Bölünme testi yok: ekspres test, önceki ekspres dersin hemen arkasına.
    node(fake, String(next.body.nodeId)).status = "skipped";
    const lastQuiz = await post();
    expect(lastQuiz.body).toMatchObject({ step: "quiz", created: true });
    expect(node(fake, String(lastQuiz.body.nodeId))).toMatchObject({ kind: "quiz", title: "Ekspres test · Bölünme", status: "ready", sort_order: 5 });
    expect(node(fake, String(lastQuiz.body.nodeId)).session_meta).not.toHaveProperty("activityMinutes");
    expect(sectionTitles(fake)).toEqual([
      EXPRESS_SECTION_TITLE,
      "Hücre",
      EXPRESS_SECTION_TITLE,
      "Bölünme",
      "🏁 Sınav Finali ve Eksik Kapatma",
    ]);

    // 6) Hazır olmayan ünite kalmadı: Sınav Sabahı Kağıdı.
    node(fake, String(lastQuiz.body.nodeId)).status = "done";
    const cram = await post();
    expect(cram.body).toMatchObject({ ok: true, step: "cram", href: `/deneme-sinavlari/${PREP}/sinav-sabahi`, created: false });

    // Uç karar kaydetmez, kredi kesmez; ücretli planda da yazılı deneme önerilmez.
    expect(fake.db.log.some((entry) => entry.table === "prep_decisions")).toBe(false);
    expect(h.rpcCalls.every((name) => name === "exam_path_insert_after")).toBe(true);
  });

  it("konu ortasındaki etkin adım: aynı konu yolda iki kez görünmez", async () => {
    const fake = setup("2026-12-19");
    // Bölünme'nin dersi bitti, testi etkin; en zayıf ünite Hücre (dersi de testi de bitmiş ama ekspres turu yok).
    node(fake, "n2").status = "done";
    node(fake, "n3").status = "done";
    fake.db.tables.exam_prep_nodes!.push(
      { id: "n5", exam_prep_id: PREP, kind: "quiz", title: "Konu testi", status: "ready", sort_order: 5, day_index: 3, session_meta: { topicId: "t2", topicTitle: "Bölünme" } },
      { id: "n6", exam_prep_id: PREP, kind: "true_false", title: "Doğru/Yanlış", status: "locked", sort_order: 6, day_index: 3, session_meta: { topicId: "t2", topicTitle: "Bölünme" } },
    );
    node(fake, "n4").sort_order = 7;
    const reply = await post();
    expect(reply.body).toMatchObject({ step: "lesson", created: true });
    const titles = sectionTitles(fake);
    expect(titles).toEqual(["Hücre", EXPRESS_SECTION_TITLE, "Bölünme", "🏁 Sınav Finali ve Eksik Kapatma"]);
    expect(titles.filter((title) => title === "Bölünme")).toHaveLength(1);
  });

  it("sınav günü de açık; yol bittiyse yeni düğüm sona eklenir", async () => {
    const fake = setup("2026-12-18");
    for (const row of fake.db.tables.exam_prep_nodes!) row.status = "done";
    const reply = await post();
    expect(reply.body).toMatchObject({ step: "lesson", created: true });
    expect(node(fake, String(reply.body.nodeId))).toMatchObject({ sort_order: 5, day_index: 4, status: "ready" });
  });
});

describe("ekspres uç: aynı anda iki istek (bulgu 4)", () => {
  const openExpress = (fake: ReturnType<typeof setup>) =>
    fake.db.tables.exam_prep_nodes!.filter(
      (row) => (row.session_meta as { express?: unknown } | null)?.express === true && row.status !== "done" && row.status !== "skipped",
    );

  it("öbür istek daha önce ekledi: bu isteğin düğümü silinir, öbürünün düğümü döner", async () => {
    const fake = setup("2026-12-19");
    h.twin = "earlier";
    const reply = await post();
    expect(reply.body).toMatchObject({ ok: true, step: "lesson", nodeId: "x1-twin", created: false });
    expect(openExpress(fake).map((row) => row.id)).toEqual(["x1-twin"]);
  });

  it("öbür istek sonra ekledi: bu isteğin düğümü kalır (öbür istek kendi düğümünü siler)", async () => {
    const fake = setup("2026-12-19");
    h.twin = "later";
    const reply = await post();
    expect(reply.body).toMatchObject({ ok: true, step: "lesson", nodeId: "x1", created: true });
    expect(openExpress(fake).map((row) => row.id).sort()).toEqual(["x1", "x1-twin"]);
  });

  it("iki eşzamanlı istek: tek görünür ekspres düğüm kalır, ikisi de onu döner", async () => {
    const fake = setup("2026-12-19");
    const [a, b] = await Promise.all([post(), post()]);
    expect(a.body.ok && b.body.ok).toBe(true);
    const open = openExpress(fake);
    expect(open).toHaveLength(1);
    expect(a.body.nodeId).toBe(open[0]!.id);
    expect(b.body.nodeId).toBe(open[0]!.id);
  });
});
