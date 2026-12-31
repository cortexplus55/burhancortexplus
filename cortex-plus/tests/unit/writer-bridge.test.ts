import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { parentTables, startPracticeDb } from "../local/practice-postgres.mjs";
import { fixture, forward, snapshot } from "../local/writer-bridge.mjs";

const a = "'10000000-0000-4000-8000-000000000001'";
const b = "'10000000-0000-4000-8000-000000000002'";
const exam = "'10000000-0000-4000-8000-000000000003'";
const amount = (u: string) => "SELECT (period_credits+bonus_topup_credits)::text v FROM credit_wallets WHERE user_id="+u;
const reserve = (u: string, req = false) => "SELECT credit_reserve_amount("+u+",'PODCAST_GENERATE',15,'studio-podcast:"+
  (req ? "request:" : "")+"'||"+u+"::text||':10000000-0000-4000-8000-000000000010')::text v;";

it("K097 · eski rezervasyon ve açık sınav bekletir, sahipsiz kesinti ve kayıp teslim durdurur", async () => {
  const pg = process.env.CP_LOCAL_PG === "1" ? startPracticeDb() : null;
  const mem = pg ? null : new PGlite();
  const exec = async (q: string) => pg ? pg.sql(q) : mem!.exec(q);
  const scalar = async (q: string) => pg ? pg.sql(q) : (await mem!.query<{ v: string }>(q)).rows[0].v;
  const read = async () => {
    if (pg) return JSON.parse(pg.sql(snapshot));
    const files = await mem!.exec(snapshot);
    return files.flatMap(r => r.rows as { writer_snapshot: unknown }[]).find(r => r.writer_snapshot)?.writer_snapshot;
  };
  const clean = { guards: true, pendingLegacy: 0, unresolvedLegacy: 0, openLegacyExams: 0 };
  try {
    if (mem) await exec(parentTables());
    await exec(fixture);
    await exec(`INSERT INTO auth.users VALUES (${a}),(${b}); INSERT INTO profiles(id) SELECT id FROM auth.users;
      INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,period_expires_at,bonus_topup_credits)
        SELECT id,0,0,now()+interval '1 day',80 FROM profiles;
      INSERT INTO practice_exams(id,user_id,title,duration_minutes,started_at,deadline_at)
        VALUES (${exam},${a},'Deneme',40,now(),now()+interval '40 minutes');`);
    const r = await scalar(reserve(a));
    const missing = await scalar(reserve(b));
    await exec(forward);
    expect(await read()).toEqual({ ...clean, pendingLegacy: 2, openLegacyExams: 1 });
    await exec("SELECT credit_refund('"+r+"'); SELECT credit_commit('"+missing+"');");
    pg?.restart();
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
    pg?.close();
    await mem?.close();
  }
});
