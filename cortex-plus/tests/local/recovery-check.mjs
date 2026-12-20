// Offline rehearsal only. No credentials, production snapshot, SQL migrations
// or network. This exercises a PostgreSQL data directory, NOT pg_restore.
import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { yedekle, dogrula, geriYukle } from "../../scripts/dosya-yedegi.mjs";

const owner = randomUUID();
const other = randomUUID();
const path = owner + "/lesson.pdf";
const removed = other + "/removed.pdf";
const pdf = await readFile("public/ornek/fotosentez-ders-notu.pdf");
const source = new Map([[path, pdf], [removed, pdf]]);
const replica = new Map();
const kova = "documents";
const endpoint = { adres: "http://127.0.0.1:1", anahtar: "local-only", kova };

// An empty destination rejects overwrites. The real backup functions process
// paths, removal markers, hashes, manifests and transfer bodies.
function storage(bucket) {
  return async (url, options) => {
    const root = endpoint.adres + "/storage/v1/object/";
    assert.ok(url.startsWith(root));
    if (url === root + "list/documents") {
      const { prefix } = JSON.parse(options.body);
      const rows = [];
      for (const [key, data] of bucket) {
        const [dir, name] = key.split("/");
        if (!prefix) rows.push({ name: dir, id: null });
        else if (prefix === dir) rows.push({ name, id: key, updated_at: "2026-01-01",
          metadata: { size: data.length, mimetype: "application/pdf" } });
      }
      return Response.json(rows);
    }
    assert.ok(url.startsWith(root + "documents/"));
    const key = url.slice((root + "documents/").length);
    if (options.method === "POST") {
      assert.equal(bucket, replica);
      assert.equal(options.headers["x-upsert"], "false");
      if (bucket.has(key)) return new Response(null, { status: 409 });
      bucket.set(key, Buffer.from(options.body));
      return Response.json({});
    }
    assert.ok(bucket.has(key));
    return new Response(bucket.get(key));
  };
}

// Reuse only the two table definitions and their named policies. Minimal auth
// stand-in and grants are explicit. No implicit claim to reproduce hosted ACLs.
async function seed(db) {
  const ddl = async name => readFile("supabase/migrations/" + name + ".sql", "utf8");
  const init = await ddl("20250825120000_init");
  const rag = await ddl("20250825120200_rag_and_policies");
  const deletion = await ddl("20260923120849_uat_document_deletion_queue");
  const sql = (file, prefix) => {
    const start = file.indexOf(prefix);
    assert.ok(start >= 0, prefix);
    const end = file.indexOf(";", start);
    assert.ok(end > start);
    return file.slice(start, end + 1);
  };
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY);
    ${sql(init, "CREATE TABLE public.documents (")}
    ${sql(init, "CREATE TABLE public.document_pages (")}
    ${sql(init, "ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY")}
    ${sql(rag, "ALTER TABLE public.document_pages ENABLE ROW LEVEL SECURITY")}
    ${sql(init, "CREATE POLICY docs_own ON ")}
    ${sql(rag, "CREATE POLICY doc_pages_own ON ")}
    ${sql(deletion, "CREATE POLICY document_not_deleted ON ")}
    ${sql(deletion, "CREATE POLICY document_source_not_deleted ON public.document_pages ")}
    GRANT SELECT ON public.documents, public.document_pages TO authenticated;
  `);
  for (const [id, name, gone] of [[owner, path, false], [other, removed, true]]) {
    await db.query("INSERT INTO profiles VALUES ($1)", [id]);
    await db.query(`WITH d AS (
        INSERT INTO documents(user_id, file_name, storage_path, mime_type, size_bytes, deleted_at)
        VALUES ($1, 'lesson.pdf', $2, 'application/pdf', $3, CASE WHEN $4 THEN now() END) RETURNING id
      ) INSERT INTO document_pages(document_id, page_number) SELECT id, 1 FROM d`, [id, name, pdf.length, gone]);
  }
}

async function verify(db) {
  const rows = async sql => (await db.query(sql)).rows;
  assert.equal((await rows("SELECT id FROM documents")).length, 2);
  assert.deepEqual(await rows(`SELECT has_table_privilege('anon','documents','SELECT') AS anon,
    has_table_privilege('authenticated','documents','DELETE') AS del`), [{ anon: false, del: false }]);
  for (const id of [owner, other]) {
    await db.exec("SET ROLE authenticated");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
    assert.deepEqual(await rows("SELECT storage_path FROM documents"), id === owner ? [{ storage_path: path }] : []);
    assert.deepEqual(await rows("SELECT page_number FROM document_pages"), id === owner ? [{ page_number: 1 }] : []);
    await db.exec("RESET ROLE");
  }
}

const start = performance.now();
const tmp = await mkdtemp(join(tmpdir(), "cp-drill-"));
const vault = await mkdtemp(join(tmpdir(), "cp-sealed-"));
const originalFetch = globalThis.fetch;
const key = randomBytes(32);
const nonce = randomBytes(12);
let db;
try {
  db = new PGlite();
  await seed(db);
  await verify(db);
  const dump = Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer());
  await db.close();
  db = null;
  globalThis.fetch = storage(source);
  const src = { ...endpoint, hedef: join(tmp, "source") };
  assert.equal((await yedekle(src)).indirilen, 2);
  source.delete(removed);
  assert.equal((await yedekle(src)).silinmis, 1);
  assert.deepEqual((await dogrula({ ...src, canli: true })).sorun, []);
  const manifest = "documents.manifest.json";
  const content = JSON.stringify({
    dump: dump.toString("base64"),
    manifest: await readFile(join(src.hedef, manifest), "utf8"),
    doc: await readFile(join(src.hedef, kova, path), "base64")
  });
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const sealed = Buffer.concat([cipher.update(content), cipher.final(), cipher.getAuthTag()]);
  const copy = join(vault, "snapshot.bin");
  await writeFile(copy, Buffer.concat([nonce, sealed]), { mode: 0o600 });
  await rm(src.hedef, { recursive: true });
  source.clear();
  const unpack = bytes => {
    const reader = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
    reader.setAuthTag(bytes.subarray(-16));
    return JSON.parse(Buffer.concat([reader.update(bytes.subarray(12, -16)), reader.final()]).toString());
  };
  const restore = performance.now();
  const bytes = await readFile(copy);
  const damaged = Buffer.from(bytes);
  damaged[24] ^= 1;
  assert.throws(() => unpack(damaged));
  const data = unpack(bytes);
  globalThis.fetch = originalFetch;
  db = new PGlite({ loadDataDir: new Blob([Buffer.from(data.dump, "base64")]) });
  await verify(db);
  const dest = { ...endpoint, hedef: join(tmp, "new") };
  await mkdir(join(dest.hedef, kova, owner), { recursive: true });
  await writeFile(join(dest.hedef, manifest), data.manifest);
  await writeFile(join(dest.hedef, kova, path), Buffer.from(data.doc, "base64"));
  globalThis.fetch = storage(replica);
  assert.equal((await geriYukle(dest)).yuklenen, 1);
  assert.deepEqual((await dogrula({ ...dest, canli: true })).sorun, []);
  assert.deepEqual(replica, new Map([[path, pdf]]));
  await assert.rejects(geriYukle(dest), /409/);
  assert.equal(replica.size, 1);
  console.log("PASS PGlite snapshot, owner/other, deleted, ACL, damaged copy refused, exact PDF, no overwrite",
    { pdfBytes: pdf.length, encryptedBytes: bytes.length, restoreMs: Math.round(performance.now()-restore),
      totalMs: Math.round(performance.now()-start) });
} finally {
  globalThis.fetch = originalFetch;
  key.fill(0);
  await db?.close();
  for (const dir of [tmp, vault]) await rm(dir, { recursive: true, force: true });
}
