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
    ${readFileSync("tests/fixtures/document-deletion-schema.sql", "utf8")}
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
    document_trash,exam_prep_pending_materials,storage.objects,practice_exams,practice_exam_attempts,
    exam_prep_nodes,exam_prep_node_attempts,exam_prep_topics,exam_prep_sessions,exam_prep_review_items,
    exam_prep_podcasts,board_lessons;
    INSERT INTO documents(id,user_id,storage_path) VALUES('${doc}','${a}','${a}/${doc}/file.pdf');
    INSERT INTO documents(id,user_id,storage_path,part_of) VALUES('${part}','${a}','${a}/${doc}/file.pdf','${doc}');
    INSERT INTO exam_preps(id,document_id,user_id,title,source_document_ids) VALUES
      ('${one}','${doc}','${a}','Bir','{${doc}}'), ('${two}','${part}','${a}','İki','{${part},${doc}}');
    INSERT INTO practice_exams(exam_prep_id) VALUES('${one}'),('${two}');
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
  it("rollback 18 preserves restore access until the bin is empty and reapplication restores only safe grants", async () => {
    const sections = readFileSync("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql", "utf8").split(/^-- ── /m);
    const rollback = sections.find(section => section.startsWith("18) 20261228090000_document_trash"))?.split("\n").slice(1).join("\n");
    if (!rollback?.trim()) throw new Error("Missing document trash rollback section 18");
    const grants = async () => (await db.query<{ allowed: boolean }>(`
      SELECT has_function_privilege('service_role', signature, 'EXECUTE') AS allowed
      FROM unnest(ARRAY[
        'public.document_trash_impact(uuid,uuid)', 'public.trash_document(uuid,uuid,uuid[])',
        'public.resolve_document_trash(uuid,uuid,uuid,text)', 'public.queue_document_purge_admin(uuid,uuid)',
        'public.soft_delete_document(uuid,uuid)', 'public.document_trash_prep_version(uuid)'
      ]) WITH ORDINALITY AS f(signature, position) ORDER BY position
    `)).rows.map(row => row.allowed);
    const contents = async () => (await db.query(`SELECT
      (SELECT jsonb_agg(to_jsonb(d) - 'updated_at' ORDER BY id) FROM documents d) AS documents,
      (SELECT jsonb_agg(p ORDER BY id) FROM exam_preps p) AS plans,
      (SELECT jsonb_agg(e ORDER BY id) FROM practice_exams e) AS exams,
      (SELECT jsonb_agg(o ORDER BY id) FROM storage.objects o) AS files,
      (SELECT count(*) FROM document_deletion_requests) AS queued`)).rows;
    const enabled = [true, true, true, true, false, false];
    await db.exec("BEGIN");
    try {
      const original = await contents();
      await db.exec("SET LOCAL ROLE service_role");
      const ticket = await move([one]);
      expect(ticket).toBeTruthy();
      await db.exec("RESET ROLE; SAVEPOINT before_rollback");
      await expect(db.exec(rollback)).rejects.toThrow("Çöp kutusu boş değil");
      await db.exec("ROLLBACK TO SAVEPOINT before_rollback");
      expect(await grants()).toEqual(enabled);
      await db.exec("SET LOCAL ROLE service_role");
      expect(await resolve("restore", ticket)).toBe(true);
      await db.exec("RESET ROLE");
      expect(await contents()).toEqual(original);
      await db.exec(rollback);
      expect(await grants()).toEqual(enabled.map(() => false));
      expect(await contents()).toEqual(original);
      await db.exec(readFileSync("supabase/migrations/20261228090000_document_trash.sql", "utf8"));
      expect(await grants()).toEqual(enabled);
      expect(await contents()).toEqual(original);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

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
    expect((await db.query("SELECT exam_prep_id FROM practice_exams")).rows).toEqual([{ exam_prep_id: two }]);
  });

  it("expires a PDF but protects work resumed on another device and only deletes the unchanged plan", async () => {
    const token = await move([one, two]);
    await db.exec(`INSERT INTO practice_exams(exam_prep_id) VALUES('${one}');
      UPDATE document_trash SET expires_at=now()-interval '1 second'`);
    expect(await resolve("expire", token)).toBe(true);
    expect((await db.query("SELECT id,document_id FROM exam_preps")).rows).toEqual([{ id: one, document_id: null }]);
    expect((await db.query("SELECT exam_prep_id FROM practice_exams")).rows).toEqual([{ exam_prep_id: one }, { exam_prep_id: one }]);
    expect((await db.query("SELECT document_id FROM document_deletion_requests")).rows).toEqual([{ document_id: doc }]);
  });

  it.each([
    "UPDATE practice_exam_attempts SET score=87",
    "UPDATE exam_prep_nodes SET status='done'",
    "UPDATE exam_prep_node_attempts SET payload='{\"step\":4}'",
    `INSERT INTO board_lessons VALUES(gen_random_uuid(),'${one}')`,
    "UPDATE document_trash SET prep_versions='{}'",
  ])("keeps changes and records without version evidence on explicit purge (%s)", async (change) => {
    await db.exec(`INSERT INTO practice_exam_attempts(exam_id) SELECT id FROM practice_exams WHERE exam_prep_id='${one}';
      INSERT INTO exam_prep_nodes(exam_prep_id,status) VALUES('${one}', 'ready');
      INSERT INTO exam_prep_node_attempts(exam_prep_id) VALUES('${one}')`);
    const token = await move([one]);
    await db.exec(change);
    expect(await resolve("purge", token)).toBe(true);
    expect((await db.query("SELECT * FROM exam_preps")).rows).toHaveLength(2);
    expect((await db.query("SELECT * FROM practice_exam_attempts")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM exam_prep_node_attempts")).rows).toHaveLength(1);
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

it.each([
  { scope: "yalnız dosya", selected: [], kept: [one, two], resumed: false },
  { scope: "dosya ve asıl belgeye bağlı plan", selected: [one], kept: [two], resumed: false },
  { scope: "dosya ve parçaya bağlı plan", selected: [two], kept: [one], resumed: false },
  { scope: "dosya ve iki plan", selected: [one, two], kept: [], resumed: false },
  { scope: "iki plan seçildi, ilkinde çalışmaya dönüldü", selected: [one, two], kept: [one], resumed: true },
])("9.7 · gün 29 geri alınır, gün 30 kesintisinde dosya ve işlem makbuzu birlikte yeniden denenir · K085 · $scope",
async ({ selected, kept, resumed }) => {
  const { createClient } = await import("@supabase/supabase-js");
  const { processPendingDocumentDeletions } = await import("@/lib/privacy/document-deletion");
  const path = a + "/" + doc + "/file.pdf";
  const bytes = readFileSync("public/ornek/fotosentez-ders-notu.pdf");
  const other = "77777777-7777-4777-8777-777777777777";
  const otherPath = b + "/" + other + "/file.pdf";
  const storage = new Map([[path, bytes], [otherPath, bytes]]);
  await db.exec(`INSERT INTO document_pages VALUES(2,'${part}');
    INSERT INTO document_chunks VALUES(2,'${part}');
    INSERT INTO practice_exam_attempts(exam_id,score) SELECT id,80 FROM practice_exams;
    INSERT INTO documents(id,user_id,storage_path) VALUES('${other}','${b}','${otherPath}');
    INSERT INTO storage.objects VALUES(2,'documents','${otherPath}')`);
  const otherTicket = await move([], b, other);
  expect(otherTicket).toBeTruthy();

  // Önceden okunmuş bir istemci önbelleği yerine her adımda RLS ile yeniden oku.
  const visible = async () => {
    await db.exec("SET ROLE authenticated");
    try {
      return {
        documents: (await db.query("SELECT id,part_of FROM documents ORDER BY id")).rows,
        pages: (await db.query("SELECT document_id FROM document_pages ORDER BY id")).rows,
        chunks: (await db.query("SELECT document_id FROM document_chunks ORDER BY id")).rows,
        objects: (await db.query("SELECT name FROM storage.objects")).rows,
      };
    } finally {
      await db.exec("RESET ROLE");
    }
  };
  const active = {
    documents: [{id:doc,part_of:null}, {id:part,part_of:doc}],
    pages: [{document_id:doc}, {document_id:part}],
    chunks: [{document_id:doc}, {document_id:part}],
    objects: [{name:path}],
  };
  const hidden = { documents: [], pages: [], chunks: [], objects: [] };
  const plans = async () => (await db.query(`SELECT p.id,p.document_id,p.source_document_ids,a.score
    FROM exam_preps p JOIN practice_exams e ON e.exam_prep_id=p.id
    JOIN practice_exam_attempts a ON a.exam_id=e.id ORDER BY p.id`)).rows;
  const before = [
    {id:one,document_id:doc,source_document_ids:[doc],score:80},
    {id:two,document_id:part,source_document_ids:[part,doc],score:80},
  ];
  expect(await visible()).toEqual(active);
  expect(await plans()).toEqual(before);
  let removals = 0;
  // PostgREST ve Storage ağı taklit. Bilet, belge zinciri ve makbuz aynı SQL veritabanında.
  const service = createClient("http://127.0.0.1:3177","local-test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, options) => {
      const url = new URL(String(input));
      const method = options?.method ?? "GET";
      const body = options?.body ? JSON.parse(String(options.body)) : {};
      const query = url.searchParams;
      const table = url.pathname.split("/").at(-1);
      if (url.pathname === "/storage/v1/object/documents" && method === "DELETE") {
        expect(body.prefixes).toEqual([path]);
        if (++removals === 1) return Response.json({message:"storage unavailable"},{status:503});
        expect(storage.delete(path)).toBe(true);
        await db.query("DELETE FROM storage.objects WHERE bucket_id='documents' AND name=$1",[path]);
        return Response.json([{name:path}]);
      }
      if (table === "resolve_document_trash" && method === "POST") {
        expect(body).toMatchObject({p_document_id:doc,p_user_id:a,p_action:"expire"});
        return Response.json(await resolve(body.p_action,body.p_ticket,body.p_user_id));
      }
      if (table === "document_trash" && method === "GET") {
        expect(query.has("expires_at")).toBe(true);
        return Response.json((await db.query("SELECT * FROM document_trash WHERE expires_at<=now()")).rows);
      }
      if (table === "document_deletion_requests") {
        if (method === "GET") {
          expect(query.get("processed_at")).toBe("is.null");
          if (query.has("document_id")) {
            expect(query.get("document_id")).toBe("eq."+doc);
            expect(query.get("user_id")).toBe("eq."+a);
          }
          return Response.json((await db.query("SELECT * FROM document_deletion_requests WHERE processed_at IS NULL")).rows);
        }
        if (method === "PATCH") {
          expect(query.get("document_id")).toBe("eq."+doc);
          expect(query.get("user_id")).toBe("eq."+a);
          return Response.json((await db.query(`UPDATE document_deletion_requests SET last_error=$1,processed_at=$2
            WHERE document_id=$3 AND user_id=$4 RETURNING document_id`,[body.last_error,body.processed_at ?? null,doc,a])).rows);
        }
      }
      if (table === "documents") {
        if (query.has("storage_path")) {
          expect(query.get("storage_path")).toBe("eq."+path);
          expect(query.get("id")).toBe("neq."+doc);
          return Response.json((await db.query("SELECT * FROM documents WHERE storage_path=$1 AND id<>$2",[path,doc])).rows);
        }
        expect(query.get("id")).toBe("eq."+doc);
        expect(query.get("user_id")).toBe("eq."+a);
        if (method === "GET") return Response.json((await db.query("SELECT * FROM documents WHERE id=$1 AND user_id=$2",[doc,a])).rows);
        if (method === "DELETE") {
          expect(query.get("deleted_at")).toBe("not.is.null");
          return Response.json((await db.query("DELETE FROM documents WHERE id=$1 AND user_id=$2 AND deleted_at IS NOT NULL RETURNING id",[doc,a])).rows);
        }
      }
      throw new Error(method+" "+url.pathname);
    } },
  });
  const processQueue = () => processPendingDocumentDeletions(service);
  const old = await move(selected);
  expect(old).toBeTruthy();
  await db.query("UPDATE document_trash SET expires_at=expires_at-interval '696 hours' WHERE ticket=$1",[old]);
  expect(await processQueue()).toBe(0);
  expect(removals).toBe(0);
  expect(await visible()).toEqual(hidden);
  expect(await plans()).toEqual(before);
  expect(await resolve("restore",old,b)).toBe(false);
  expect(await resolve("restore",old)).toBe(true);
  expect(await visible()).toEqual(active);
  expect(storage.get(path)).toEqual(bytes);
  expect(await plans()).toEqual(before);

  const next = await move(selected);
  expect(next).toBeTruthy();
  expect(next).not.toBe(old);
  expect(await resolve("purge",old)).toBe(false);
  expect(await resolve("purge",next,b)).toBe(false);
  if (resumed) {
    await db.query(`UPDATE practice_exam_attempts SET score=95 WHERE exam_id IN
      (SELECT id FROM practice_exams WHERE exam_prep_id=$1)`,[one]);
  }
  await db.query("UPDATE document_trash SET expires_at=expires_at-interval '720 hours' WHERE ticket=$1",[next]);
  expect(await processQueue()).toBe(0);
  expect(removals).toBe(1);
  expect(await visible()).toEqual(hidden);
  expect(storage.has(path)).toBe(true);
  expect(await resolve("restore",next)).toBe(false);
  expect((await db.query("SELECT processed_at,last_error FROM document_deletion_requests")).rows)
    .toEqual([{processed_at:null,last_error:"storage_remove"}]);
  const after = kept.map(id => ({id,document_id:null,source_document_ids:[],score:resumed ? 95 : 80}));
  expect(await plans()).toEqual(after);
  expect(await processQueue()).toBe(1);
  expect(await processQueue()).toBe(0);
  expect(removals).toBe(2);
  expect([...storage.keys()]).toEqual([otherPath]);
  expect((await db.query("SELECT document_id,user_id FROM document_deletion_requests WHERE processed_at IS NOT NULL AND last_error IS NULL")).rows)
    .toEqual([{document_id:doc,user_id:a}]);
  expect((await db.query("SELECT id,user_id FROM documents")).rows).toEqual([{id:other,user_id:b}]);
  expect((await db.query("SELECT document_id,ticket FROM document_trash")).rows).toEqual([{document_id:other,ticket:otherTicket}]);
  expect((await db.query("SELECT name FROM storage.objects")).rows).toEqual([{name:otherPath}]);
  for (const table of ["document_pages","document_chunks"]) {
    expect((await db.query("SELECT * FROM "+table)).rows).toHaveLength(0);
  }
  expect(await plans()).toEqual(after);
  for (const table of ["exam_preps","practice_exams","practice_exam_attempts"]) {
    expect((await db.query("SELECT * FROM "+table)).rows).toHaveLength(kept.length);
  }
  // Diğer öğrencinin süresi dolmamış belgesi kendi biletiyle hâlâ geri alınabilir.
  await expect(db.query("SELECT resolve_document_trash($1,$2,$3,'restore') AS ok",[b,other,otherTicket]))
    .resolves.toMatchObject({rows:[{ok:true}]});
  expect(await visible()).toEqual(hidden);
},30_000);
