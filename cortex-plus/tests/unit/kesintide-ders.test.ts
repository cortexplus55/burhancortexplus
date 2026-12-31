import type { SupabaseClient } from "@supabase/supabase-js";
import { audioEvidence } from "@/lib/founder-cockpit/audio-incident";
import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { createLessonIo, lessonUsageModel, runTeacherLesson } from "@/lib/learning/teacher-lesson-run";
import { POST as lesson } from "@/app/api/learning/exam-prep/node/route";
import { POST as speak } from "@/app/api/tutor/tts/route";
import { openaiClient, providerQuotaLive, resetProviderQuotaLiveForTests } from "@/lib/ai/openai-client";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";
import { makeFakeDb } from "./helpers/fake-supabase";

// K095, 9.8. Yalnız cüzdan, rezervasyon ve defter PGlite'da. Ders depolaması ve dış hizmetler yerel.
const db = new PGlite();
const userId = randomUUID(), prepId = randomUUID(), nodeId = randomUUID(), attemptId = randomUUID(), generationId = randomUUID();
const title = "Hukukun yaptırımları";
const { client, db: course } = makeFakeDb({
  exam_preps: [{ id: prepId, user_id: userId, title: "KPSS", exam_type: "kpss", learning_preferences: {}, source_document_ids: [] }],
  exam_prep_nodes: [{ id: nodeId, exam_prep_id: prepId, title, kind: "lesson", status: "ready", sort_order: 1,
    day_index: 1, session_meta: { topicTitle: title } }],
  exam_prep_topics: [{ id: randomUUID(), exam_prep_id: prepId, label: title, sort_order: 1 }],
  exam_prep_node_attempts: [],
});
const state = vi.hoisted(() => ({ quota: vi.fn(), voice: vi.fn() }));
let account = userId;
vi.mock("@/lib/api/guards", async original => ({
  ...await original<typeof import("@/lib/api/guards")>(),
  withUser: async () => ({ ok: true, ctx: { userId: account, service: client, userMetadata: {} } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => client }));
vi.mock("@/lib/admin/feature-flags", async original => ({
  ...await original<typeof import("@/lib/admin/feature-flags")>(),
  isFeatureEnabled: async (_service: unknown, flag: string) => flag === "pdf_learning_v2",
}));
vi.mock("@/lib/ai/provider-quota", () => ({ noteProviderQuotaExhausted: state.quota }));
vi.mock("@/lib/ai/speech", async original => ({
  ...await original<typeof import("@/lib/ai/speech")>(), synthesizeLine: state.voice,
}));
vi.mock("@/lib/ai/model-router", async original => ({
  ...await original<typeof import("@/lib/ai/model-router")>(), contentModel: () => "gpt-6-luna",
}));
vi.mock("@/lib/env", async original => {
  const real = await original<typeof import("@/lib/env")>();
  return { ...real, env: { ...real.env, OPENAI_API_KEY: "local-only" } };
});
vi.mock("@/lib/ai/generation-slots", () => ({ withGenerationSlot: (_kind: string, work: () => unknown) => work() }));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn() }));
vi.mock("@/lib/billing/spend-breaker", () => ({ spendBreakerBlocks: async () => false }));
vi.mock("@/lib/credits/free-plan", () => ({ freePlanLocks: async () => false }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v1" }));
vi.mock("@/lib/abuse/fail-closed", () => ({ failClosedBlocks: async () => false }));

const migration = (name: string) => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
function part(sql: string, a: string, b: string) {
  const i = sql.indexOf(a), j = sql.indexOf(b, i + 1);
  if (i < 0 || j <= i) throw new Error(a);
  return sql.slice(i, j);
}
beforeAll(async () => {
  const base = migration("20250825120000_init");
  const atomic = migration("20260923120001_uat_credit_atomicity");
  const wallet = migration("20261203120000_merkezi_kredi_sistemi");
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE admin_free_preview(user_id uuid PRIMARY KEY);
    CREATE FUNCTION is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    ${part(base, "CREATE TABLE public.credit_wallets", "CREATE TABLE public.payments")}
    ${part(atomic, "ALTER TABLE public.credit_ledger", "-- UAT hardening:")}
    ALTER TABLE credit_reservations ADD COLUMN free_spent integer NOT NULL DEFAULT 0;
    ${atomic.slice(atomic.indexOf("CREATE OR REPLACE FUNCTION public.credit_claim_operation"))}
    ${part(wallet, "ALTER TABLE public.credit_wallets", "REVOKE ALL ON FUNCTION public.welcome_credit_amount")}
  `);
  await db.exec(migration("20261228200000_credit_reservation_scope"));
  await db.query("INSERT INTO profiles VALUES ($1)", [userId]);
  await db.query("INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,bonus_topup_credits,period_expires_at) VALUES ($1,7,7,8,now()+interval '1 day')", [userId]);
});
afterAll(() => db.close());
afterEach(() => { resetProviderQuotaLiveForTests(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const rpc = {
  credit_reserve_amount: ["p_user_id", "p_action_code", "p_amount", "p_idempotency_key", "p_metadata"],
  credit_claim_operation: ["p_reservation_id", "p_token"], credit_commit: ["p_reservation_id"], credit_refund: ["p_reservation_id"],
};
const other = client.rpc;
client.rpc = async (name: string, args: Record<string, unknown>) => {
  if (!Object.hasOwn(rpc, name)) return other(name, args);
  const values = rpc[name as keyof typeof rpc].map(k => args[k]);
  const result = await db.query<{ value: unknown }>(
    "SELECT public." + name + "(" + values.map((_, i) => "$" + (i + 1)).join(",") + ") AS value", values);
  return { data: result.rows[0]!.value, error: null };
};
const balance = async () => (await db.query(
  "SELECT period_credits, bonus_topup_credits FROM credit_wallets WHERE user_id=$1", [userId])).rows[0];

const question = (word: string) => ({ type: "check", check: {
  type: "trueFalse", prompt: word + " ile ceza aynı şeydir.", options: ["Doğru", "Yanlış"],
  answerIndex: 1, explanation: "Ceza yalnız bir yaptırım türüdür.",
  corrected: "Bu iki kavram her zaman aynı anlama gelmez.",
  review: { prompt: word + " her zaman bir hapis cezası mıdır?", options: ["Doğru", "Yanlış"],
    answerIndex: 1, explanation: "Devletin zorlayıcı yaptırımları çeşitlidir.", corrected: "Her yaptırım hapis değildir." },
} });
const content = {
  format: 3, title, overview: "Kurallara uyulmasını devlet sağlayabilir.", objective: "Yaptırım türlerini ayırmak.",
  screens: ["Maddi yaptırım", "Yokluk", "Mutlak butlan"].map((concept, i) => ({
    heading: concept, concept, lead: concept + " türünün uygulaması",
    blocks: [
      { type: "text", text: ["Maddi yaptırım devlet eliyle uygulanır.", "Kurucu unsur yoksa işlem doğmaz.", "Emredici kurala aykırı işlem geçersizdir."][i] },
      { type: "note", note: { title: "Neden böyle?: " + concept, body: "Bu durumda yaptırımın kaynağı hukuk kuralıdır.", tone: "general" } },
      question(concept),
    ],
  })),
  summary: ["Maddi yaptırım devlet eliyle uygulanır.", "Yoklukta işlem doğmaz."], nextFocus: [],
};
const input = {
  topicLabel: title, prepTitle: "KPSS", pages: [{ page: 5, text: "Maddi yaptırım, yokluk, mutlak butlan." }],
  upcomingTopics: [], sanity: false, userId, actionCode: "STUDY_PLAN_GENERATE" as const, idempotencyKey: "lesson-" + nodeId,
};
const post = (body: unknown) => new Request("https://example.test/local", { method: "POST", body: JSON.stringify(body) });
const resume = () => lesson(post({ action: "resume", prepId, nodeId, lessonFormat: 3 }));

it("K095 / 9.8 · yedek aynı dersi bitirir, yazı ve ses kesilince haklar ve konum korunur", async () => {
  vi.stubEnv("OPENAI_FAILOVER", "on");
  vi.stubEnv("OPENAI_FAILOVER_MODEL", LIVE_MODELS.strong);
  let down = false;
  const sent: { model: string; messages: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    if (body.model !== LIVE_MODELS.strong) return Response.json({ error: { code: "unavailable" } },
      { status: 503, headers: { "x-should-retry": "false" } });
    if (down) return Response.json({ error: { code: "insufficient_quota" } }, { status: 429 });
    const chunk = { id: "test", choices: [{ index: 0, delta: { content: JSON.stringify(content) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 120, completion_tokens: 100 } };
    return new Response("data: " + JSON.stringify(chunk) + "\n\ndata: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
  }));
  const generated = await runTeacherLesson(client, input);
  if (!generated.ok) throw new Error(JSON.stringify(generated));
  expect(sent[0]?.model).not.toBe(LIVE_MODELS.strong);
  expect(sent[1]?.model).toBe(LIVE_MODELS.strong);
  expect(sent[1]?.messages).toEqual(sent[0]?.messages);
  expect(JSON.stringify(sent[1]?.messages)).toContain(title);
  const events = course.tables.ai_usage_events ?? [];
  expect(events.length).toBeGreaterThan(0);
  expect([...new Set(events.map(row => row.model))]).toEqual([LIVE_MODELS.strong]);
  expect(await balance()).toEqual({ period_credits: 2, bonus_topup_credits: 8 });
  course.tables.exam_prep_node_attempts.push({ id: attemptId, user_id: userId, node_id: nodeId, exam_prep_id: prepId,
    status: "active", answers: { "0": 1 }, answer_meta: { cursorIndex: 1 }, generation_id: generationId, content_version: 2,
    payload: { type: "lesson", lesson: generated.lesson, title }, updated_at: new Date().toISOString(), voice_mode: false });
  const opened = await resume();
  expect(opened.status).toBe(200);
  const before = await opened.json();
  expect(before).toMatchObject({ resumed: true, attemptId, generationId, cursorIndex: 1, answers: { "0": 1 } });
  expect(before.payload.lesson.screens.length).toBeGreaterThan(1);
  expect(JSON.stringify(before.payload)).toContain("Maddi yaptırım");
  down = true;
  const failed = await runTeacherLesson(client, { ...input, idempotencyKey: "new-" + nodeId });
  expect(failed.ok).toBe(false);
  expect(providerQuotaLive()).toBe(true);
  await vi.waitFor(() => expect(state.quota).toHaveBeenCalled());
  expect(await balance()).toEqual({ period_credits: 2, bonus_topup_credits: 8 });
  expect(await (await resume()).json()).toEqual(before);
  down = false;
  resetProviderQuotaLiveForTests();
  state.voice.mockResolvedValue(null);
  const audio = await speak(post({ text: "Maddi yaptırım devlet eliyle uygulanır." }));
  expect(audio.status).toBe(503);
  expect(state.voice).toHaveBeenCalled();
  expect(await balance()).toEqual({ period_credits: 2, bonus_topup_credits: 8 });
  const calls = sent.length;
  expect(await (await resume()).json()).toEqual(before);
  account = randomUUID();
  expect((await resume()).status).toBe(404);
  expect(sent).toHaveLength(calls);
  expect((await db.query(`SELECT entry_type, count(*)::int AS n, sum(delta)::int AS amount
    FROM credit_ledger GROUP BY entry_type ORDER BY entry_type`)).rows).toEqual([
    { entry_type: "debit", n: 3, amount: -11 }, { entry_type: "refund", n: 2, amount: 6 },
  ]);
  // Text is healthy again. Only TTS fails, once for each of three accounts.
  for (const name of ["Yokluk", "Butlan"]) {
    account = randomUUID();
    await db.query("INSERT INTO profiles VALUES ($1)", [account]);
    await db.query("INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,period_expires_at) VALUES ($1,7,7,now()+interval '1 day')", [account]);
    expect((await speak(post({ text: name + " bir yaptırım türüdür." }))).status).toBe(503);
    expect((await resume()).status).toBe(404);
    expect((await db.query("SELECT period_credits FROM credit_wallets WHERE user_id=$1", [account])).rows).toEqual([{ period_credits: 7 }]);
  }
  const rows = (await db.query("SELECT user_id, status, created_at FROM credit_reservations WHERE action_code='AUDIO_SYNTHESIZE'")).rows;
  expect(rows).toHaveLength(3);
  const query = { select: () => query, eq: () => query, gte: () => query, lte: () => query,
    limit: () => ({ data: rows, count: rows.length }) };
  const signal = await audioEvidence({ from: () => query } as unknown as SupabaseClient, new Date());
  expect(signal.candidate?.impact).toContain("sayısı 3");
  account = userId;
  expect(await (await resume()).json()).toEqual(before);
  expect(sent).toHaveLength(calls);
  expect((await runTeacherLesson(client, { ...input, idempotencyKey: "recovered-" + nodeId })).ok).toBe(true);
  expect(await (await resume()).json()).toEqual(before);
});

it("eşzamanlı iki yazım ters sırada tamamlandığında model etiketleri karışmaz", async () => {
  vi.stubEnv("OPENAI_FAILOVER", "on");
  vi.stubEnv("OPENAI_FAILOVER_MODEL", LIVE_MODELS.strong);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const transport = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const id = body.messages[1].content;
    if (id === "first") await wait;
    if (id === "second" && body.model === LIVE_MODELS.content) return new Response(null, { status: 503 });
    const chunk = { id, choices: [{ index: 0, delta: { content: "{}" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 5, completion_tokens: 1 } };
    return new Response("data: " + JSON.stringify(chunk) + "\n\ndata: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
  });
  const rows: unknown[] = [];
  const io = createLessonIo(onBackup => openaiClient({ apiKey: "local-only", fetch: transport }, onBackup), LIVE_MODELS.content, {
    onUsage: (_usage, _tier, response, failed, model) => { rows.push({ response, failed, model }); },
  });
  const first = io.write("lesson", "first", () => {});
  try {
    await vi.waitFor(() => expect(transport).toHaveBeenCalledOnce());
    await io.write("lesson", "second", () => {});
  } finally {
    release();
  }
  await first;
  expect(rows).toEqual([
    { response: "second", failed: false, model: LIVE_MODELS.strong },
    { response: "first", failed: false, model: LIVE_MODELS.content },
  ]);
});

it("fiyat satırı yanıtı veren model ve gerçekleşen hız sınıfını kullanır", () => {
  expect(lessonUsageModel(LIVE_MODELS.content, "fast")).toBe(LIVE_MODELS.content + "-fast");
  expect(lessonUsageModel(LIVE_MODELS.content, "priority")).toBe(LIVE_MODELS.content + "-fast");
  expect(lessonUsageModel(LIVE_MODELS.content, "default")).toBe(LIVE_MODELS.content);
  expect(lessonUsageModel(LIVE_MODELS.strong, null)).toBe(LIVE_MODELS.strong);
  expect(lessonUsageModel(LIVE_MODELS.strong)).toBe(LIVE_MODELS.strong);
});
