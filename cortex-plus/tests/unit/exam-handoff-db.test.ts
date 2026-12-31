import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const exam = crypto.randomUUID();
const owner = crypto.randomUUID();
const other = crypto.randomUUID();
const first = crypto.randomUUID();
const second = crypto.randomUUID();
const question = crypto.randomUUID();
const original = { [question]: "B", __meta: { cursor: 3, uncertainIds: [question] } };
const late = { [question]: "C" };
const review = [{ question_id: question, user_answer: "B", is_correct: true }];

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY);
    CREATE TABLE practice_exams(id uuid PRIMARY KEY,user_id uuid,duration_minutes int,started_at timestamptz,deadline_at timestamptz);
    CREATE TABLE practice_exam_attempts(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),exam_id uuid,user_id uuid,score numeric,
      analysis text,completed_at timestamptz,created_at timestamptz DEFAULT now(),answers jsonb,
      topic_report jsonb,flagged_ids uuid[],duration_seconds int);
    CREATE TABLE practice_exam_questions(id uuid PRIMARY KEY,exam_id uuid);
    CREATE TABLE practice_exam_item_reviews(
      attempt_id uuid,question_id uuid,user_answer text,is_correct boolean,explanation text,
      points_earned numeric,points_max numeric,verdict text,feedback jsonb,UNIQUE(attempt_id,question_id));
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
    INSERT INTO profiles VALUES('${owner}'),('${other}');
    INSERT INTO practice_exam_questions VALUES('${question}','${exam}');
  `);
  await db.exec(readFileSync("supabase/migrations/20261228183000_exam_handoff.sql", "utf8"));
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE practice_exams,practice_exam_attempts,practice_exam_item_reviews,exam_handoffs;
    INSERT INTO practice_exams(id,user_id,duration_minutes) VALUES ('${exam}','${owner}',15);`);
});

type Input = Record<string, unknown>;
async function step(action: string, values: Input = {}, user = owner) {
  const result = await db.query<{ receipt: Input }>("SELECT exam_session_transition($1,$2,$3,$4) receipt",
    [user, exam, action, JSON.stringify({ runnerId: first, ...values })]);
  return result.rows[0].receipt;
}
async function commit(token: unknown, rows = review) {
  const result = await db.query<{ id: string | null }>("SELECT commit_exam_submission($1,$2,$3,$4,$5) id", [
    owner, exam, token, JSON.stringify({ score: 80, answers: { [question]: "B" } }), JSON.stringify(rows),
  ]);
  return result.rows[0].id;
}

describe("9.4 gerçek SQL ile cihaz seçimi, son tarih ve tek değerlendirme", () => {
  it.each(["claim", "paper", "release"])("21. bölüm %s sonrasında not beklerken durur, notlandırma bitince sonucu korur", async mode => {
    const sections = readFileSync("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql", "utf8").split(/^-- ── /m);
    const rollback = sections.find(section => section.startsWith("21) 20261228183000_exam_handoff"))?.split("\n").slice(1).join("\n");
    if (!rollback?.trim()) throw new Error("Deneme geri alma bölümü bulunamadı");
    const grants = async () => (await db.query(`SELECT
      has_function_privilege('service_role','exam_session_transition(uuid,uuid,text,jsonb)','EXECUTE') AS session,
      has_function_privilege('service_role','commit_exam_submission(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS grade,
      has_table_privilege('authenticated','practice_exam_attempts','UPDATE') AS direct`)).rows[0];
    const grades = async () => (await db.query(`SELECT a.id,score::int,answers,completed_at,is_correct
      FROM practice_exam_attempts a JOIN practice_exam_item_reviews r ON r.attempt_id=a.id`)).rows;
    await db.exec("BEGIN");
    try {
      const { lease } = await step("start");
      const submitted = await step(mode === "paper" ? "paper" : "claim", { lease, sequence: 1, answers: original });
      expect(submitted.frozen).toBe(true);
      if (mode === "release") expect((await step("release", { token: submitted.token })).code).toBe("released");
      await db.exec("SAVEPOINT grading");
      await expect(db.exec(rollback)).rejects.toThrow("Önce bekleyen notlandırmaları tamamlayın");
      await db.exec("ROLLBACK TO SAVEPOINT grading; SET LOCAL ROLE service_role");
      const current = mode === "claim" ? submitted : await step("claim", { lease, sequence: 2, answers: late });
      expect(current.answers).toEqual(original);
      const id = await commit(current.token);
      expect(id).toBeTruthy();
      await db.exec("RESET ROLE");
      const result = await grades();
      expect(result).toMatchObject([{ id, score: 80, answers: { [question]: "B" }, is_correct: true }]);
      await db.exec(rollback);
      expect(await grants()).toEqual({ session: false, grade: false, direct: false });
      expect(await grades()).toEqual(result);
      await db.exec(readFileSync("supabase/migrations/20261228183000_exam_handoff.sql", "utf8"));
      expect(await grants()).toEqual({ session: true, grade: true, direct: false });
      expect(await commit(current.token)).toBeNull();
      expect(await grades()).toEqual(result);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it("başka öğrenci başlatamaz, uygulama dışından süre ve puan değiştirilemez", async () => {
    expect((await step("start", {}, other)).code).toBe("missing");
    await db.exec("SET ROLE authenticated");
    await expect(db.exec("UPDATE practice_exams SET deadline_at=NULL")).rejects.toThrow(/permission denied/);
    await expect(db.exec("UPDATE practice_exam_attempts SET score=100")).rejects.toThrow(/permission denied/);
    await expect(step("start")).rejects.toThrow(/permission denied/);
    await db.exec("SET ROLE service_role");
    expect((await step("start")).code).toBe("ok");
  });

  it("iki açılışta tek taslak açar, yeni kayıt varsa eski onayla devralmaz ve zaman eklemez", async () => {
    const [a, b] = await Promise.all([step("start"), step("start", { runnerId: second })]);
    expect(b).toMatchObject({ code: "conflict", deadlineAt: a.deadlineAt });
    expect(b).not.toHaveProperty("lease");
    expect((await step("save", { lease: a.lease, sequence: 2, answers: original, flaggedIds: [question] })).code).toBe("ok");
    expect((await step("save", { lease: a.lease, sequence: 1, answers: late })).code).toBe("stale");
    const challenge = await step("start", { runnerId: second, challenge: b.challenge });
    expect(challenge.code).toBe("conflict");
    const adopted = await step("start", { runnerId: second, challenge: challenge.challenge });
    expect(adopted).toMatchObject({ code: "ok", adoptServer: true, answers: original, flaggedIds: [question], deadlineAt: a.deadlineAt });
    const old = { lease: a.lease, sequence: 3, answers: late };
    for (const action of ["save","claim","paper_check","paper"]) expect((await step(action, old)).code).toBe("conflict");
    expect((await db.query("SELECT id FROM practice_exam_attempts")).rows).toHaveLength(1);
  });

  it("K081 · iki cihazda ağ dönüşleri tek teslimi, son yanıtı ve bitiş anını korur", async () => {
    const phone = await step("start");
    const offline = { lease: phone.lease, runnerId: first, answers: late, sequence: 100 };
    expect((await step("save", { lease: phone.lease, sequence: 1, answers: late })).code).toBe("ok");
    const prompt = await step("start", { runnerId: second });
    const tablet = await step("start", { runnerId: second, challenge: prompt.challenge });
    expect(tablet).toMatchObject({ code: "ok", deadlineAt: phone.deadlineAt, answers: late });
    const active = { runnerId: second, lease: tablet.lease, answers: original, flaggedIds: [question] };
    expect((await step("save", { ...active, sequence: 1 })).code).toBe("ok");
    for (const action of ["save", "claim", "save"]) {
      const old = await step(action, offline);
      expect(old).toMatchObject({ code: "conflict", deadlineAt: phone.deadlineAt });
      expect(old).not.toHaveProperty("token");
    }
    const locked = await step("claim", { ...active, sequence: 2 });
    expect(locked).toMatchObject({ code: "ok", startedAt: phone.startedAt, deadlineAt: phone.deadlineAt,
      answers: original, flaggedIds: [question] });
    expect((await step("claim", offline)).code).toBe("locked");
    const written = await commit(locked.token);
    expect(written).toBeTruthy();
    expect(await commit(locked.token)).toBeNull();
    expect((await step("save", offline)).code).toBe("completed");
    expect((await step("claim", offline)).code).toBe("completed");
    expect((await db.query("SELECT id, answers FROM practice_exam_attempts WHERE completed_at IS NOT NULL")).rows)
      .toEqual([{ id: written, answers: { [question]: "B" } }]);
    expect((await db.query("SELECT user_answer FROM practice_exam_item_reviews")).rows).toEqual([{ user_answer: "B" }]);
  });

  it("geç cevabı yok sayar, tek kilit verir ve yarım kalmış notu aynı yanıtlarla kurtarır", async () => {
    const { lease } = await step("start");
    await step("save", { lease, sequence: 1, answers: original });
    await db.exec("UPDATE practice_exams SET deadline_at=now()-interval '2 seconds'");
    const data = { lease, sequence: 2, answers: late };
    expect((await step("save", data)).code).toBe("expired");
    const [a, b] = await Promise.all([step("claim", data), step("claim", data)]);
    expect(a).toMatchObject({ code: "ok", frozen: true, answers: original, submittedAt: a.deadlineAt });
    expect(b.code).toBe("locked");
    expect(await commit(crypto.randomUUID())).toBeNull();
    await expect(commit(a.token, [{ ...review[0], question_id: crypto.randomUUID() }])).rejects.toThrow(/soru listesi/);
    expect((await db.query("SELECT score,completed_at FROM practice_exam_attempts")).rows).toEqual([{ score: null, completed_at: null }]);
    await step("release", { token: a.token });
    const resumed = await step("claim", { ...data, sequence: 3 });
    expect(resumed).toMatchObject({ answers: original, submittedAt: a.submittedAt });
    expect(await commit(a.token)).toBeNull();
    const [written, duplicate] = await Promise.all([commit(resumed.token), commit(resumed.token)]);
    expect(written).toBeTruthy();
    expect(duplicate).toBeNull();
    expect((await step("claim", data)).code).toBe("completed");
    expect((await db.query("SELECT attempt_id FROM practice_exam_item_reviews")).rows).toEqual([{ attempt_id: written }]);
  });

  it("eski cihazın son taslağını ve değişmez süreyi devralır, diğer hesabın yanıtını taşımaz", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const deadline = new Date(Date.now() + 50_000).toISOString();
    await db.exec(`UPDATE practice_exams SET started_at='${past}',deadline_at='${deadline}';
      INSERT INTO practice_exam_attempts(exam_id,user_id,answers,created_at) VALUES
       ('${exam}','${owner}','{}',now()-interval '3 minutes'),
       ('${exam}','${owner}','${JSON.stringify(original)}',now()-interval '2 minutes'),
       ('${exam}','${other}','${JSON.stringify(late)}',now()-interval '1 minute');`);
    const active = await step("start");
    expect(active.answers).toEqual(original);
    expect(Date.parse(String(active.deadlineAt))).toBe(Date.parse(deadline));
    expect(Date.parse(String(active.startedAt))).toBe(Date.parse(past));
    const next = await step("start", { runnerId: second });
    const accepted = await step("start", { runnerId: second, challenge: next.challenge });
    expect(accepted.answers).toEqual(original);
    expect(Date.parse(String(accepted.deadlineAt))).toBe(Date.parse(deadline));
    const old = { lease: active.lease, sequence: 10, answers: late };
    expect((await step("claim", old)).code).toBe("conflict");
    const ownerClaim = await step("claim", { runnerId: second, lease: accepted.lease, sequence: 1, answers: original });
    expect((await step("claim", old)).code).toBe("locked");
    expect(await commit(ownerClaim.token)).toBeTruthy();
    expect((await step("claim", old)).code).toBe("completed");
    const rows = await db.query("SELECT user_id,answers FROM practice_exam_attempts WHERE completed_at IS NOT NULL");
    expect(rows.rows).toEqual([{ user_id: owner, answers: { [question]: "B" } }]);
  });

  it("süresiz ve eski taslağı korur, kâğıt okuma sonrası istemci yanıtı değiştiremez", async () => {
    await db.exec(`UPDATE practice_exams SET duration_minutes=0;
      INSERT INTO practice_exam_attempts(exam_id,user_id,answers) VALUES('${exam}','${owner}','${JSON.stringify(original)}');`);
    const start = await step("start");
    expect(start).toMatchObject({ deadlineAt: null, answers: original });
    const scan = { lease: start.lease, sequence: 1, answers: late };
    expect((await step("paper_check", scan)).code).toBe("ok");
    expect((await step("paper", scan)).frozen).toBe(true);
    expect((await step("claim", { ...scan, sequence: 2, answers: original })).answers).toEqual(late);
  });
});

it("K097 · #945 servis yazımı devralınmış taslağı değiştiremez, izinli kayıt ve inceleme sürer", async () => {
  await db.exec("BEGIN");
  try {
    await db.exec(readFileSync("supabase/migrations/20261231021000_exam_first_start.sql", "utf8"));
    await db.exec(`ALTER TABLE practice_exams ADD COLUMN blueprint jsonb;
      GRANT SELECT, INSERT, UPDATE ON practice_exam_attempts TO service_role;
      SET LOCAL ROLE service_role;
      INSERT INTO practice_exam_attempts(exam_id,user_id,answers)
        VALUES ('${exam}','${owner}','{"draft":"legacy"}');`);
    const start = await step("start");
    expect(start.answers).toEqual({ draft: "legacy" });
    expect((await step("save", { lease: start.lease, sequence: 1, answers: original })).code).toBe("ok");
    for (const stale of [
      "UPDATE practice_exam_attempts SET answers='{}',flagged_ids=NULL",
      "UPDATE practice_exam_attempts SET completed_at=now()",
      `INSERT INTO practice_exam_attempts(exam_id,user_id,answers) VALUES ('${exam}','${owner}','{}')`,
    ]) {
      await db.exec("SAVEPOINT stale");
      await expect(db.exec(stale)).rejects.toThrow("exam_handoff_required");
      await db.exec("ROLLBACK TO SAVEPOINT stale");
    }
    expect((await db.query("SELECT answers FROM practice_exam_attempts")).rows).toEqual([{ answers: original }]);
    const submitted = await step("claim", { lease: start.lease, sequence: 2, answers: original });
    expect(await commit(submitted.token)).toBeTruthy();
    await db.exec("UPDATE practice_exam_attempts SET analysis='review'");
  } finally {
    await db.exec("ROLLBACK");
  }
});
