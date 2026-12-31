import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parentTables, startPracticeDb } from "../local/practice-postgres.mjs";

const read = (path: string) => readFileSync(path + ".sql", "utf8");
const migration = (name: string) => read("supabase/migrations/" + name);
const schema = () => {
  const init = migration("20250825120000_init");
  return [
    init.slice(init.indexOf("CREATE TABLE public.practice_exams"), init.indexOf("CREATE TABLE public.weak_topics")),
    migration("20260830160000_exam_item_reviews").split("CREATE INDEX")[0],
    "ALTER TABLE practice_exams ADD exam_prep_id uuid, ADD blueprint jsonb, ADD started_at timestamptz, ADD deadline_at timestamptz;",
    "ALTER TABLE practice_exam_questions ADD topic_id uuid, ADD correct_answers jsonb, ADD difficulty text, ADD explanation text;",
    "ALTER TABLE practice_exam_attempts ADD answers jsonb, ADD flagged_ids uuid[], ADD topic_report jsonb, ADD duration_seconds integer;",
    "ALTER TABLE practice_exam_item_reviews ADD points_earned numeric, ADD points_max numeric, ADD verdict text, ADD feedback jsonb;",
    "CREATE TABLE item_bank(id uuid PRIMARY KEY, program_id text, unit_id text, outcome_id text, version integer, " +
      "difficulty text, stem text, choices jsonb, answer integer, status text, qa jsonb, explanation text);",
    "CREATE TABLE item_responses(item_id uuid, user_id uuid, source text, created_at timestamptz);",
    migration("20261031191000_question_reports"),
    migration("20261103180000_practice_exam_questions_pool_item"),
    migration("20261228183000_exam_handoff"),
    migration("20261231021000_exam_first_start"),
  ].join("\n");
};

// Same assertions in CI (in-memory PostgreSQL) or with CP_LOCAL_PG=1
// (a new SCRAM cluster on loopback, never an external connection string).
it("K042 · ilk süreli karşılaşma, tek teslim, sürüm ve kazanım ayrımı, iptal ve geri açma", async () => {
  const pg = process.env.CP_LOCAL_PG === "1" ? startPracticeDb() : null;
  const mem = pg ? null : new PGlite();
  const exec = async (s: string) => pg ? pg.sql(s) : mem!.exec(s);
  const scalar = async (s: string) => pg ? pg.sql(s) : (await mem!.query<{v:string}>(s)).rows[0]?.v;
  const snapshot = () => scalar(`SELECT jsonb_build_array(
    (SELECT jsonb_agg(q ORDER BY id) FROM practice_exam_questions q),
    (SELECT jsonb_agg(e ORDER BY id) FROM practice_exams e),
    (SELECT jsonb_agg(a ORDER BY id) FROM practice_exam_attempts a),
    (SELECT jsonb_agg(r ORDER BY id) FROM practice_exam_item_reviews r),
    (SELECT jsonb_agg(b ORDER BY id) FROM item_bank b)
  )::text AS v`);
  const observed = () => scalar(`SELECT string_agg(outcome_id||':'||difficulty||':'||correct_count||'/'||
    observed_count||':'||round(observed_correct_rate,2), ',' ORDER BY outcome_id) AS v FROM pool_difficulty_observations`);
  try {
    if (mem) await exec(parentTables());
    await exec(schema());
    await exec(read("tests/local/pool-observations-fixture"));
    await exec("SELECT sample_exam(1,1,'2');");
    const first = await snapshot();
    await exec(read("docs/review/sql/20261231120000_pool_difficulty_observations"));
    expect(await observed()).toBe("prime:medium:1/1:1.00");
    expect(await snapshot()).toBe(first);
    await exec(`
      SELECT sample_exam(i,1,CASE WHEN i <= 7 THEN '2' ELSE '9' END) FROM generate_series(2,10) i;
      UPDATE practice_exams SET started_at=started_at-interval '1 minute';
      SELECT sample_exam(1,1,'9'), sample_exam(10,1,'2');
      SELECT sample_exam(11,1,'2',0);
      SELECT sample_exam(11,1,'2');
      SELECT sample_exam(12,1,'2',20,'legacy');
      SELECT sample_exam(12,1,'2');
      SELECT sample_exam(13,1,'2',20,'flagged'), sample_exam(14,1,'2',20,'wrong-review');
      SELECT sample_exam(15,1,'2',20,'prior-practice'), sample_exam(16,1,'2',20,'open');
      SELECT sample_exam(17,1,'2',20,'wrong-scope'), sample_exam(1,2,'2');
    `);
    const valid = "even:hard:1/1:1.00,prime:medium:7/10:0.70";
    const other = "even:hard:1/1:1.00";
    expect(await observed()).toBe(valid);
    const saved = await snapshot();
    pg?.restart();
    await exec("SET ROLE service_role; SELECT * FROM pool_difficulty_observations; RESET ROLE;");
    for (const role of ["anon", "authenticated"]) {
      expect(await scalar("SELECT has_table_privilege('" + role + "','pool_difficulty_observations','select')::text AS v")).toBe("false");
    }
    for (const change of [
      "UPDATE item_bank SET status='stale' WHERE outcome_id='prime'",
      "UPDATE item_bank SET qa=qa||'{\"quarantine\":{}}' WHERE outcome_id='prime'",
      "UPDATE item_bank SET version=version+1 WHERE outcome_id='prime'",
      "UPDATE item_bank SET answer=1 WHERE outcome_id='prime'",
      "UPDATE item_bank SET explanation='Yeni açıklama' WHERE outcome_id='prime'",
      "UPDATE item_bank SET outcome_id='changed' WHERE outcome_id='prime'",
      "UPDATE item_responses SET created_at='2001-01-01' WHERE item_id IN (SELECT id FROM item_bank WHERE difficulty='medium')",
      "UPDATE practice_exam_questions SET correct_answer=NULL, correct_answers=NULL WHERE difficulty='medium'",
      "UPDATE practice_exam_questions SET options='[\"2\",\"2\",\"4\",\"6\",\"8\"]' WHERE difficulty='medium'",
      "UPDATE practice_exam_questions SET topic_id=gen_random_uuid() WHERE difficulty='medium'",
      "UPDATE practice_exam_attempts SET answers='{}' WHERE exam_id IN (SELECT exam_id FROM practice_exam_questions WHERE difficulty='medium')",
      "INSERT INTO question_reports(user_id,source,target_id,question_ref,reason,question_snapshot) " +
        "SELECT user_id,'mock',e.id,q.id::text,'test',jsonb_build_object('poolItemId',q.pool_item_id) " +
        "FROM practice_exams e JOIN practice_exam_questions q ON e.id=q.exam_id WHERE q.difficulty='medium' LIMIT 1",
    ]) {
      // One connection/transaction even under psql; synthetic corruption never persists.
      await exec("BEGIN; " + change + "; DO $$ BEGIN IF (SELECT count(*) FROM pool_difficulty_observations) <> 1 " +
        "OR NOT EXISTS (SELECT FROM pool_difficulty_observations WHERE outcome_id='even') THEN " +
        "RAISE EXCEPTION 'wrong evidence'; END IF; END $$; ROLLBACK;");
    }
    expect(await observed()).toBe(valid);
    await exec("UPDATE item_bank SET status='rejected' WHERE outcome_id='prime'");
    expect(await observed()).toBe(other);
    await exec("UPDATE item_bank SET status='verified' WHERE outcome_id='prime'");
    await exec("DROP VIEW pool_difficulty_observations");
    expect(await snapshot()).toBe(saved);
  } finally {
    pg?.close();
    await mem?.close();
  }
});
