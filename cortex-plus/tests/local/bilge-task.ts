// İzole PGlite bağlantısı. Dışarıya ağ isteği yok. Kimlik, konuşma ve model yanıtları örnektir.
// Üretim rotası, kalite kuralları, ücret servisi ve SQL işlevleri uygulamadan gelir.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, vi } from "vitest";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { explanationDeckMessage } from "@/lib/tutor/deck-intent";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { buildVoiceInstructions } from "@/lib/tutor/realtime-instructions";
import type { AskJson } from "@/lib/learning/teacher-engine-run";

const student = "ed000000-0000-4000-a000-000000000015";
const topic = "Üslü sayılar";
const cards = [
  ["İşlemin sonucu kaçtır?", "2 + 3 = 8"], // Yanlış anahtar atılmalı.
  ["Sıfırdan farklı bir sayının sıfırıncı kuvveti kaçtır?", "Sonuç her zaman birdir."],
  ["Tabanları eşit iki kuvvet çarpılırken üsler nasıl değişir?", "Taban korunur ve üsler toplanır."],
  ["Negatif bir üs nasıl pozitife çevrilir?", "Sıfır olmayan tabanın çarpma işlemine göre tersi alınır."],
  ["Bir kuvvetin tekrar kuvveti alındığında hangi işlem uygulanır?", "İç ve dış üsler çarpılır."],
  ["Negatif bir tam sayının çift kuvvetinin işareti nedir?", "Çarpanlar çiftler halinde pozitif sonuç verir."],
  ["Onun üçüncü kuvveti kaçtır?", "On çarpı on çarpı on bin eder."],
].map(([front, back]) => ({ front, back, difficulty: "medium" }));

type Row = Record<string, unknown>;
function table(db: PGlite, name: string) {
  if (!["flashcard_sets", "flashcards", "credit_reservations"].includes(name)) throw new Error(name);
  const column = (field: string) => {
    if (!/^[a-z_]+$/.test(field)) throw new Error(field);
    return field;
  };
  const filters: string[] = [];
  const values: unknown[] = [];
  let order = "";
  let add: Row[] | undefined;
  let remove = false;
  const bind = (value: unknown) => "$" + values.push(value);
  async function execute() {
    const where = filters.length ? " WHERE " + filters.join(" AND ") : "";
    let sql = "SELECT * FROM " + name + where + order;
    if (add) {
      const fields = Object.keys(add[0]).map(column);
      const rows = add.map(row => "(" + fields.map(key => bind(row[key])).join(",") + ")");
      sql = "INSERT INTO " + name + " (" + fields.join(",") + ") VALUES " + rows.join(",") + " RETURNING *";
    } else if (remove && where) {
      sql = "DELETE FROM " + name + where;
    }
    const result = await db.query<Row>(sql, values);
    return { data: result.rows, error: null };
  }
  const builder = {
    select() { return builder; },
    eq(key: string, val: unknown) { filters.push(column(key) + "=" + bind(val)); return builder; },
    insert(data: Row[] | Row) { add = Array.isArray(data) ? data : [data]; return builder; },
    delete() { remove = true; return builder; },
    order(key: string) { order = " ORDER BY " + column(key); return builder; },
    async maybeSingle() {
      const { data } = await execute();
      if (data.length > 1) throw new Error("duplicate");
      return { data: data[0] ?? null, error: null };
    },
    then(resolve: (value: Awaited<ReturnType<typeof execute>>) => void, reject: (error: unknown) => void) {
      return execute().then(resolve, reject);
    },
  };
  return builder;
}

async function voiceRequest() {
  const text = "Daha basit anlat ve bu konudan bana beş kart oluştur.";
  const events: VoiceTurnEvent[] = [];
  const deps: VoiceTurnDeps = {
    now: () => 0, log() {}, usage() {}, ttsModel: "fixture",
    stt: async () => ({ text, uncertain: [], model: "fixture", fallback: false, seconds: 2 }),
    searchWeb: async () => null, searchDocuments: async () => [], filler: async () => null,
    llm: async ({ onEvent }) => { onEvent({ type: "text", text: "İkinin üçüncü kuvvetinde üç tane ikiyi çarparız." }); },
    tts: async ({ text }) => ({ chars: text.length, audio: Buffer.from([0, 1]) }),
  };
  await runVoiceTurn({
    kind: "speech", audioParts: [new File(["test"], "input.wav")], priorText: [],
    greeting: "", history: [{ role: "user", text: topic }], seedHistory: [], imageDataUrl: null, speed: 1,
    voice: "marin", instructions: buildVoiceInstructions({ prep: null }), deckOperationId: crypto.randomUUID(),
  }, deps, event => events.push(event), new AbortController().signal);
  const offers = events.filter(e => e.t === "deck_request");
  expect(offers).toHaveLength(1);
  expect(events.findIndex(e => e.t === "audio")).toBeGreaterThan(-1);
  expect(events.indexOf(offers[0])).toBeGreaterThan(events.findIndex(e => e.t === "audio"));
  expect(offers[0].request.message).toBe(text);
  return { ...offers[0].request, message: explanationDeckMessage(text) };
}

export async function checkBilgeTask(db: PGlite) {
  const init = readFileSync("supabase/migrations/20250825120000_init.sql", "utf8");
  await db.exec(init.slice(init.indexOf("CREATE TABLE public.flashcard_sets"), init.indexOf("CREATE TABLE public.flashcard_reviews")));
  await db.query("INSERT INTO profiles(id) VALUES ($1)", [student]);
  await db.query("SELECT grant_topup_credits($1, 12, 'bilge:topup', '{}'::jsonb)", [student]);
  const balance = async () => (await db.query<{ n: number }>(
    "SELECT bonus_topup_credits AS n FROM credit_wallets WHERE user_id=$1", [student])).rows[0].n;
  const service = {
    from: (name: string) => table(db, name),
    async rpc(name: string, args: Row) {
      const params: Record<string, string[]> = {
        credit_reserve_amount: ["p_user_id", "p_action_code", "p_amount", "p_idempotency_key", "p_metadata"],
        credit_claim_operation: ["p_reservation_id", "p_token"], credit_refund: ["p_reservation_id"], credit_commit: ["p_reservation_id"],
      };
      const keys = params[name];
      if (!keys) throw new Error(name);
      const query = "SELECT " + name + "(" + keys.map((_, index) => "$" + (index + 1)).join(",") + ") AS data";
      const res = await db.query<Row>(query, keys.map(key => args[key]));
      return { data: res.rows[0].data, error: null };
    },
  };
  vi.doMock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: async () => {} }));
  vi.doMock("@/lib/abuse/fail-closed", () => ({ failClosedBlocks: async () => false }));
  vi.doMock("@/lib/billing/spend-breaker", () => ({ spendBreakerBlocks: async () => false, SPEND_CAP_CODE: "limit" }));
  vi.doMock("@/lib/billing/photo-abuse-guard", () => ({ photoAbuseBlocked: async () => false, PHOTO_ABUSE_CODE: "limit" }));
  vi.doMock("@/lib/credits/free-plan", () => ({ freePlanLocks: async () => false }));
  vi.doMock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v1", HOURLY_LIMIT_CODE: "limit" }));
  vi.doMock("@/lib/api/guards", () => ({
    withUser: async () => ({ ok: true, ctx: { userId: student, service } }),
    errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
  }));
  vi.doMock("@/lib/ai/moderation", () => ({ moderate: async () => ({ action: "allow" }) }));
  let calls = 0;
  let fail = false;
  vi.doMock("@/lib/learning/teacher-engine-run", () => ({
    runWithTeacherModel: async (_service: unknown, options: { work: (ask: AskJson, now: number) => Promise<{ ok: boolean }> }) => {
      calls++;
      const result = await options.work(async () => ({ cards: fail ? [cards[0]] : cards }), Date.now());
      return result.ok ? result : { ok: false, error: "generation_failed", status: 503 };
    },
  }));
  const { POST } = await import("@/app/api/tutor/study-deck/route");
  const send = (body: Row) => POST(new Request("http://localhost/api/tutor/study-deck", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  const request = await voiceRequest();
  expect(await balance()).toBe(12);
  expect(calls).toBe(0);
  const response = await send(request);
  const body = await response.json();
  expect(body).toMatchObject({ topic, kind: "flashcards", credits: CREDIT_COSTS.flashcards });
  const saved = await db.query("SELECT front_text AS front, back_text AS back FROM flashcards WHERE set_id=$1 ORDER BY sort_order", [body.setId]);
  expect(saved.rows).toHaveLength(5);
  expect(saved.rows).toEqual(body.cards);
  expect(new Set(body.cards.map((card: Row) => card.front)).size).toBe(5);
  expect(JSON.stringify(saved.rows)).not.toContain("2 + 3 = 8");
  const retry = await send(request);
  expect(await retry.json()).toEqual({ ...body, credits: 0 });
  expect((await send({ ...request, message: "Bu konudan altı kart hazırla" })).status).toBe(409);
  expect(calls).toBe(1);
  const remaining = 12 - CREDIT_COSTS.flashcards;
  expect(await balance()).toBe(remaining);
  fail = true;
  expect((await send({ ...request, operationId: crypto.randomUUID() })).status).toBe(503);
  expect(await balance()).toBe(remaining);
  expect((await db.query("SELECT id FROM flashcard_sets WHERE user_id=$1", [student])).rows).toEqual([{ id: body.setId }]);
  expect((await db.query("SELECT status FROM credit_reservations WHERE user_id=$1 ORDER BY status", [student])).rows)
    .toEqual([{ status: "committed" }, { status: "refunded" }]);
}
