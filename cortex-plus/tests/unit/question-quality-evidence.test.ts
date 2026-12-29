import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readReportDecision } from "@/lib/learning/question-report/decision";

it("K044 · belirsizlikte tahmini anahtarı göstermez, iki doğru doğrulanırsa iptal ister", () => {
  const question = { type: "choice" as const, text: "Hangisi çift sayıdır?", options: ["2", "4", "5"], correct: ["2"], multi: false };
  const suggestion = { valid: true, correctOptions: ["2", "4"], explanation: "Emin değilim." };
  expect(readReportDecision({ ...suggestion, kind: "uncertain" }, question)).toMatchObject({
    needsReview: true, valid: false, action: "none", correctedKey: null, explanation: "",
  });
  expect(readReportDecision({ ...suggestion, kind: "key" }, question)).toMatchObject({
    valid: true, action: "void", correctedKey: null,
  });
});

it("K042 · düşük başarı, bağımsız iki bildirim ve aynı yanlış seçenek üç ayrı soruyu havuzdan çeker", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE TABLE item_bank(id uuid PRIMARY KEY, status text, qa jsonb);
      CREATE TABLE question_reports(user_id int, question_snapshot jsonb, verdict text);
      CREATE TABLE item_responses(item_id uuid, outcome_id int, user_id int, correct boolean, created_at timestamptz);
      CREATE TABLE outcome_mastery(user_id int, outcome_id int, n int, alpha numeric, beta numeric);
    `);
    await db.exec(readFileSync("supabase/migrations/20261103120000_item_responses_chosen_quarantine.sql", "utf8"));
    await db.exec(`
      INSERT INTO item_bank SELECT ('10000000-0000-4000-8000-00000000000'||i)::uuid, 'verified', '{}' FROM generate_series(1,6) i;
      CREATE VIEW sample AS SELECT id, right(id::text,1)::int AS q FROM item_bank;
      INSERT INTO item_responses(item_id, outcome_id, user_id, correct, created_at, chosen)
        SELECT id,q,i,CASE q WHEN 1 THEN i=1 WHEN 2 THEN i<=2 WHEN 3 THEN i>2 ELSE false END,
          now(), CASE WHEN q=3 AND i<=2 THEN 2 ELSE 0 END
        FROM sample CROSS JOIN generate_series(1,10) i
        WHERE q<=3 OR (q=4 AND i<10);
      INSERT INTO outcome_mastery SELECT i,3,3,7,3 FROM generate_series(1,3) i;
      INSERT INTO question_reports
        SELECT i, jsonb_build_object('poolItemId',id), 'pending'
        FROM sample CROSS JOIN generate_series(1,2) i WHERE q=5 OR (q=6 AND i=1);
      INSERT INTO question_reports SELECT 1,jsonb_build_object('poolItemId',id),'pending' FROM sample WHERE q=6;
      INSERT INTO question_reports SELECT 2,jsonb_build_object('poolItemId',id),'invalid' FROM sample WHERE q=6;
    `);
    const run = () => db.query("SELECT quarantine_pool_items() AS moved");
    expect((await run()).rows).toEqual([{ moved: 3 }]);
    expect((await run()).rows).toEqual([{ moved: 0 }]);
    const result = await db.query("SELECT status, qa->'quarantine'->>'rule' AS reason FROM item_bank ORDER BY id");
    expect(result.rows).toEqual([
      { status: "stale", reason: "low_correct_rate" },
      { status: "verified", reason: null }, // 2/10 sınırda kalır.
      { status: "stale", reason: "strong_same_wrong" },
      { status: "verified", reason: null }, // 9 yanıtta kanıt yetersiz.
      { status: "stale", reason: "reports" },
      { status: "verified", reason: null }, // Aynı kullanıcının tekrarı ve geçersiz bildirim sayılmaz.
    ]);
  } finally {
    await db.close();
  }
}, 30000);
