import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { parentTables, startPracticeDb } from "../local/practice-postgres.mjs";
import { fixture, forward, legacyExamples, snapshot } from "../local/writer-bridge.mjs";
import { DEADLINE_GRACE_SEC } from "../../src/lib/learning/mock-exam/types";

const a = "'10000000-0000-4000-8000-000000000001'";
const b = "'10000000-0000-4000-8000-000000000002'";
const exam = "'10000000-0000-4000-8000-000000000003'";
const amount = (u: string) => "SELECT (period_credits+bonus_topup_credits)::text v FROM credit_wallets WHERE user_id="+u;
const reserve = (u: string, req = false) => "SELECT credit_reserve_amount("+u+",'PODCAST_GENERATE',15,'studio-podcast:"+
  (req ? "request:" : "")+"'||"+u+"::text||':10000000-0000-4000-8000-000000000010')::text v;";

const clean = {
  guards: true, pendingLegacy: 0, unresolvedLegacy: 0, zeroCreditUnconfirmed: 0,
  unhandedLegacyExams: 0, openLegacyExams: 0, graceLegacyExams: 0, expiredLegacyExams: 0, unknownLegacyDeadlines: 0,
};

function isolatedDb() {
  const pg = process.env.CP_LOCAL_PG === "1" ? startPracticeDb() : null;
  const mem = pg ? null : new PGlite();
  const exec = async (q: string) => pg ? pg.sql(q) : mem!.exec(q);
  const scalar = async (q: string) => pg ? pg.sql(q) : (await mem!.query<{ v: string }>(q)).rows[0].v;
  const read = async () => {
    if (pg) return JSON.parse(pg.sql(snapshot));
    const files = await mem!.exec(snapshot);
    return files.flatMap(r => r.rows as { writer_snapshot: unknown }[]).find(r => r.writer_snapshot)?.writer_snapshot;
  };
  async function init() {
    if (mem) await exec(parentTables());
    await exec(fixture);
    await exec(`INSERT INTO auth.users VALUES (${a}),(${b}); INSERT INTO profiles(id) SELECT id FROM auth.users;
      INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,period_expires_at,bonus_topup_credits)
        SELECT id,0,0,now()+interval '1 day',80 FROM profiles;`);
  }
  return { init, exec, read, scalar, restart: () => pg?.restart(), close: async () => { pg?.close(); await mem?.close(); } };
}

it("K097 · eski rezervasyon ve açık sınav bekletir, sahipsiz kesinti ve kayıp teslim durdurur", async () => {
  const { init, exec, read, scalar, restart, close } = isolatedDb();
  try {
    await init();
    await exec(`INSERT INTO practice_exams(id,user_id,title,duration_minutes,started_at,deadline_at)
        VALUES (${exam},${a},'Deneme',40,now(),now()+interval '40 minutes');`);
    const r = await scalar(reserve(a));
    const missing = await scalar(reserve(b));
    await exec(forward);
    expect(await read()).toEqual({ ...clean, pendingLegacy: 2, unhandedLegacyExams: 1, openLegacyExams: 1 });
    await exec("SELECT credit_refund('"+r+"'); SELECT credit_commit('"+missing+"');");
    restart();
    expect(await scalar(amount(a))).toBe("80");
    expect(await scalar(amount(b))).toBe("65");
    await exec(`INSERT INTO podcasts(user_id,topic,title,chapters) VALUES (${b},'A','A','[{}]');
      SELECT exam_session_transition(${a},${exam},'start',jsonb_build_object('runnerId',gen_random_uuid()));`);
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 1 });
    await expect(scalar(reserve(b))).resolves.toBe(missing); // Already closed, no production or second charge.
    await expect(scalar(reserve(a))).rejects.toThrow("podcast_update_required");
    expect(await scalar(amount(a))).toBe("80");
    expect(await scalar(amount(b))).toBe("65");
    await exec("ALTER TABLE practice_exam_attempts DISABLE TRIGGER protect_exam_handoff;");
    expect(await read()).toEqual({ ...clean, guards: false, unresolvedLegacy: 1 });
    await exec("ALTER TABLE practice_exam_attempts ENABLE TRIGGER protect_exam_handoff;");
    await exec("UPDATE credit_ledger SET amount=14 WHERE entry_type='refund';");
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 2 });
    await exec("UPDATE credit_ledger SET amount=15 WHERE entry_type='refund';");
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 1 });
    // Deliberately break a refund link in this disposable copy, then orphan a debit.
    await exec("UPDATE credit_ledger SET reference_id=NULL WHERE entry_type='refund';");
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 2 });
    await exec("UPDATE credit_ledger SET reference_id=NULL WHERE user_id="+b+" AND entry_type='debit';");
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 3 });
    expect(await scalar(amount(b))).toBe("65");
    // This count is strictly for legacy exceptions. New protocol retries must
    // neither clear nor inflate them. Delivery is a separate application check.
    const current = await scalar(reserve(a, true));
    expect(await scalar(reserve(a, true))).toBe(current);
    await exec("SELECT credit_commit('"+current+"');");
    expect(await scalar(reserve(a, true))).toBe(current);
    expect(await scalar(amount(a))).toBe("65");
    expect(await read()).toEqual({ ...clean, unresolvedLegacy: 3 });
  } finally {
    await close();
  }
});

it("10.10 · sıfır ücret teslim kanıtı değildir, eski taslak ile etkin sekme ayrı ölçülür", async () => {
  const { init, exec, read, scalar, restart, close } = isolatedDb();
  try {
    await init();
    await exec(legacyExamples(a));
    await exec(forward);
    const overview = { ...clean, zeroCreditUnconfirmed: 8, unhandedLegacyExams: 12,
      expiredLegacyExams: 11, unknownLegacyDeadlines: 1 };
    expect(await read()).toEqual(overview);
    // Historical free reservations could have reserve and commit markers but no debit.
    await exec(`INSERT INTO credit_ledger(user_id,delta,balance_after,entry_type,action_code,idempotency_key,reference_id)
      SELECT user_id,0,80,'reserve',action_code,idempotency_key,id FROM credit_reservations;
      INSERT INTO credit_ledger(user_id,delta,balance_after,entry_type,action_code,reference_id)
      SELECT user_id,0,80,'commit',action_code,id FROM credit_reservations;`);
    expect(await read()).toEqual(overview);
    const drafts = "SELECT jsonb_agg(jsonb_build_array(id,answers,completed_at) ORDER BY id)::text v FROM practice_exam_attempts";
    const before = await scalar(drafts);
    await exec(`UPDATE practice_exams SET started_at=now()-interval '40 minutes',
      deadline_at=now()-interval '${DEADLINE_GRACE_SEC / 2} seconds' WHERE title='Deneme 12';
      UPDATE practice_exams SET started_at=now(),deadline_at=now()+interval '40 minutes' WHERE title='Deneme 11';`);
    expect(snapshot).toContain("interval '" + DEADLINE_GRACE_SEC + " seconds'");
    expect(await read()).toEqual({ ...overview, expiredLegacyExams: 10, unknownLegacyDeadlines: 0, openLegacyExams: 1, graceLegacyExams: 1 });
    await exec("UPDATE practice_exams SET deadline_at=now()-interval '1 day',started_at=now()-interval '2 days';");
    restart();
    const expired = { ...overview, expiredLegacyExams: 12, unknownLegacyDeadlines: 0 };
    expect(await read()).toEqual(expired);
    expect(await scalar(drafts)).toEqual(before);
    expect(await scalar("SELECT count(*)::text v FROM practice_exam_attempts WHERE completed_at IS NULL")).toBe("12");
    // A non-pattern debit tied by reservation id, a key without a reference,
    // a dangling ledger pointer and a positive reservation with no debit are all unsafe.
    const job = (n: number) => "SELECT * FROM credit_reservations ORDER BY id LIMIT 1 OFFSET "+n;
    await exec(`INSERT INTO credit_ledger(user_id,delta,amount,balance_after,entry_type,action_code,idempotency_key,reference_id)
      SELECT ${b},-15,15,65,'debit','OTHER','unrelated',id FROM (${job(0)}) r;
      INSERT INTO credit_ledger(user_id,delta,amount,balance_after,entry_type,action_code,idempotency_key)
      SELECT user_id,-15,15,65,'debit','PODCAST_GENERATE','mk:'||idempotency_key FROM (${job(1)}) r;
      UPDATE credit_reservations SET ledger_key='missing' WHERE id=(SELECT id FROM (${job(2)}) r);
      UPDATE credit_reservations SET amount=15 WHERE id=(SELECT id FROM (${job(3)}) r);`);
    expect(await read()).toMatchObject({ zeroCreditUnconfirmed: 4, unresolvedLegacy: 6 });
    await exec(`ALTER TABLE credit_reservations ALTER COLUMN amount DROP NOT NULL, ALTER COLUMN status DROP NOT NULL;
      UPDATE credit_reservations SET amount=NULL WHERE id=(SELECT id FROM (${job(4)}) r);
      UPDATE credit_reservations SET status=NULL WHERE id=(SELECT id FROM (${job(5)}) r);`);
    expect(await read()).toMatchObject({ zeroCreditUnconfirmed: 2, unresolvedLegacy: 8 });
    await exec(`INSERT INTO credit_ledger(user_id,delta,amount,balance_after,entry_type,action_code,idempotency_key)
      VALUES(${b},15,15,80,'refund','PODCAST_GENERATE','refund:mk:studio-podcast:orphan');`);
    expect(await read()).toMatchObject({ zeroCreditUnconfirmed: 2, unresolvedLegacy: 9 });
    // A late empty submission cannot overwrite an answer. Conversely a late
    // answer must not fill a blank. Claim reads only the frozen server draft.
    for (const [title, late, expected] of [
      ["Deneme 1", {}, { q: "Işık" }], ["Deneme 2", { q: "Ses" }, {}],
    ] as const) {
      const runner = "10000000-0000-4000-8000-000000000004";
      const transition = async (action: string, fields: object) => JSON.parse(await scalar(
        `SELECT exam_session_transition(${a},id,'${action}','${JSON.stringify(fields)}')::text v FROM practice_exams WHERE title='${title}'`
      ));
      const start = await transition("start", { runnerId: runner });
      expect(start).toMatchObject({ code: "ok", answers: expected });
      const claim = await transition("claim", { runnerId: runner, lease: start.lease, sequence: 1, answers: late });
      expect(claim).toMatchObject({ code: "ok", answers: expected, frozen: true });
    }
    expect(await scalar(drafts)).toEqual(before);
    expect(await read()).toMatchObject({ expiredLegacyExams: 10, unhandedLegacyExams: 10 });
    expect(await scalar(amount(a))).toBe("80");
    expect(await scalar(amount(b))).toBe("80");
  } finally {
    await close();
  }
});
