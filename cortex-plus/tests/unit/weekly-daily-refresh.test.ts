import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("K040 · değişen takvimde iki açılışta tek yeni adım ve eski ilerleme korunur",async()=>{
  const pg=new PGlite();
  try {
    const user="11111111-1111-4111-8111-111111111111", prep="22222222-2222-4222-8222-222222222222", plan="33333333-3333-4333-8333-333333333333";
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE exam_preps(id uuid,user_id uuid,schedule_v2 jsonb);
      CREATE TABLE adaptive_daily_plans(id uuid,user_id uuid,exam_prep_id uuid,plan_date date,status text,updated_at timestamptz,
        master_plan_version integer,estimated_minutes integer,objective text);
      CREATE TABLE adaptive_daily_plan_items(daily_plan_id uuid,user_id uuid,sort_order int,kind text,title text,minutes int,
        topic_id uuid,topic_key text,status text,reason_code text,href text,meta jsonb DEFAULT '{}');
      INSERT INTO exam_preps VALUES ('${prep}','${user}','{}');
      INSERT INTO adaptive_daily_plans VALUES ('${plan}','${user}','${prep}',(now() AT TIME ZONE 'Europe/Istanbul')::date,'active');
      INSERT INTO adaptive_daily_plan_items(daily_plan_id,user_id,status,title,kind,topic_key) VALUES
        ('${plan}','${user}','done','Tamamlanan','review','done'),
        ('${plan}','${user}','active','Başlanan','practice','active'),
        ('${plan}','${user}','pending','Uzun ders','learn','long');
    `);
    const sql=readFileSync("supabase/migrations/20261228232000_weekly_daily_plan.sql","utf8");
    await pg.exec(sql);
    await pg.exec(sql);
    await pg.exec(`UPDATE exam_preps SET schedule_v2='{"slots":[{"minutes":5}]}'`);
    expect((await pg.query("SELECT status FROM adaptive_daily_plans")).rows).toEqual([{status:"superseded"}]);
    const run=async(minutes:number)=> (await pg.query<{ok:boolean}>(`
      SELECT refresh_study_day('${user}','${prep}','${plan}',(now() AT TIME ZONE 'Europe/Istanbul')::date,
        '[{"minutes":${minutes}}]',2,'Eksiğini tamamla','[
          {"kind":"review","topicKey":"done","minutes":2,"title":"Tamamlanan"},
          {"kind":"practice","topicKey":"short","minutes":3,"title":"Kısa tekrar"}]') AS ok`)).rows[0]?.ok;
    expect(await run(15)).toBe(false);
    expect(await run(5)).toBe(true);
    expect(await run(5)).toBe(true);
    expect((await pg.query("SELECT status,estimated_minutes FROM adaptive_daily_plans")).rows).toEqual([{status:"active",estimated_minutes:3}]);
    expect((await pg.query("SELECT title,status FROM adaptive_daily_plan_items ORDER BY topic_key")).rows).toEqual([
      {title:"Başlanan",status:"active"},{title:"Tamamlanan",status:"done"},{title:"Uzun ders",status:"skipped"},{title:"Kısa tekrar",status:"pending"},
    ]);
    await pg.exec(readFileSync("supabase/rollback/20261228232000_weekly_daily_plan.sql", "utf8"));
    expect((await pg.query("SELECT status FROM adaptive_daily_plan_items WHERE status IN ('active','done')")).rows).toHaveLength(2);
    expect((await pg.query("SELECT 1 FROM pg_trigger WHERE tgname='invalidate_study_day'")).rows).toHaveLength(0);
  } finally {await pg.close();}
},30_000);
