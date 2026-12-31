import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import type { Consent } from "@/lib/tutor/realtime/retention";

const db = new PGlite();
const owner = randomUUID(), other = randomUUID(), pc = randomUUID(), phone = randomUUID(), b = randomUUID();
const flags = {transcript:true,board:true};
const migration = (prefix:string) => readFileSync("supabase/migrations/"+prefix+".sql","utf8");
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),not_after timestamptz);
    CREATE TABLE in_app_notifications(user_id uuid,kind text,title text,body text,action_url text,dedupe_key text UNIQUE);
    CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,title text,updated_at timestamptz,deleted_at timestamptz);
    CREATE TABLE messages(id uuid PRIMARY KEY,user_id uuid,conversation_id uuid,role text,content text,model text,created_at timestamptz,citations jsonb);
    ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT SELECT ON conversations,messages TO authenticated;
    CREATE POLICY conv_own ON conversations FOR ALL USING (user_id=auth.uid());
    CREATE POLICY msg_own ON messages FOR ALL USING (EXISTS
      (SELECT 1 FROM conversations c WHERE c.id=conversation_id AND c.user_id=auth.uid()));
    INSERT INTO auth.users VALUES ('${owner}','{"voice_history_v1":{"transcript":true}}'),('${other}',NULL);
    INSERT INTO profiles SELECT id FROM auth.users;
    INSERT INTO auth.sessions(id,user_id) VALUES ('${pc}','${owner}'),('${phone}','${owner}'),('${b}','${other}');`);
  for (const file of ["20261031170000_device_sessions","20261228100000_student_devices",
    "20261228193000_voice_history_write","20261231034000_voice_device_consent"]) await db.exec(migration(file));
  await db.exec("SELECT touch_device_session(user_id,id,'Windows') FROM auth.sessions");
},60_000);
beforeEach(async () => { await db.exec("BEGIN"); });
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(()=>db.close());

async function policy(user:string,actor:string,action="read",prior?:Consent,next=flags) {
  return (await db.query<{value:Consent|null}>("SELECT voice_history_policy($1,$2,$3,$4,$5) AS value",
    [user,actor,action,prior?.revision??null,JSON.stringify(next)])).rows[0].value;
}
async function save(user:string,consent:Consent,session=randomUUID()) {
  return (await db.query<{id:string|null}>("SELECT store_voice_history($1,$2,NULL,$3,'Ders',$4) AS id",
    [user,session,JSON.stringify(consent),JSON.stringify([{role:"user",content:"örnek",citations:[]}])])).rows[0].id;
}
async function visible(user:string,actor?:string) {
  await db.exec(`SET ROLE authenticated; SET request.jwt.claims='${JSON.stringify({sub:user,session_id:actor})}'`);
  try {
    return (await db.query("SELECT content FROM messages ORDER BY content")).rows;
  } finally { await db.exec("RESET ROLE"); }
}

it("9.6 · bir cihazın izni diğerine geçmez. Silme bütün eski yazımları durdurur",async () => {
  const initial = (await policy(owner,pc))!;
  expect(initial).toMatchObject({transcript:false,board:false});
  const a = (await policy(owner,pc,"write",initial))!;
  const fresh = (await policy(owner,phone))!;
  expect(fresh.transcript).toBe(false);
  expect(await policy(owner,phone,"write",a)).toBeNull();
  expect(await policy(owner,pc,"write",initial)).toBeNull();
  expect(await policy(owner,b)).toBeNull();
  expect(await policy(other,b,"erase",a)).toBeNull();
  expect(await save(other,a)).toBeNull();
  const c = (await policy(owner,phone,"write",fresh))!;
  const unrelated = (await policy(other,b,"write",(await policy(other,b))!))!;
  const id = randomUUID();
  const conversation = await save(owner,a,id);
  expect(conversation).toBeTruthy();
  expect(await save(owner,a,id)).toBe(conversation);
  await db.query("INSERT INTO messages VALUES(gen_random_uuid(),$1,$2,'user','yazı',NULL,now(),'[]')",[owner,conversation]);
  expect(await save(other,unrelated)).toBeTruthy();
  expect(await visible(owner,pc)).toHaveLength(2);
  const cleared = (await policy(owner,phone,"erase",c))!;
  expect(cleared).toMatchObject({transcript:false,board:false});
  expect(await policy(owner,pc,"write",a)).toBeNull();
  expect(await policy(owner,phone,"erase",c)).toBeNull();
  await policy(owner,phone,"write",cleared);
  expect(await save(owner,c)).toBeNull();
  expect(await save(owner,a,id)).toBeNull();
  expect(await visible(owner,pc)).toEqual([{content:"yazı"}]);
  expect(await visible(other,b)).toEqual([{content:"örnek"}]);
  expect((await db.query("SELECT user_id FROM voice_history_writes")).rows).toEqual([{user_id:other}]);
});

it("K082 · oturum bitince eski erişim belirteci sohbeti açamaz, diğer cihazın hakkı korunur",async () => {
  const active = (await policy(owner,pc,"write",(await policy(owner,pc))!))!;
  expect(await save(owner,active)).toBeTruthy();
  const before = await visible(owner,phone);
  expect(before.length).toBeGreaterThan(0);
  await db.query("SELECT manage_student_device($1,$2,control_id,'revoke') FROM user_device_sessions WHERE session_id=$3",[owner,phone,pc]);
  expect(await policy(owner,pc)).toBeNull();
  expect(await save(owner,active)).toBeNull();
  expect(await visible(owner,pc)).toEqual([]);
  expect(await visible(owner,b)).toEqual([]);
  expect(await visible(owner,phone)).toEqual(before);
  await db.query("UPDATE auth.sessions SET not_after=now() WHERE id=$1",[phone]);
  expect(await policy(owner,phone)).toBeNull();
  expect(await visible(owner,phone)).toEqual([]);
  // Permission denial aborts the statement. Restore the test transaction before cleanup.
  await db.exec("SAVEPOINT access_test; SET LOCAL ROLE authenticated");
  try { await expect(policy(other,b)).rejects.toThrow(/permission denied/); }
  finally { await db.exec("ROLLBACK TO SAVEPOINT access_test"); }
});

it("9.5 · tek başına hesap kimliği sohbeti açmaz, ilk girişte etkin oturum kendi yazısını okur", async () => {
  const active = (await policy(owner,phone,"write",(await policy(owner,phone))!))!;
  expect(await save(owner,active)).toBeTruthy();
  expect(await visible(owner)).toEqual([]);
  const fresh = randomUUID();
  expect(await visible(owner,fresh)).toEqual([]);
  await db.query("INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2)",[fresh,owner]);
  expect(await visible(owner,fresh)).toEqual([{content:"örnek"}]);
  expect(await policy(owner,fresh)).toBeNull();
  await db.query("DELETE FROM auth.sessions WHERE id=$1",[fresh]);
  expect(await visible(owner,fresh)).toEqual([]);
});
