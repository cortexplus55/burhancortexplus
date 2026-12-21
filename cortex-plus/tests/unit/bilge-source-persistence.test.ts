import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { chatResultResponse, prepareChatOperation, streamedChatResultResponse, visibleChatResult, withTypedSource } from "@/lib/ai/chat-operation";
import { makeFakeDb } from "./helpers/fake-supabase";

it("gerçek sohbet kayıt işlevi seçimi doğrular ve yinelemede ikinci bir mesaj yazmaz", async () => {
  const db = new PGlite();
  try {
    // Yalnız çevredeki tablolar ve ödeme uçları sahte. Göçteki işlev değiştirilmeden çalışır.
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE profiles (id uuid PRIMARY KEY, deleted_at timestamptz);
      CREATE TABLE documents (id uuid PRIMARY KEY, user_id uuid, deleted_at timestamptz);
      CREATE TABLE credit_wallets (user_id uuid);
      CREATE TABLE credit_reservations (id uuid, user_id uuid, status text, execution_token text,
        idempotency_key text, action_code text, amount integer);
      CREATE FUNCTION credit_refund(uuid) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';
      CREATE FUNCTION credit_commit(uuid) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';
      CREATE TABLE conversations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        title text, updated_at timestamptz, deleted_at timestamptz);
      CREATE TABLE messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        conversation_id uuid, role text, content text, model text, tokens_in integer, tokens_out integer);
    `);
    await db.exec(await readFile("supabase/migrations/20260923121401_uat_chat_operation_results.sql", "utf8"));
    const user = randomUUID(), own = randomUUID(), foreign = randomUUID(), removed = randomUUID();
    await db.query("INSERT INTO profiles(id) VALUES ($1)", [user]);
    await db.query("INSERT INTO documents VALUES ($1,$2,NULL),($3,gen_random_uuid(),NULL),($4,$2,now())",
      [own, user, foreign, removed]);
    const op = randomUUID(), reservation = randomUUID();
    await db.query("INSERT INTO chat_operations(id,user_id,request_hash) VALUES ($1,$2,'q')", [op, user]);
    await db.query("INSERT INTO credit_reservations VALUES ($1,$2,'pending','ok',$3,'AI_CHAT_STANDARD',1)",
      [reservation, user, "chat:" + op]);
    const marker = (documentId: string) => withTypedSource([], { documentId, documentAttached: true, strict: false });
    const save = (documentId: string) => db.query("SELECT complete_chat_operation($1,$2,$3,'soru','yanıt',$4,'offline',false,0,0) AS stored",
      [user, op, reservation, JSON.stringify(marker(documentId))]);
    for (const invalid of [foreign, removed, randomUUID()]) await expect(save(invalid)).rejects.toThrow("source_unavailable");
    const result = await save(own);
    expect(result.rows[0]).toMatchObject({ stored: { citations: marker(own) } });
    expect((await save(own)).rows).toEqual(result.rows);
    expect((await db.query("SELECT citations FROM messages WHERE role='assistant'")).rows).toEqual([{ citations: marker(own) }]);
  } finally {
    await db.close();
  }
});

it("fotoğraf, otomatik eşleşme ve hazırlık tek başına belge seçimi sayılmaz", () => {
  const documentId = randomUUID();
  expect(withTypedSource([], { documentAttached: false, documentId, strict: true })).toEqual([]);
  expect(withTypedSource([], { documentAttached: false, strict: false })).toEqual([]);
  expect(withTypedSource([], { documentAttached: true, documentId, prepId: randomUUID(), strict: true })).toEqual([]);
  expect(withTypedSource([], { documentAttached: true, documentId, strict: true })).toEqual([
    { kind: "typed_source", prepId: null, documentId, sourceMode: "only" },
  ]);
});

it.each([true, false])("seçim kaydı ilk ve yinelenen yanıtta alıntı gibi görünmez (%s)", async hasCitation => {
  const operationId = randomUUID(), userId = randomUUID(), documentId = randomUUID();
  const citations = hasCitation ? [{ reference: 1, documentId, documentName: "A.pdf", pageNumber: 2, chunkId: null }] : [];
  const stored = {
    content: "Yanıt", conversationId: randomUUID(), messageId: randomUUID(), creditsUsed: 1, model: "test",
    citations: withTypedSource(citations, { documentAttached: true, documentId, strict: false }),
  };
  const { client } = makeFakeDb({ chat_operations: [{ id: operationId, user_id: userId, request_hash: "h", result: stored }] });
  const replay = await prepareChatOperation(client, { userId, operationId, requestHash: "h" });
  if (!replay.ok || !replay.result) throw new Error("Kayıt yok");
  for (const result of [visibleChatResult(stored), replay.result]) {
    expect(result.citations).toEqual(citations);
    for (const send of [chatResultResponse, streamedChatResultResponse]) {
      const response = send(result, false);
      expect(response.headers.get("X-Sources")).toBe(String(citations.length));
      expect(response.headers.get("X-Source-Doc")).toBe(hasCitation ? "A.pdf" : "");
      expect(await response.text()).toBe("Yanıt");
    }
  }
});
