import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { effectiveRetention, readConsent } from "@/lib/tutor/realtime/retention";
import { composeSavedTurns } from "@/lib/tutor/realtime/transcript";
import { lessonNotebook } from "@/lib/tutor/realtime/lesson-notebook";

const db = new PGlite();
const a = crypto.randomUUID();
const b = crypto.randomUUID();
const session = crypto.randomUUID();
const consent = { revision: crypto.randomUUID(), transcript: true, board: false };
const title = "Sesli ders";
const message = { role: "user", content: "Deneme", citations: [] };
const foreign = crypto.randomUUID();

beforeAll(async () => {
  await db.exec(`CREATE SCHEMA auth; CREATE ROLE anon; CREATE ROLE service_role; CREATE ROLE authenticated;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb);
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,title text,updated_at timestamptz,deleted_at timestamptz);
    CREATE TABLE messages(id uuid PRIMARY KEY,user_id uuid,conversation_id uuid,role text,content text,model text,created_at timestamptz,citations jsonb);
    INSERT INTO profiles VALUES('${a}'),('${b}');
    INSERT INTO auth.users VALUES('${a}',NULL),('${b}',NULL);`);
  await db.exec(readFileSync("supabase/migrations/20261228193000_voice_history_write.sql", "utf8"));
}, 30_000);
afterAll(() => db.close());

async function permit(value: unknown) {
  await db.query("UPDATE auth.users SET raw_user_meta_data=$1 WHERE id=$2", [JSON.stringify({ voice_history_v1: value }), a]);
}
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE messages,conversations,voice_history_writes;
    INSERT INTO conversations(id,user_id) VALUES('${foreign}','${b}');`);
  await permit(consent);
});
async function save(record = consent, conversationId: string | null = null, rows = [message]) {
  const result = await db.query<{ id: string | null }>(
    "SELECT store_voice_history($1,$2,$3,$4,$5,$6) id",
    [a, session, conversationId, JSON.stringify(record), title, JSON.stringify(rows)]);
  return result.rows[0].id;
}

describe("Sesli ders izinleri ve veri sahipliği", () => {
  it("9.6 / K084 · izinli sentetik ders silindiğinde tahta, not ve eşleme geri dönmez", async () => {
    const allowed = { ...consent, board: true };
    const rows = composeSavedTurns([
      { role: "user", text: "Yoğunluk nedir?", audio: "yapay-ses" },
      { role: "assistant", text: "Birim hacimdeki kütle." },
    ], [{ kind: "concept", title: "Yoğunluk", body: "Kütleyi hacme böl." }])
      .map(turn => ({ ...turn, citations: [] }));
    const read = async () => (await db.query<{ role: "user" | "assistant"; content: string }>(
      "SELECT role,content FROM messages WHERE user_id=$1 ORDER BY role DESC", [a])).rows;
    await permit(null);
    expect(await save(allowed, null, rows)).toBeNull();
    expect(await read()).toEqual([]);
    await permit(allowed);
    expect(await save(allowed, null, rows)).toBeTruthy();
    const stored = await read();
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain("yapay-ses");
    expect(lessonNotebook(stored)[0].steps).toEqual(["**Yoğunluk** · Kütleyi hacme böl."]);
    await permit({ revision: crypto.randomUUID(), transcript: false, board: false });
    await db.query("DELETE FROM messages WHERE user_id=$1 AND citations @> $2", [a, JSON.stringify([{ kind: "voice_history_v1" }])]);
    await permit({ ...allowed, revision: crypto.randomUUID() });
    expect(await save(allowed, null, rows)).toBeNull();
    expect(await read()).toEqual([]);
    expect(lessonNotebook(await read())).toEqual([]);
    expect((await db.query("SELECT * FROM voice_history_writes")).rows).toEqual([]);
  });

  it("başta ve sonda aynı açık izin yoksa veri tutmaz", async () => {
    expect(effectiveRetention(readConsent(), consent)).toEqual({ transcript: false, board: false });
    expect(effectiveRetention(consent, { ...consent, revision: crypto.randomUUID() })).toEqual({ transcript: false, board: false });
    await permit(null);
    expect(await save()).toBeNull();
    await permit({ ...consent, transcript: false });
    expect(await save()).toBeNull();
    expect((await db.query("SELECT id FROM conversations WHERE user_id=$1", [a])).rows).toHaveLength(0);
  });
  it("başka hesaba ya da silinmiş sohbete yazmaz, istemci doğrudan çağıramaz", async () => {
    expect(await save(consent, foreign)).toBeNull();
    await db.exec(`UPDATE conversations SET user_id='${a}',deleted_at=now()`);
    expect(await save(consent, foreign)).toBeNull();
    await db.exec("SET ROLE authenticated");
    await expect(save()).rejects.toThrow(/permission denied/);
    await expect(db.exec("SELECT * FROM voice_history_writes")).rejects.toThrow(/permission denied/);
  });
  it("aynı ders bir kez yazılır, silerken dönmüş eski istek geçmişi geri getiremez", async () => {
    await db.exec("SET ROLE service_role");
    const id = await save();
    expect(id).toBeTruthy();
    expect(await save()).toBe(id);
    await db.exec("RESET ROLE");
    expect((await db.query("SELECT user_id,conversation_id,citations FROM messages")).rows)
      .toEqual([{ user_id: a, conversation_id: id, citations: [{ kind: "voice_history_v1" }] }]);
    await permit({ ...consent, revision: crypto.randomUUID(), transcript: false });
    await db.query("DELETE FROM messages WHERE user_id=$1 AND citations @> $2", [a, JSON.stringify([{ kind: "voice_history_v1" }])]);
    expect(await save()).toBeNull();
    expect((await db.query("SELECT * FROM voice_history_writes")).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM messages")).rows).toHaveLength(0);
  });
  it("özet izni kullanıcı konuşmasına izin vermez, kayıt bütünüyle geri alınır", async () => {
    const board = { ...consent, transcript: false, board: true };
    await permit(board);
    const card = { ...message, role: "assistant", content: "Ders özeti" };
    await expect(save(board, null, [card, message])).rejects.toThrow(/doğrulanamadı/);
    expect((await db.query("SELECT * FROM messages")).rows).toHaveLength(0);
    expect(await save(board, null, [card])).toBeTruthy();
  });
});
