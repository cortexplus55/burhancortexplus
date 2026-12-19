import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { digest, migration, query, rollback, startPracticeDb } from "./practice-postgres.mjs";

const db = startPracticeDb();
const { sql, call } = db;
const fresh = () => ({
  userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(), topicId: randomUUID(),
  attemptId: randomUUID(), generationId: randomUUID(), documentId: randomUUID(), page: 1,
  file: "test.pdf", concept: "Örnek", conceptId: "example", contractHash: digest("v1"),
});
const p = fresh(), other = fresh();
const lesson = { format: 3, screens: ["text", "example"].map((type) => ({
  concept: p.concept, source: { file: p.file, page: 1 }, blocks: [{ type }],
})) };
const next = (revision, outcome) => ({ revision, action: outcome === undefined ? "next" : "submit",
  requestId: randomUUID(), hash: digest(randomUUID()),
  ...(outcome === undefined ? {} : { correct: outcome, ...(!outcome ? { point: 0 } : {}) }) });
const conflict = { error: "conflict" };
const denied = { error: "not_found" };
const table = "public.lesson_practice_turns";
const count = () => Number(sql("SELECT count(*) FROM " + table));
const check = (label) => console.log("PASS", label);
const probe = (prefix, command, id = p) => JSON.parse(sql("BEGIN; " + prefix + "; SET LOCAL ROLE service_role;\n" + query(id, command) + "\nROLLBACK;"));
try {
  sql(migration);
  db.seed(p, lesson);
  db.seed(other, lesson);
  assert.deepEqual(call(p), { turns: [] });
  assert.equal(sql("SELECT relrowsecurity FROM pg_class WHERE oid='public.lesson_practice_turns'::regclass"), "t");
  for (const role of ["anon", "authenticated"]) {
    for (const op of ["SELECT * FROM " + table, "DELETE FROM " + table, query(p, next(0))]) {
      assert.throws(() => sql("SET ROLE " + role + "; " + op), /permission denied/);
    }
    assert.equal(sql("SELECT has_table_privilege('" + role + "','" + table + "','INSERT,UPDATE')"), "f");
  }
  for (const key of ["userId", "prepId", "attemptId", "nodeId", "topicId", "generationId", "documentId"]) {
    assert.deepEqual(call({ ...p, [key]: other[key] }, next(0)), denied, key);
  }
  for (const change of [{ page: 2 }, { file: "bad.pdf" }, { concept: "other" }]) {
    assert.deepEqual(call({ ...p, ...change }, next(0)), denied);
  }
  for (const action of ["UPDATE profiles SET deleted_at=now()", "UPDATE documents SET deleted_at=now()",
    "UPDATE document_pages SET extraction_ok=false", "UPDATE exam_prep_nodes SET status='locked'",
    "UPDATE exam_prep_topics SET source_refs='[]'", "UPDATE exam_prep_node_attempts SET status='completed'"]) {
    assert.deepEqual(probe(action, next(0)), denied);
  }
  assert.deepEqual(call(p, { ...next(0), text: "not accepted" }), conflict);
  assert.equal(count(), 0);
  check("repeatable DDL, RLS and grants, two synthetic owners, source, lifecycle and deletion gates");
  const first = next(0);
  assert.deepEqual(await db.competing(query(p, first), query(p, next(0))), conflict);
  assert.equal(count(), 1);
  assert.equal(sql("SELECT NOT prosecdef FROM pg_proc WHERE oid='public.lesson_practice_turn(jsonb,jsonb)'::regprocedure"), "t");
  for (const role of ["anon", "authenticated"]) {
    // A mistaken GRANT alone must not defeat the second protection layer.
    assert.equal(sql("BEGIN; GRANT SELECT ON " + table + " TO " + role + "; SET LOCAL ROLE " + role +
      "; SELECT count(*) FROM " + table + "; ROLLBACK;"), "0");
  }
  assert.throws(() => sql("SET ROLE service_role; UPDATE " + table + " SET occurred_at=now()"), /permission denied/);
  check("invoker function, RLS hides data despite a test grant, service cannot rewrite a deadline");
  assert.deepEqual(call(p, first), call(p));
  assert.deepEqual(call(p, { ...first, hash: digest("changed") }), conflict);
  assert.deepEqual(call({ ...p, conceptId: "different" }), conflict);
  assert.deepEqual(call({ ...p, contractHash: digest("v2") }), conflict);
  for (const action of ["UPDATE document_pages SET text_content='replacement'", "UPDATE document_pages SET clean_text='replacement'",
    "UPDATE exam_prep_node_attempts SET content_version=2"]) {
    assert.deepEqual(probe(action, next(1)), conflict);
  }
  check("first-turn lock contention, replay, request, concept, source and version conflicts");
  assert.equal(call(p, next(1)).turns.at(-1).phase, "apply");
  const wrong = next(2, false);
  assert.equal(probe("SELECT 1 WHERE false", wrong).turns.at(-1).phase, "repair");
  assert.equal(count(), 2);
  assert.equal(call(p, wrong).turns.at(-1).point, 0);
  assert.equal(call(p, next(3)).turns.at(-1).phase, "retry");
  const saved = next(4, true);
  assert.deepEqual(await db.competing(query(p, saved), query(p, next(4, false))), conflict);
  const result = call(p);
  assert.equal(result.turns.at(-1).phase, "result");
  assert.equal(result.turns.at(-1).dueAt - result.turns.at(-1).at, 86400000);
  assert.equal(result.turns.at(-1).available, false);
  assert.equal(count(), 5);
  assert.deepEqual(call(p, saved), result);
  assert.deepEqual(call(p, { ...saved, hash: digest("changed answer") }), conflict);
  assert.deepEqual(call(p, first), result);
  assert.deepEqual(call(p, next(5, true)), conflict);
  assert.deepEqual(call(other), { turns: [] });
  check("atomic rollback, targeted repair, two competing answers, stable 24h due date, no early transfer");
  db.restart();
  assert.deepEqual(call(p, saved), result);
  assert.deepEqual(call(other), { turns: [] });
  check("database restart, same persisted answers, same due instant and retry identity");

  // Boundaries use the test owner's uncommitted fixture change and stable transaction time.
  // No app clock override, no time parameter in the RPC, no shared clock modification.
  const shift = (offset) => "SET LOCAL TIME ZONE 'America/New_York'; UPDATE " + table +
    " SET occurred_at=now()-interval '24 hours'+" + offset + ",due_at=now()+" + offset + " WHERE phase='result'";
  const early = shift("interval '1 microsecond'");
  const exact = shift("interval '0 seconds'");
  assert.equal(probe(early).turns.at(-1).available, false);
  assert.deepEqual(probe(early, next(5, true)), conflict);
  assert.equal(probe(exact).turns.at(-1).available, true);
  assert.equal(probe(exact, next(5, true)).turns.at(-1).phase, "report");
  assert.equal(probe(exact, next(5, false)).turns.at(-1).correct, false);
  assert.equal(count(), 5);
  check("DB time at 24h minus 1 microsecond and exactly 24h, positive and negative delayed evidence");

  const dst = "BEGIN; SET LOCAL TIME ZONE 'America/New_York'; UPDATE " + table +
    " SET occurred_at='2026-03-07 12:00:00-05', due_at='2026-03-08 12:00:00-04' WHERE phase='result'; ROLLBACK;";
  assert.throws(() => sql(dst), /check constraint/);
  sql(dst.replace("12:00:00-04", "13:00:00-04"));
  check("a 23-hour calendar day cannot masquerade as 24 elapsed hours across DST");
  sql("BEGIN; " + exact + "; COMMIT;");
  const final = next(5, true);
  const race = await db.competing(query(p, final), query(p, final));
  assert.deepEqual(race, call(p, final));
  assert.equal(race.turns.at(-1).answer, "transfer");
  assert.deepEqual(call(p, next(6, true)), conflict);
  assert.equal(sql("SELECT count(*) FROM " + table + " WHERE answer_kind='transfer'"), "1");
  assert.equal(sql("SELECT count(*) FROM " + table + " WHERE due_at IS NOT NULL"), "1");
  assert.doesNotMatch(JSON.stringify(race), /hash|request|text|key|prompt|payload/i);
  assert.equal(sql("SELECT count(*) FROM exam_prep_node_attempts WHERE status='active' AND score IS NULL AND content_version=1"), "2");
  check("duplicate transfer serialized once, no answer material in response, no parent score or completion write");
  assert.throws(() => sql(rollback), /lesson_practice_turns_not_empty/);
  assert.deepEqual(call(p), race);
  assert.equal(call(other, next(0)).turns.length, 1);
  for (const [name, id] of [["auth.users", p.userId], ["profiles", p.userId], ["exam_preps", p.prepId],
    ["exam_prep_topics", p.topicId], ["exam_prep_nodes", p.nodeId], ["exam_prep_node_attempts", p.attemptId],
    ["documents", p.documentId], ["document_pages", sql("SELECT id FROM document_pages WHERE document_id='" + p.documentId + "'")]]) {
    assert.equal(sql("BEGIN; DELETE FROM " + name + " WHERE id='" + id + "'; SELECT string_agg(user_id::text,',') FROM " + table + "; ROLLBACK;"), other.userId, name);
  }
  assert.equal(count(), 7);
  sql("SET ROLE service_role; DELETE FROM " + table + " WHERE user_id='" + p.userId + "'");
  assert.equal(count(), 1);
  sql("DELETE FROM auth.users WHERE id='" + other.userId + "'");
  assert.equal(count(), 0);
  check("nonempty rollback refused atomically, eight cascade paths, owner erasure leaves second owner intact");
  sql(rollback);
  sql(rollback);
  assert.equal(sql("SELECT to_regclass('public.lesson_practice_turns') IS NULL AND to_regprocedure('public.lesson_practice_turn(jsonb,jsonb)') IS NULL"), "t");
  sql(migration);
  assert.equal(count(), 0);
  check("empty rollback twice and clean reapply");
} finally { db.close(); }
