// Kapsamı iki yerel PostgreSQL + Storage API ile sınırlı geri yükleme provası.
// Üretim adresi, dosya yolu, anahtar veya harici Docker sunucusu kabul edilmez.
// Çalıştırma adımları docs/kabul/2026-12-28/aday.md içinde.
import { execFileSync } from "node:child_process";
import { randomBytes, createHmac, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
assert.equal(process.argv.length, 2);
const id = "cpqa-" + randomUUID().slice(0, 12);
const network = id + "-net";
const docker = (args, input, env = {}) =>
  execFileSync("docker", ["--host", "unix:///var/run/docker.sock", ...args], {
    input,
    env: { PATH: process.env.PATH, ...env },
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 8388608,
    timeout: 120000,
  });
const sql = (name, input) =>
  docker(["exec", "-i", name, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"], input)
    .toString()
    .trim();
const launched = [];
const start = (name, image, env, args = []) => {
  const result = docker(
    [
      "run",
      "-d",
      "--pull=never",
      "--name",
      name,
      "--network",
      network,
      "--security-opt=no-new-privileges",
      ...Object.keys(env).flatMap((key) => ["-e", key]),
      ...args,
      image,
    ],
    undefined,
    env,
  );
  launched.push(result.toString().trim());
};
const read = (file) => readFileSync("supabase/migrations/" + file + ".sql", "utf8");

const key = () => randomBytes(32).toString("hex");
const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
function token(secret, role, sub) {
  const text = [
    enc({ typ: "JWT", alg: "HS256" }),
    enc({ role, sub, iss: "supabase", exp: Math.floor(Date.now() / 1000) + 900 }),
  ].join(".");
  return text + "." + createHmac("sha256", secret).update(text).digest("base64url");
}
const owner = randomUUID(),
  second = randomUUID();
const localAuth = `
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid primary key);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
    $$;
`;
async function startStore(suffix) {
  const pg = id + "-pg-" + suffix,
    api = id + "-api-" + suffix;
  const password = key(),
    secret = key();
  start(pg, PG, { POSTGRES_PASSWORD: password });
  let available = false;
  for (let i = 0; i < 40; i++) {
    try {
      docker(["exec", pg, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
      available = true;
      break;
    } catch {}
    await delay(500);
  }
  assert.ok(available, "Local PostgreSQL did not start");
  sql(
    pg,
    `
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE ROLE supabase_admin NOLOGIN;
    CREATE ROLE supabase_storage_admin LOGIN PASSWORD '${password}' CREATEROLE;
    GRANT anon,authenticated,service_role TO supabase_storage_admin;
    CREATE SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
    ${localAuth}
    GRANT USAGE ON SCHEMA public, auth, extensions TO authenticated, anon, service_role, supabase_storage_admin;
    GRANT REFERENCES ON auth.users TO supabase_storage_admin;
    CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
    ALTER ROLE supabase_storage_admin SET search_path=storage,public,extensions;
  `,
  );
  const service = token(secret, "service_role");
  start(api, STORAGE, {
    ANON_KEY: token(secret, "anon"),
    SERVICE_KEY: service,
    AUTH_JWT_SECRET: secret,
    DATABASE_URL: "postgres://supabase_storage_admin:" + password + "@" + pg + ":5432/postgres",
    STORAGE_PUBLIC_URL: "http://" + api + ":5000",
    STORAGE_BACKEND: "file",
    FILE_STORAGE_BACKEND_PATH: "/var/lib/storage",
    TENANT_ID: "local",
    GLOBAL_S3_BUCKET: "test",
    REGION: "local",
    FILE_SIZE_LIMIT: "15728640",
    ENABLE_IMAGE_TRANSFORMATION: "false",
    POSTGREST_URL: "http://127.0.0.1:5998",
  });
  let ready = false;
  for (let i = 0; i < 35; i++) {
    if (docker(["inspect", "--format", "{{.State.Running}}", api]).toString().trim() !== "true") break;
    try {
      docker(["exec", api, "node", "-e", 'fetch("http://localhost:5000/status").then(r=>process.exit(r.ok?0:1))']);
      ready = true;
      break;
    } catch {}
    await delay(450);
  }
  if (!ready) {
    const logs = docker(["logs", "--tail=8", api])
      .toString()
      .replaceAll(password, "redacted")
      .replaceAll(secret, "redacted")
      .replace(/eyJ[\w.-]+/g, "redacted");
    console.log(logs.slice(-1200));
    throw Error("storage-start");
  }
  console.log("READY", suffix);
  return {
    pg,
    api,
    service,
    owner: token(secret, "authenticated", owner),
    second: token(secret, "authenticated", second),
  };
}
const PG = "postgres@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325",
  STORAGE = "supabase/storage-api@sha256:7f7f2b14b0e47b30fecc79fc46603f56d411c930a474109429c68b7da5ed4ba4";
const keep = randomUUID(),
  discard = randomUUID(),
  untouched = randomUUID();
function prepare(store) {
  // Share only the minimal table definitions with the SQL-only unit test.
  // Never use its stub storage.objects or permissive test policies.
  const tables = readFileSync("tests/fixtures/document-deletion-schema.sql", "utf8");
  sql(
    store.pg,
    `
    ${tables}
    INSERT INTO profiles VALUES ('${owner}'), ('${second}');
    INSERT INTO auth.users VALUES ('${owner}'), ('${second}');
    ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
    ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
    ALTER TABLE document_pages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own ON documents TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
    GRANT SELECT ON documents TO authenticated;
    GRANT USAGE ON SCHEMA storage TO authenticated,anon,service_role;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,service_role;
    GRANT SELECT ON storage.buckets TO service_role;
    ${read("20260905120000_mistake_notebook")}
    GRANT SELECT ON mistake_entries TO authenticated;
    ${read("20250825120100_storage")}
    ${read("20260923120849_uat_document_deletion_queue")}
    ${read("20261001220000_delete_exam_prep")}
    ${read("20261228090000_document_trash")}
  `,
  );
  assert.equal(sql(store.pg, "SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass"), "t");
  assert.equal(sql(store.pg, "SELECT public FROM storage.buckets WHERE id='documents'"), "f");
}
const docValue = (doc, user) => `('${doc}','${user}','${user}/${doc}/file.pdf')`;
async function run() {
  const source = await startStore("source");
  prepare(source);
  const dest = await startStore("dest");
  prepare(dest);
  sql(
    source.pg,
    `INSERT INTO documents(id,user_id,storage_path) VALUES ${docValue(keep, owner)},${docValue(discard, owner)},${docValue(untouched, second)};`,
  );
  sql(dest.pg, `INSERT INTO documents(id,user_id,storage_path) VALUES ${docValue(untouched, second)};`);
  const phase = (phase) => {
    const config = {
      module: readFileSync("scripts/dosya-yedegi.mjs").toString("base64"),
      pdf: readFileSync("public/ornek/fotosentez-ders-notu.pdf").toString("base64"),
      source,
      dest,
      phase,
      owner,
      second,
      keep,
      discard,
      untouched,
    };
    const input =
      readFileSync("tests/local/storage-recovery-client.mjs", "utf8") +
      "\ntry { await runClient(" +
      JSON.stringify(config) +
      "); } catch(e) { console.log(e.message?.slice(0,180)); process.exitCode=1; }";
    try {
      console.log(docker(["exec", "-i", source.api, "node", "--input-type=module"], input).toString().trim());
    } catch (e) {
      console.log(
        "Failed in",
        phase,
        e.stdout
          ?.toString()
          .replace(/eyJ[\w.-]+/g, "redacted")
          .slice(0, 188),
      );
      throw e;
    }
  };
  const note = (user, text) => `INSERT INTO mistake_entries(user_id,source,source_question_id,question_text)
    VALUES('${user}','quiz',gen_random_uuid(),'${text}');`;
  sql(source.pg, note(owner, "yedek sürümü") + note(second, "ikincinin eski kaydı"));
  sql(dest.pg, note(second, "ikinci kullanıcı güncel"));
  phase("backup");
  const root = source.pg;
  const snapshot = docker([
    "exec",
    root,
    "pg_dump",
    "-U",
    "postgres",
    "-Fc",
    "-t",
    "public.documents",
    "-t",
    "public.mistake_entries",
    "-t",
    "public.profiles",
    "postgres",
  ]);
  sql(root, `UPDATE mistake_entries SET question_text='sonradan değişen' WHERE user_id='${owner}'`);
  sql(dest.pg, "CREATE DATABASE snapshot;");
  docker(["exec", "-i", dest.pg, "psql", "-U", "postgres", "-d", "snapshot", "-v", "ON_ERROR_STOP=1"], localAuth);
  docker(
    [
      "exec",
      "-i",
      dest.pg,
      "pg_restore",
      "-U",
      "postgres",
      "--no-acl",
      "--no-owner",
      "--exit-on-error",
      "-d",
      "snapshot",
    ],
    snapshot,
  );
  const trash = () => sql(root, `SELECT trash_document('${owner}','${discard}','{}'::uuid[]);`);
  const act = (id, action) =>
    sql(root, `SELECT resolve_document_trash('${owner}','${discard}','${id}','${action}');`);
  const old = trash();
  phase("trash");
  sql(root, "UPDATE document_trash SET expires_at=expires_at-interval '696 hours';");
  assert.equal(act(old, "restore"), "t");
  phase("day29");
  const next = trash();
  assert.notEqual(next, old);
  sql(root, "UPDATE document_trash SET expires_at=expires_at-interval '720 hours';");
  assert.equal(act(next, "expire"), "t");
  assert.equal(act(next, "restore"), "f");
  assert.equal(sql(root, "SELECT document_id FROM document_deletion_requests WHERE processed_at IS NULL"), discard);
  phase("expire");
  // Only import still-active rows belonging to this owner into the clean target.
  const active = sql(root, `SELECT id FROM documents WHERE user_id='${owner}' AND deleted_at IS NULL`);
  assert.equal(active, keep);
  const rows = docker([
    "exec",
    dest.pg,
    "psql",
    "-U",
    "postgres",
    "-qAt",
    "-d",
    "snapshot",
    "-c",
    `COPY (SELECT * FROM documents WHERE user_id='${owner}' AND id='${active}') TO STDOUT`,
  ]);
  docker(
    ["exec", "-i", dest.pg, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", "COPY documents FROM STDIN"],
    rows,
  );
  assert.equal(sql(dest.pg, `SELECT id FROM documents WHERE user_id='${second}'`), untouched);
  assert.equal(sql(dest.pg, `SELECT id FROM documents WHERE user_id='${owner}'`), keep);
  const notes = docker([
    "exec",
    dest.pg,
    "psql",
    "-U",
    "postgres",
    "-qAt",
    "-d",
    "snapshot",
    "-c",
    `COPY (SELECT * FROM mistake_entries WHERE user_id='${owner}') TO STDOUT`,
  ]);
  docker(
    [
      "exec",
      "-i",
      dest.pg,
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      "COPY mistake_entries FROM STDIN",
    ],
    notes,
  );
  const asUser = (user) =>
    sql(
      dest.pg,
      `SET ROLE authenticated; SET request.jwt.claim.sub='${user}'; SELECT question_text FROM mistake_entries;`,
    );
  assert.equal(asUser(owner), "yedek sürümü");
  assert.equal(asUser(second), "ikinci kullanıcı güncel");
  console.log("PASS pg_dump/pg_restore of prior mistake notebook and own rows only");
  phase("restore");
}
// These images must already be present. A test never pulls credentials or images.
for (const image of [PG, STORAGE]) docker(["image", "inspect", "--format", "{{.Id}}", image]);
docker(["network", "create", "--internal", network]);
try {
  await run();
} catch (e) {
  process.exitCode = 1;
  console.log(
    e.stderr
      ?.toString()
      .replace(/[a-f0-9]{64}|eyJ[\w.-]+/gi, "redacted")
      .slice(-700) || e.message?.slice(0, 124),
  );
} finally {
  for (const container of launched.reverse()) {
    assert.match(container, /^[a-f0-9]{64}$/);
    try {
      docker(["rm", "-fv", container]);
    } catch {
      process.exitCode = 1;
      console.error("Local container cleanup failed", container);
    }
  }
  docker(["network", "rm", network]);
}
