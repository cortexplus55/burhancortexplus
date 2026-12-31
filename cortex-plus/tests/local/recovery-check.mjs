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
const removed = owner + "/removed.pdf";
const otherPath = other + "/lesson.pdf";
const pdf = await readFile("public/ornek/fotosentez-ders-notu.pdf");
const source = new Map([[path, pdf], [removed, pdf], [otherPath, pdf]]);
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
        if (!prefix && !rows.some(row => row.name === dir)) rows.push({ name: dir, id: null });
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
  // Bu üç sütun yalnız senaryo verisi. Üretim cüzdanı ve ders şeması ayrıca sınanır.
  await db.exec(`CREATE TABLE drill_progress(user_id uuid PRIMARY KEY, balance int, notebook_version int, step text);
    ALTER TABLE drill_progress ENABLE ROW LEVEL SECURITY;
    CREATE POLICY drill_own ON drill_progress FOR SELECT USING(user_id=auth.uid());
    GRANT SELECT ON drill_progress TO authenticated;`);
  for (const [id, balance, version, step] of [[owner, 314, 1, "örnek"], [other, 628, 2, "yanlış"]]) {
    await db.query("INSERT INTO profiles VALUES ($1)", [id]);
    await db.query("INSERT INTO drill_progress VALUES ($1,$2,$3,$4)", [id,balance,version,step]);
  }
  for (const [id, name] of [[owner, path], [owner, removed], [other, otherPath]]) {
    await db.query(`WITH d AS (
        INSERT INTO documents(user_id, file_name, storage_path, mime_type, size_bytes, deleted_at)
        VALUES ($1, 'lesson.pdf', $2, 'application/pdf', $3, CASE WHEN $4 THEN now() END) RETURNING id
      ) INSERT INTO document_pages(document_id, page_number) SELECT id, 1 FROM d`, [id, name, pdf.length, false]);
  }
}

async function verify(db, afterRemoval) {
  const rows = async sql => (await db.query(sql)).rows;
  assert.equal((await rows("SELECT id FROM documents")).length, 3);
  assert.deepEqual(await rows(`SELECT has_table_privilege('anon','documents','SELECT') AS anon,
    has_table_privilege('authenticated','documents','DELETE') AS del`), [{ anon: false, del: false }]);
  for (const id of [owner, other]) {
    await db.exec("SET ROLE authenticated");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
    const visible = id === other ? [otherPath] : afterRemoval ? [path] : [path, removed];
    assert.deepEqual(await rows("SELECT storage_path FROM documents ORDER BY storage_path"), visible.map(storage_path => ({storage_path})));
    assert.deepEqual(await rows("SELECT page_number FROM document_pages"), visible.map(() => ({ page_number: 1 })));
    assert.deepEqual(await rows("SELECT balance,notebook_version,step FROM drill_progress"),
      [id === owner ? {balance:314,notebook_version:1,step:"örnek"} : {balance:628,notebook_version:2,step:"yanlış"}]);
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
  assert.equal((await yedekle({ ...src, simdi: () => "2026-12-01T00:00:00Z" })).indirilen, 3);
  const manifest = "documents.manifest.json";
  const before = await readFile(join(src.hedef, manifest), "utf8");
  // İlk yedek üç PDF'yi de içerir. Sonradan yalnız A'nın ikinci belgesi silinir.
  source.delete(removed);
  assert.equal((await yedekle({ ...src, simdi: () => "2026-12-02T00:00:00Z" })).silinmis, 1);
  assert.deepEqual((await dogrula({ ...src, canli: true })).sorun, []);
  const content = JSON.stringify({
    dump: dump.toString("base64"),
    before,
    latest: await readFile(join(src.hedef, manifest), "utf8"),
    files: await Promise.all([path, removed, otherPath].map(async name =>
      [name, await readFile(join(src.hedef, kova, name), "base64")]))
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
  // İzole hedefte güncel silme izleri uygulanana kadar oturuma açılmıyor.
  const latest = JSON.parse(data.latest);
  assert.equal(latest.files.filter(row => row.removedAt).length, 1);
  for (const row of latest.files.filter(row => row.removedAt)) {
    const result = await db.query("UPDATE documents SET deleted_at=$1 WHERE user_id=$2 AND storage_path=$3 RETURNING id",
      [row.removedAt, row.path.split("/")[0], row.path]);
    assert.equal(result.rows.length, 1);
  }
  await verify(db, true);
  const dest = { ...endpoint, hedef: join(tmp, "new"), guncel: join(tmp, "last") };
  await mkdir(dest.guncel, { recursive: true });
  await writeFile(join(dest.guncel, manifest), data.latest);
  for (const id of [owner, other]) await mkdir(join(dest.hedef, kova, id), { recursive: true });
  await writeFile(join(dest.hedef, manifest), data.before);
  for (const [name, body] of data.files) await writeFile(join(dest.hedef, kova, name), Buffer.from(body, "base64"));
  globalThis.fetch = storage(replica);
  assert.equal((await geriYukle({ ...dest, kullanici: owner })).yuklenen, 1);
  assert.deepEqual(replica, new Map([[path, pdf]]));
  assert.equal((await geriYukle({ ...dest, kullanici: other })).yuklenen, 1);
  await assert.rejects(geriYukle({ ...dest, kullanici: owner }), /409/);
  assert.deepEqual(replica, new Map([[path, pdf], [otherPath, pdf]]));
  assert.equal(replica.has(removed), false);
  // Son listeyle hem yerel baytları hem de hedefteki nesneleri karşılaştır.
  await writeFile(join(dest.hedef, manifest), data.latest);
  assert.deepEqual((await dogrula({ ...dest, canli: true })).sorun, []);
  console.log("PASS PGlite snapshot, two accounts, deletion after backup, ACL, synthetic progress, damaged copy refused, exact PDFs, no overwrite",
    { pdfBytes: pdf.length, encryptedBytes: bytes.length, restoreMs: Math.round(performance.now()-restore),
      totalMs: Math.round(performance.now()-start) });
} finally {
  globalThis.fetch = originalFetch;
  key.fill(0);
  await db?.close();
  for (const dir of [tmp, vault]) await rm(dir, { recursive: true, force: true });
}
