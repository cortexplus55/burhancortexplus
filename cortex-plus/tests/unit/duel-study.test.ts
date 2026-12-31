import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { changeStudy, clockText, studyTimes } from "@/lib/learning/duel-study";
import { duelAudience, pairedResults, studyRequest } from "@/lib/learning/duel-group";

vi.mock("server-only", () => ({}));

it("çalışma ve mola ayrı birikir, durdurunca ilerlemez ve eski saat süreyi azaltamaz", () => {
  const initial = { mode: "stopped" as const, revision: 1, studyMs: 0, breakMs: 0, since: 500 };
  const work = changeStudy(initial, "study", 1000);
  expect(changeStudy(work, "study", 3000)).toBe(work);
  const pause = changeStudy(work, "break", 71000);
  expect(studyTimes(pause, 2000)).toEqual({ studyMs: 70000, breakMs: 0 });
  const resume = changeStudy(pause, "study", 74000);
  const stop = changeStudy(resume, "stopped", 78000);
  expect(studyTimes(stop, 900000)).toEqual({ studyMs: 74000, breakMs: 3000 });
  expect(clockText(stop.studyMs)).toBe("01:14");
});

// Supabase taşımasını taklit et. Görünürlük, sıralama, tekillik ve çakışmayı gerçek PostgreSQL yürütür.
function serviceFor(db: PGlite) {
  return { from(table: string) {
    if (!["duel_blocks", "adaptive_learning_events", "prep_duel_runs"].includes(table)) throw new Error(table);
    const args: unknown[] = [], where: string[] = [];
    let order = "";
    const arg = (v: unknown) => "$" + args.push(v);
    async function query() {
      const { rows } = await db.query(`SELECT * FROM ${table} WHERE ${where.join(" AND ")} ${order} LIMIT 1`, args);
      return { data: rows };
    }
    return {
      select() { return this; },
      eq(k: string, v: unknown) { where.push(k + "=" + arg(v)); return this; },
      in(k: string, v: string[]) { where.push(k + " IN (" + v.map(arg).join(",") + ")"); return this; },
      order(k: string, o: { ascending: boolean }) { order = "ORDER BY " + k + (o.ascending ? " ASC" : " DESC"); return this; },
      limit(n: number) { expect(n).toBe(1); return this; },
      async maybeSingle() { return { data: (await query()).data[0] ?? null }; },
      then(resolve: (v: unknown) => void, reject: (e: unknown) => void) { return query().then(resolve, reject); },
      async insert(row: Record<string, unknown>) {
        const values = Object.values(row).map(v => typeof v === "object" ? JSON.stringify(v) : v);
        try {
          await db.query(`INSERT INTO ${table} (${Object.keys(row)}) VALUES (${values.map((_, i) => "$" + (i + 1))})`, values);
          return { error: null };
        } catch (error) { return { error }; }
      },
    };
  } } as unknown as SupabaseClient;
}

it("davet bir hesabı bağlar, geçmiş ve sayaç üçüncüye kapanır, aynı sürüme iki yazımdan biri geçer", async () => {
  const db = new PGlite();
  const service = serviceFor(db);
  const owner = randomUUID(), friend = randomUUID(), outside = randomUUID();
  const duel = { id: randomUUID(), creator_id: owner, exam_prep_id: randomUUID() };
  try {
    const sql = readFileSync("supabase/migrations/20260927120000_adaptive_learning_engine.sql", "utf8");
    const events = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS public.adaptive_learning_events"),
      sql.indexOf("CREATE TABLE IF NOT EXISTS public.adaptive_scheduled_reviews"));
    await db.exec(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE TABLE exam_preps(id uuid PRIMARY KEY);
      CREATE TABLE adaptive_learning_sessions(id uuid PRIMARY KEY);
      CREATE TABLE duel_blocks(blocker_id uuid, blocked_user_id uuid);
      CREATE TABLE prep_duel_runs(duel_id uuid, player_id uuid, answers jsonb, created_at timestamptz DEFAULT now());
      ${events}`);
    await db.query("INSERT INTO auth.users VALUES ($1)", [owner]);
    await db.query("INSERT INTO exam_preps VALUES ($1)", [duel.exam_prep_id]);
    expect(await duelAudience(service, duel, null, 7)).toBeNull();
    expect(await duelAudience(service, duel, outside, 7)).toBeNull();
    await db.query("INSERT INTO prep_duel_runs VALUES ($1,$2,'[]')", [duel.id, outside]);
    expect(await duelAudience(service, duel, outside, 7)).toBeNull();
    expect(await studyRequest(service, duel, outside, { action: "invite" })).toBeNull();
    const invitation = await studyRequest(service, duel, owner, { action: "invite" });
    const invite = invitation!.invite!;
    expect(invite).toBeTruthy();
    expect(await studyRequest(service, duel, owner, { action: "invite" })).toMatchObject({ invite });
    expect(await studyRequest(service, duel, outside, { action: "join", invite: randomUUID() })).toBeNull();
    const join = { action: "join", invite } as const;
    const joined = await studyRequest(service, duel, friend, join);
    expect(joined).toMatchObject({ revision: 1, paired: true, mode: "stopped" });
    expect(joined).not.toHaveProperty("partner");
    expect(joined).not.toHaveProperty("invite");
    expect(await studyRequest(service, duel, outside, join)).toBeNull();
    expect(await studyRequest(service, duel, outside, { action: "study", revision: 1 })).toBeNull();
    expect(await pairedResults(service, duel, outside)).toBeNull();
    expect(await pairedResults(service, { ...duel, id: randomUUID() }, friend)).toBeNull();
    const audience = await duelAudience(service, duel, friend, 7);
    expect([owner, friend, outside, null].map(id => audience?.includes(id))).toEqual([true, true, false, false]);
    const pair = [owner, friend];
    for (const [i, action] of (["study", "break", "study", "stopped"] as const).entries()) {
      const revision = i + 1;
      const both = await Promise.all(pair.map(id => studyRequest(service, duel, id, { action, revision })));
      for (const result of both) expect(result).toMatchObject({ mode: action, revision: revision + 1 });
      const stale = await studyRequest(service, duel, friend, { action: action === "study" ? "stopped" : "study", revision });
      expect(stale).toMatchObject({ mode: action, revision: revision + 1 });
    }
    const stored = await db.query("SELECT payload FROM adaptive_learning_events");
    expect(stored.rows).toHaveLength(6);
    expect(JSON.stringify(stored.rows)).not.toContain(friend);
    await db.query("INSERT INTO duel_blocks VALUES ($1,$2)", [owner, friend]);
    expect(await studyRequest(service, duel, friend)).toBeNull();
    expect(await duelAudience(service, duel, friend, 7)).toBeNull();
  } finally {
    await db.close();
  }
});
