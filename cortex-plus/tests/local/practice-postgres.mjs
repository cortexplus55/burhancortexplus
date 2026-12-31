// Disposable loopback only, random port and per-run SCRAM secret. Never consume PG*, a connection URL, a .env or an external cluster.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";

const read = (file) => readFileSync("supabase/" + file, "utf8");
export const migration = readFileSync("docs/review/sql/20261218203442_lesson_practice_turns.sql", "utf8");
export const rollback = readFileSync("docs/review/sql/20261218203442_lesson_practice_turns_geri_al.sql", "utf8");

// Use the actual base table definitions and the subset of later columns touched by the RPC.
// This is not a Supabase Auth emulator or a complete replay of all project migrations.
export function parentTables() {
  const source = ["20250825120000_init", "20260830120000_plus_parity_exam_flow",
    "20260830220000_exam_prep_activity_path"].map((file) => read("migrations/" + file + ".sql")).join("\n");
  const names = ["profiles", "documents", "document_pages", "exam_preps", "exam_prep_topics", "exam_prep_nodes", "exam_prep_node_attempts"];
  const definitions = names.map((name) => {
    const sql = source.match(new RegExp("CREATE TABLE (?:IF NOT EXISTS )?public\\." + name + " \\([\\s\\S]*?\\n\\);"));
    assert.ok(sql, name);
    return sql[0];
  });
  return [
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
    "CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);",
    ...definitions,
    "ALTER TABLE document_pages ADD COLUMN clean_text text, ADD COLUMN extraction_ok boolean NOT NULL DEFAULT true;",
    "ALTER TABLE exam_preps ADD COLUMN active_topic_id uuid REFERENCES exam_prep_topics(id) ON DELETE SET NULL," +
    " ADD COLUMN document_id uuid REFERENCES documents(id) ON DELETE SET NULL, ADD COLUMN source_document_ids uuid[] NOT NULL DEFAULT '{}';",
    "ALTER TABLE exam_prep_topics ADD COLUMN source_refs jsonb NOT NULL DEFAULT '[]', ADD COLUMN document_topic_node_id uuid;",
    "ALTER TABLE exam_prep_nodes ADD COLUMN session_meta jsonb NOT NULL DEFAULT '{}';",
    "ALTER TABLE exam_prep_node_attempts ADD COLUMN generation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()," +
    " ADD COLUMN content_version integer NOT NULL DEFAULT 1, ADD COLUMN complete_request_id text;",
    "GRANT SELECT, UPDATE ON ALL TABLES IN SCHEMA public TO service_role;",
    // Exercise revocation even in an older project with broad default grants.
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;",
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;",
  ].join("\n");
}

export const digest = (s) => createHash("sha256").update(s).digest("hex");
const literal = (value) => "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
export const query = (identity, command = null) =>
  "SELECT public.lesson_practice_turn(" + literal(identity) + "," + (command ? literal(command) : "NULL") + ");";

export function startPracticeDb() {
  const root = mkdtempSync(join(tmpdir(), "cp-turns-"));
  assert.match(root, /^\/[a-zA-Z0-9_./-]+$/);
  const port = String(randomInt(20000, 50000));
  const secret = randomBytes(32).toString("hex");
  const pw = join(root, "init.pw");
  const pass = join(root, "client.pw");
  writeFileSync(pw, secret + "\n", { mode: 0o600 });
  writeFileSync(pass, ["127.0.0.1", port, "postgres", "fixture", secret].join(":") + "\n", { mode: 0o600 });
  const env = { PGPASSFILE: pass, PATH: process.env.PATH, HOME: root, LANG: "C", TZ: "UTC" };
  const dir = join(root, "db");
  const run = (file, args, input) => execFileSync(file, args, {
    input, env, encoding: "utf8", stdio: "pipe", timeout: 30000,
  }).trim();
  const args = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", port, "-U", "fixture", "-d", "postgres"];
  const sql = (input) => run("psql", args, "SET statement_timeout='10s'; SET lock_timeout='5s';\n" + input);
  let running = false;
  function start() {
    run("pg_ctl", ["-D", dir, "-l", join(root, "test.log"), "-w", "-o",
      "-c listen_addresses=127.0.0.1 -p " + port + " -c unix_socket_directories='' -c timezone=UTC", "start"]);
    running = true;
  }
  function stop() {
    if (running) run("pg_ctl", ["-D", dir, "-m", "fast", "-w", "stop"]);
    running = false;
  }
  function close() {
    stop();
    rmSync(root, { recursive: true, force: true });
  }
  try {
    run("initdb", ["-D", dir, "-U", "fixture", "--no-locale", "-E", "UTF8", "--auth-local=reject", "--auth-host=scram-sha-256", "--pwfile", pw]);
    rmSync(pw);
    start();
    assert.equal(sql("SHOW listen_addresses;"), "127.0.0.1");
    console.log("PostgreSQL", sql("SHOW server_version;"), "loopback SCRAM, synthetic parents");
    sql(parentTables());
    sql("BEGIN; SET LOCAL lock_timeout='5s';\n" + migration + "\nCOMMIT;");
  } catch (error) {
    try { console.error(readFileSync(join(root, "test.log"), "utf8").slice(-700)); } catch { /* initdb failed */ }
    console.error(error.stderr?.slice(-400));
    close();
    throw error;
  }
  return {
    sql, close,
    restart() { stop(); start(); },
    async competing(first, second) {
      // Hold the first commit open until the competing backend is actually waiting on a lock.
      const launch = () => spawn("psql", args, { env, stdio: "pipe" });
      const winner = launch(), contender = launch();
      const a = once(winner, "close"), b = once(contender, "close");
      for (const child of [winner, contender]) child.stderr.on("data", (data) => console.error(data.toString().slice(0, 320)));
      let output = "";
      contender.stdout.on("data", (s) => { output += s; });
      try {
        winner.stdin.write("BEGIN; SET LOCAL ROLE service_role;\n" + first + "\n");
        await once(winner.stdout, "data");
        contender.stdin.end("SET application_name='cp_competitor'; SET statement_timeout='8s'; SET ROLE service_role;\n" + second + "\n");
        let locked = false;
        for (let i = 0; !locked && i < 60; i++) {
          await new Promise((resolve) => setTimeout(resolve, 15));
          locked = sql("SELECT EXISTS(SELECT FROM pg_stat_activity WHERE application_name='cp_competitor' AND wait_event_type='Lock');") === "t";
        }
        if (!locked) console.log(sql("SELECT application_name, state, wait_event_type, pg_blocking_pids(pid) FROM pg_stat_activity WHERE datname=current_database()"));
        assert.ok(locked, "contender must wait for the first transaction");
        winner.stdin.end("COMMIT;\n");
        assert.equal((await a)[0], 0);
        assert.equal((await b)[0], 0);
        return JSON.parse(output);
      } finally {
        winner.kill();
        contender.kill();
      }
    },
    call(identity, command) {
      return JSON.parse(sql("SET ROLE service_role;\n" + query(identity, command)));
    },
    seed(p, lesson) {
      const { userId, documentId, page, file, prepId, topicId, nodeId, attemptId, generationId } = p;
      const input = literal({ userId, documentId, page, file, prepId, topicId, nodeId, attemptId, generationId, lesson });
      sql("BEGIN; CREATE TEMP TABLE seed ON COMMIT DROP AS SELECT " + input + " AS data; " +
        "INSERT INTO auth.users SELECT (data->>'userId')::uuid FROM seed; " +
        "INSERT INTO profiles(id) SELECT (data->>'userId')::uuid FROM seed; " +
        "INSERT INTO documents(id,user_id,file_name,storage_path,mime_type,size_bytes,status) " +
          "SELECT (data->>'documentId')::uuid,(data->>'userId')::uuid,data->>'file','fixture','application/pdf',10,'completed' FROM seed; " +
        "INSERT INTO document_pages(document_id,page_number,text_content) " +
          "SELECT (data->>'documentId')::uuid,(data->>'page')::int,'synthetic page' FROM seed; " +
        "INSERT INTO exam_preps(id,user_id,exam_type,document_id) " +
          "SELECT (data->>'prepId')::uuid,(data->>'userId')::uuid,'okul',(data->>'documentId')::uuid FROM seed; " +
        "INSERT INTO exam_prep_topics(id,exam_prep_id,label,source_refs) " +
          "SELECT (data->>'topicId')::uuid,(data->>'prepId')::uuid,'test',jsonb_build_array(jsonb_build_object(" +
            "'documentId',data->>'documentId','pages',jsonb_build_array(data->'page'))) FROM seed; " +
        "INSERT INTO exam_prep_nodes(id,exam_prep_id,kind,title,status,session_meta) " +
          "SELECT (data->>'nodeId')::uuid,(data->>'prepId')::uuid,'lesson','test','ready',jsonb_build_object('topicId',data->>'topicId') FROM seed; " +
        "INSERT INTO exam_prep_node_attempts(id,node_id,exam_prep_id,user_id,topic_id,generation_id,payload) " +
          "SELECT (data->>'attemptId')::uuid,(data->>'nodeId')::uuid,(data->>'prepId')::uuid,(data->>'userId')::uuid," +
            "(data->>'topicId')::uuid,(data->>'generationId')::uuid,jsonb_build_object('type','lesson','lesson',data->'lesson') FROM seed; COMMIT;");
    },
  };
}
