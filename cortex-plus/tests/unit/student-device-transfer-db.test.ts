import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

// K082 / 9.5. İki oturum ve üçüncü bir hesaba ait cihaz. Gerçek göçler,
// yerel PostgreSQL, yapay kimlikler. Auth hizmeti ve fiziksel cihaz içermez.
const db = new PGlite();
const user = randomUUID(), other = randomUUID();
const computer = randomUUID(), phone = randomUUID(), unrelated = randomUUID();
const touch = async (owner: string, device: string) => (await db.query<{r: {revoked: boolean}}>(
  "SELECT touch_device_session($1,$2,$3) AS r", [owner, device, device === phone ? "Android" : "Windows"],
)).rows[0].r;
const list = async (owner: string, device: string) => (await db.query<{handle:string;current_device:boolean;platform:string}>(
  "SELECT handle,current_device,platform FROM student_devices($1,$2)", [owner,device],
)).rows;
const update = async (owner: string, device: string, handle: string, action: string) => (await db.query<{ok:boolean}>(
  "SELECT manage_student_device($1,$2,$3,$4) AS ok", [owner,device,handle,action],
)).rows[0].ok;

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id), not_after timestamptz);
    CREATE TABLE public.in_app_notifications (user_id uuid, kind text, title text, body text, action_url text, dedupe_key text UNIQUE);
    CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;`);
  for (const migration of ["20261031170000_device_sessions", "20261228100000_student_devices"]) {
    await db.exec(readFileSync("supabase/migrations/" + migration + ".sql", "utf8"));
  }
  await db.query("INSERT INTO auth.users VALUES ($1),($2)", [user,other]);
  await db.query("INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2),($3,$2),($4,$5)", [computer,user,phone,unrelated,other]);
}, 120_000);
afterAll(() => db.close());

it("telefondan geçici bilgisayarı kapatınca telefon ve diğer hesap çalışmaya devam eder", async () => {
  await touch(user,computer);
  await touch(user,phone);
  await touch(other,unrelated);
  const devices = await list(user,computer);
  expect(devices.map(d => d.platform)).toEqual(["Windows","Android"]);
  const target = devices[0].handle;
  expect(target).not.toBe(computer);
  expect(await update(user,computer,target,"temporary")).toBe(true);
  const expiry = async () => (await db.query<{deadline:Date}>("SELECT not_after AS deadline FROM auth.sessions WHERE id=$1", [computer])).rows[0].deadline;
  const initial = await expiry();
  expect(initial.getTime()).toBeLessThanOrEqual(Date.now() + 3601_000);
  expect(await update(user,computer,target,"temporary")).toBe(true);
  expect(await expiry()).toEqual(initial);
  expect(await update(other,unrelated,target,"revoke")).toBe(false);
  expect(await update(user,phone,target,"revoke")).toBe(true);
  expect(await update(user,phone,target,"revoke")).toBe(false);
  expect(await list(user,computer)).toEqual([]);
  expect((await touch(user,computer)).revoked).toBe(true);
  expect((await touch(user,phone)).revoked).toBe(false);
  expect((await touch(other,unrelated)).revoked).toBe(false);
  expect(await list(user,phone)).toEqual([{handle:devices[1].handle,current_device:true,platform:"Android"}]);
  expect(await list(other,unrelated)).toHaveLength(1);
  expect((await db.query("SELECT id FROM auth.sessions WHERE id=$1", [computer])).rows).toHaveLength(0);
  expect((await db.query("SELECT user_id FROM public.in_app_notifications WHERE user_id=$1", [user])).rows).toHaveLength(1);
});
