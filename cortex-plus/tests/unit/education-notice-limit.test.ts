import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { runDailyReminders } from "@/lib/notifications/jobs/daily-reminders";
import { runExamEve } from "@/lib/notifications/jobs/lifecycle";
import { notifyInAppMany } from "@/lib/notifications/in-app";
import { buildLocalReminderPlan } from "@/lib/notifications/local-reminders";

const sql = readFileSync("supabase/migrations/20261228231000_education_notice_limit.sql", "utf8");

it("K062 · kullanıcı başına iki, sessiz saatte ve kapalı izinde sıfır, yerel cihazda bir hak ayrılmış", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE TABLE user_notification_preferences (user_id text, in_app_notifications boolean);
      CREATE TABLE user_push_tokens (user_id text, updated_at timestamptz);
      CREATE TABLE in_app_notifications (user_id text, created_at timestamptz, kind text);
      INSERT INTO user_notification_preferences VALUES ('off',false);
      INSERT INTO user_push_tokens VALUES ('mobile','2026-12-27T09:00:00+03:00');
    `);
    await pg.exec(sql);
    await pg.exec(sql);
    const insert = (id:string,kind:string,time:string) => pg.query(
      "INSERT INTO in_app_notifications (user_id,kind,created_at) VALUES ($1,$2,$3)",
      [id,kind,time+"+03:00"],
    );
    const date = "2026-12-28T";
    for (const time of ["07:59", "22:00", "23:59"]) {
      await expect(insert("web","topic_learned",date+time)).rejects.toMatchObject({ code:"P0620" });
    }
    for (const kind of ["video_ready", "topic_learned", "study_reminder"]) {
      await expect(insert("off", kind, date + "18:00")).rejects.toMatchObject({ code: "P0620" });
    }
    expect((await pg.query("SELECT * FROM in_app_notifications WHERE user_id='off'")).rows).toHaveLength(0);
    await insert("web","video_ready",date+"08:00");
    await insert("web","topic_learned",date+"21:59");
    await expect(insert("web","podcast_ready",date+"21:59")).rejects.toMatchObject({code:"P0620"});
    expect((await pg.query("SELECT kind FROM in_app_notifications WHERE user_id='web' ORDER BY created_at")).rows)
      .toEqual([{ kind: "video_ready" }, { kind: "topic_learned" }]);
    await insert("web","payment",date+"23:00");
    await insert("web","study_reminder","2026-12-29T19:00");
    await insert("mobile","blind_spot_detected",date+"08:00");
    await expect(insert("mobile","video_ready",date+"11:00")).rejects.toMatchObject({code:"P0620"});
    await insert("mobile","study_reminder",date+"19:00");
    expect((await pg.query("SELECT * FROM in_app_notifications")).rows).toHaveLength(6);
    await pg.exec(readFileSync("supabase/rollback/20261228231000_education_notice_limit.sql", "utf8"));
    expect((await pg.query("SELECT * FROM in_app_notifications")).rows).toHaveLength(6);
    expect((await pg.query("SELECT 1 FROM pg_trigger WHERE tgname='guard_education_notice'")).rows).toHaveLength(0);
  } finally { await pg.close(); }
}, 30_000);

it("K062 · toplu yazımda sınırı dolmuş öğrencinin satırı gönderimde sayılmaz", async () => {
  const service = { from: () => ({insert: async (rows: unknown) => ({
    error: Array.isArray(rows) || (rows as {user_id:string}).user_id === "full" ? {code:"P0620"} : null,
  })}) };
  expect(await notifyInAppMany(service as never, ["full","allowed"].map(userId => ({
    kind:"topic_learned", userId, title:"Test", body:"Tamam",
  })))).toBe(1);
});

it("K034 · gece elle çalıştırılan sınav ve hatırlatma işinde aday verisi bile okunmaz", async () => {
  const now = new Date("2026-12-28T22:30:00+03:00");
  const service = { from:vi.fn() };
  const result = await runDailyReminders(service as never, {now,startedAt:now.getTime(),dailyMails:false});
  expect(result).toMatchObject({sent:0, mailed:0, checked:0});
  expect(await runExamEve({now,deadline:Date.now(),service:service as never})).toMatchObject({sent:0,candidates:0});
  expect(service.from).not.toHaveBeenCalled();
});

it("K040 · yerel çalışma hatırlatması dinlenme, yorgunluk ve kapalı akşamı atlar", () => {
  const plan = buildLocalReminderPlan({
    now: new Date("2026-12-14T12:00:00+03:00"), inAppNotifications:true, studyHour:19, studiedToday:false,
    prep:{ id:"p",title:"Ders",examDate:"2026-12-19", days:[1,3,4,5,6], availability:{
      weekendMinutes:60,lightDay:{date:"2026-12-14",minutes:0},
      windows:Array.from({length:7},(_,i)=>({start:"14:00",end:i===2?"16:30":"20:00"})),
    } },
  });
  expect(plan.items.map(i=>i.at.slice(0,10))).toEqual(["2026-12-17","2026-12-18"]);
});
