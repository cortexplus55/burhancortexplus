import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
const db = new PGlite();
const one = "55555555-5555-4555-8555-555555555555";
const two = "66666666-6666-4666-8666-666666666666";
const part = "44444444-4444-4444-8444-444444444444";
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const doc = "33333333-3333-4333-8333-333333333333";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${a}'::uuid $$;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE documents(id uuid PRIMARY KEY,user_id uuid,storage_path text,deleted_at timestamptz,updated_at timestamptz,part_of uuid REFERENCES documents ON DELETE CASCADE,file_name text DEFAULT 'örnek.pdf');
    CREATE TABLE document_chunks(id int,document_id uuid REFERENCES documents(id) ON DELETE CASCADE);
    CREATE TABLE document_pages(id int,document_id uuid REFERENCES documents(id) ON DELETE CASCADE);
    CREATE TABLE exam_preps(id uuid PRIMARY KEY,document_id uuid REFERENCES documents(id) ON DELETE SET NULL,user_id uuid,
      title text,source_document_ids uuid[] DEFAULT '{}',visibility text DEFAULT 'private',is_public_cloneable boolean DEFAULT false,
      share_code text, forked_from uuid, cloned_from_prep_id uuid);
    CREATE TABLE exam_prep_pending_materials(prep_id uuid,document_id uuid);
    CREATE TABLE flashcard_reviews(exam_prep_id uuid);
    CREATE TABLE practice_exams(exam_prep_id uuid);
    CREATE TABLE storage.objects(id int,bucket_id text,name text);
    INSERT INTO profiles VALUES('${a}'),('${b}');
    ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
    ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
    ALTER TABLE document_pages ENABLE ROW LEVEL SECURITY;
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own ON documents TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
    CREATE POLICY own ON document_chunks TO authenticated USING(true);
    CREATE POLICY own ON document_pages TO authenticated USING(true);
    CREATE POLICY own ON storage.objects TO authenticated USING(true);
    GRANT USAGE ON SCHEMA public,auth,storage TO authenticated;
    GRANT ALL ON documents,document_chunks,document_pages,storage.objects TO authenticated;`);
  await db.exec(readFileSync("supabase/migrations/20260923120849_uat_document_deletion_queue.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261001220000_delete_exam_prep.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261228090000_document_trash.sql", "utf8"));
}, 30_000);
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE documents,document_chunks,document_pages,exam_preps,document_deletion_requests,
    document_trash,exam_prep_pending_materials,storage.objects,practice_exams;
    INSERT INTO documents(id,user_id,storage_path) VALUES('${doc}','${a}','${a}/${doc}/file.pdf');
    INSERT INTO documents(id,user_id,storage_path,part_of) VALUES('${part}','${a}','${a}/${doc}/file.pdf','${doc}');
    INSERT INTO exam_preps(id,document_id,user_id,title,source_document_ids) VALUES
      ('${one}','${doc}','${a}','Bir','{${doc}}'), ('${two}','${part}','${a}','İki','{${part},${doc}}');
    INSERT INTO practice_exams VALUES('${one}'),('${two}');
    INSERT INTO document_chunks VALUES(1,'${doc}'); INSERT INTO document_pages VALUES(1,'${doc}');
    INSERT INTO storage.objects VALUES(1,'documents','${a}/${doc}/file.pdf');`);
});
afterAll(() => db.close());

async function move(ids: string[] = [], user = a, id = doc) {
  const res = await db.query<{ ticket: string | null }>("SELECT trash_document($1,$2,$3::uuid[]) AS ticket", [user, id, `{${ids.join(",")}}`]);
  return res.rows[0].ticket;
}

async function resolve(action: string, ticket: string | null, user = a) {
  const result = await db.query<{ ok: boolean }>("SELECT resolve_document_trash($1,$2,$3,$4) AS ok", [user, doc, ticket, action]);
  return result.rows[0].ok;
}

describe("document deletion transaction", () => {
  it("retires the old endpoint, hides source and parts but keeps both plans, progress and file for 30 days", async () => {
    await db.exec("SET ROLE service_role");
    await expect(db.exec(`SELECT soft_delete_document('${a}','${doc}')`)).rejects.toThrow();
    const ticket = await move();
    expect(ticket).toBeTruthy();
    expect(await move()).toBe(ticket);
    expect(await resolve("expire",ticket)).toBe(false);
    await db.exec("RESET ROLE");
    expect((await db.query("SELECT * FROM document_deletion_requests")).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM document_trash WHERE expires_at>now()+interval '29 days'")).rows).toHaveLength(1);
    for (const table of ["exam_preps","practice_exams","documents"]) {
      expect((await db.query(`SELECT * FROM ${table}`)).rows).toHaveLength(2);
    }
    await db.exec("SET ROLE authenticated");
    for (const table of ["documents","document_chunks","document_pages","storage.objects"]) {
      expect((await db.query(`SELECT * FROM ${table}`)).rows).toHaveLength(0);
    }
    await expect(move()).rejects.toThrow();
    await expect(db.exec("DELETE FROM documents")).rejects.toThrow();
    await expect(db.exec("SELECT * FROM document_trash")).rejects.toThrow();
    await db.exec("RESET ROLE; UPDATE document_trash SET expires_at=now()+interval '1 day'");
    expect(await resolve("restore",ticket)).toBe(true);
    expect((await db.query("SELECT * FROM documents WHERE deleted_at IS NULL")).rows).toHaveLength(2);
    expect((await db.query("SELECT * FROM storage.objects")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM document_trash")).rows).toHaveLength(0);
  });

  it("rejects wrong owner, part-only, forged plan selection and stale purge tickets", async () => {
    expect(await move([],b)).toBeNull();
    expect(await move([],a,part)).toBeNull();
    expect(await move([b])).toBeNull();
    expect(await move([one,one])).toBeNull();
    expect((await db.query(`SELECT * FROM document_trash_impact('${b}','${doc}')`)).rows).toHaveLength(0);
    const first = await move();
    expect(await resolve("purge",first,b)).toBe(false);
    expect(await resolve("restore",first,b)).toBe(false);
    expect(await resolve("restore",first)).toBe(true);
    expect(await move()).not.toBe(first);
    expect(await resolve("purge",first)).toBe(false);
    expect((await db.query("SELECT * FROM document_deletion_requests")).rows).toHaveLength(0);
  });

  it("only purges explicitly selected private plans once, after expiry", async () => {
    const token = await move([one]);
    expect(token).toBeTruthy();
    expect((await db.query("SELECT * FROM exam_preps")).rows).toHaveLength(2);
    await db.exec("UPDATE document_trash SET expires_at=now()-interval '1 second'");
    expect(await resolve("restore",token)).toBe(false);
    expect(await resolve("expire",token)).toBe(true);
    expect(await resolve("expire",token)).toBe(false);
    expect((await db.query("SELECT * FROM document_deletion_requests")).rows).toHaveLength(1);
    expect((await db.query("SELECT id,document_id,source_document_ids FROM exam_preps")).rows)
      .toEqual([{ id: two, document_id: null, source_document_ids: [] }]);
    expect((await db.query("SELECT * FROM practice_exams")).rows).toEqual([{ exam_prep_id: two }]);
  });

  it("protects shared, cloned and multi-source plans both at selection time and at purge", async () => {
    await db.exec(`UPDATE exam_preps SET visibility='school' WHERE id='${one}';
      UPDATE exam_preps SET source_document_ids='{${b},${doc}}' WHERE id='${two}'`);
    expect(await move([one])).toBeNull();
    expect(await move([two])).toBeNull();
    await db.exec(`UPDATE exam_preps SET visibility='private' WHERE id='${one}'`);
    const token = await move([one]);
    await db.exec(`UPDATE exam_preps SET is_public_cloneable=true WHERE id='${one}'`);
    expect(await resolve("purge",token)).toBe(true);
    expect((await db.query("SELECT * FROM exam_preps")).rows).toHaveLength(2);
    expect((await db.query(`SELECT source_document_ids FROM exam_preps WHERE id='${two}'`)).rows)
      .toEqual([{ source_document_ids: [b] }]);
  });

  it("rolls back both the queue and plan changes when deletion fails", async () => {
    const token = await move([one]);
    await db.exec(`CREATE FUNCTION refuse_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'temporary failure'; END; $$;
      CREATE TRIGGER refuse BEFORE DELETE ON exam_preps FOR EACH ROW EXECUTE FUNCTION refuse_delete();`);
    await expect(resolve("purge",token)).rejects.toThrow();
    expect((await db.query("SELECT * FROM practice_exams")).rows).toHaveLength(2);
    expect((await db.query("SELECT * FROM document_deletion_requests")).rows).toHaveLength(0);
    expect(await resolve("restore",token)).toBe(true);
    await db.exec("DROP TRIGGER refuse ON exam_preps; DROP FUNCTION refuse_delete();");
  });

  it("keeps both plans when an administrator explicitly purges the file", async () => {
    await db.exec(`SELECT queue_document_purge_admin('${a}','${doc}')`);
    expect((await db.query("SELECT * FROM document_deletion_requests")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM exam_preps WHERE document_id IS NULL")).rows).toHaveLength(2);
  });
});
