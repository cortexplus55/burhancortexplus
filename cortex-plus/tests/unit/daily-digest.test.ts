import { marginLabel } from "@/lib/admin/margin-label";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DailyOverview } from "@/components/admin/daily-overview";
import { dailyBalance, readDailyEvents } from "@/lib/admin/daily-operations";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  Günlük özet e-postası (18 Ekim 2026, plan 4.8).

  Kurucu sabah posta kutusunda son 24 saati görür: yeni kayıt, ödeme, üretim hatası, takılı
  üretim. Üçüncü cron yok (Hobby sınırı) — günlük `subscription-renewal` turunun sonunda gider;
  aynı gün iki kez gitmez; posta öğrenci adı ya da e-postası taşımaz.
*/
vi.mock("@/components/admin/daily-cost-form", () => ({ DailyCostForm: () => null }));
vi.mock("@/lib/email/mailer", () => ({
  sendEmail: vi.fn(async () => ({ ok: true })),
}));

import {
  DIGEST_AUDIT_ACTION,
  collectDailyDigest,
  digestDayKey,
  digestRecipient,
  renderDailyDigest,
  sendDailyDigest,
} from "@/lib/admin/daily-digest";

type Row = Record<string, unknown>;
type State = {
  profiles: Row[];
  payments: Row[];
  failures: Row[];
  jobs: Row[];
  audit: Row[];
  support?: Row[];
};

function table(state: State, name: string): Row[] {
  if (name === "subscriptions") return [];
  if (name === "profiles") return state.profiles;
  if (name === "payments") return state.payments;
  if (name === "lesson_generation_failures") return state.failures;
  if (name === "exam_prep_generation_jobs") return state.jobs;
  if (name === "audit_logs") return state.audit;
  if (name === "support_requests") return (state.support ??= []);
  throw new Error(`unexpected table ${name}`);
}

/** Küçük sahte PostgREST: eq/gte/lt süzgeçleri, head sayımı, insert. */
function client(state: State, db?: PGlite): SupabaseClient {
  return {
    async rpc(name: string, args: { p_day: string }) {
      if (name !== "claim_daily_digest" || !db) return { error: { code: "not_configured" }, data: null };
      const { rows } = await db.query<{ status: string }>("select claim_daily_digest($1) status", [args.p_day]);
      return { data: rows[0].status, error: null };
    },
    from(name: string) {
      const rows = table(state, name);
      const filters: ((row: Row) => boolean)[] = [];
      let head = false;
      const matching = () => rows.filter((row) => filters.every((f) => f(row)));
      const builder: Record<string, unknown> = {
        select: (_cols: string, opts?: { head?: boolean }) => {
          head = Boolean(opts?.head);
          return builder;
        },
        eq: (col: string, value: unknown) => {
          filters.push((row) => row[col] === value);
          return builder;
        },
        gte: (col: string, value: string) => {
          filters.push((row) => String(row[col]) >= value);
          return builder;
        },
        lte: (col: string, value: string) => {
          filters.push((row) => String(row[col]) <= value);
          return builder;
        },
        in: (col: string, values: string[]) => {
          filters.push(row => values.includes(String(row[col])));
          return builder;
        },
        not: (col: string, op: string, query: string) => {
          if (op !== "in") throw new Error(op);
          const excluded = new Set(query.slice(1, -1).split(","));
          filters.push(row => !excluded.has(String(row[col])));
          return builder;
        },
        lt: (col: string, value: string) => {
          filters.push((row) => String(row[col]) < value);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        insert: async (values: Row) => {
          if (name === "audit_logs" && db) {
            await db.query("insert into audit_logs(action,entity_type,entity_id) values ($1,$2,$3)",
              [values.action, values.entity_type, values.entity_id]);
          }
          rows.push({ ...values });
          return { error: null };
        },
        maybeSingle: async () => ({ data: matching()[0] ?? null, error: null }),
        then: (resolve: (value: { data: Row[] | null; count: number; error: null }) => void) => {
          const hit = matching();
          resolve({ data: head ? null : hit.map((row) => ({ ...row })), count: hit.length, error: null });
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
}

const NOW = new Date("2026-10-18T06:00:00Z"); // 09:00 TRT, cron saati
const inWindow = "2026-10-17T20:00:00Z";
const outside = "2026-10-16T20:00:00Z";

function state(): State {
  return {
    profiles: [{ id: "u1", created_at: inWindow }, { id: "u2", created_at: inWindow }, { id: "old", created_at: outside }],
    payments: [
      { amount_try: 59900, status: "paid", created_at: inWindow },
      { amount_try: 59900, status: "paid", created_at: inWindow },
      { amount_try: 59900, status: "failed", created_at: inWindow },
      { amount_try: 59900, status: "paid", created_at: outside },
    ],
    failures: [
      { reason: "concept_dropped", created_at: inWindow },
      { reason: "concept_dropped", created_at: inWindow },
      { reason: "source_unavailable", created_at: inWindow },
      { reason: "slow_generation", created_at: inWindow },
      { reason: "generation_failed", created_at: outside },
    ],
    jobs: [
      { id: "j1", status: "creating", updated_at: "2026-10-18T05:00:00Z", user_id: "u1", exam_prep_id: "p", node_id: "n" },
      { id: "j2", status: "creating", updated_at: "2026-10-18T05:58:00Z", user_id: "u1", exam_prep_id: "p", node_id: "n" },
      { id: "j3", status: "ready", updated_at: "2026-10-18T05:00:00Z", user_id: "u1", exam_prep_id: "p", node_id: "n" },
    ],
    audit: [],
  };
}

describe("günlük özet: sayım", () => {
  it("9.1 · aynı saatte kesilen panel ve özet aynı hataları sayar, ödeme kontrolü önce gelir", async () => {
    const source = state();
    const midnight = "2026-10-17T21:00:00.000Z";
    const next = new Date(NOW.getTime() + 1).toISOString();
    source.payments.push({ status: "failed", created_at: midnight }, { status: "failed", created_at: next });
    source.failures.push({ reason: "slow_generation", created_at: midnight },
      { reason: "generation_failed", created_at: NOW.toISOString() }, { reason: "generation_failed", created_at: next });
    const service = client(source);
    const events = await readDailyEvents(service, NOW);
    const digest = await collectDailyDigest(service, { now: NOW, windowMs: NOW.getTime() - Date.parse(midnight) });
    expect(events).toMatchObject({ payments: 1, lessons: 1 });
    expect(digest.payments.failed).toBe(events.payments);
    expect(digest.failures.total).toBe(events.lessons);
    expect(digest.failures.slow).toBe(1);
    const html = renderToStaticMarkup(createElement(DailyOverview, {
      events, balance: null, snapshot: null, day: digestDayKey(NOW), calls: null,
    }));
    expect(html).toMatch(/Öncelikli kontroller.*1 başarısız ödeme.*1 ders üretim hatası.*Bugün/u);
    expect(html.match(/href="([^"]+)"/u)?.[1]).toBe("/admin/odemeler");
  });

  it("son 24 saati sayar; yavaş üretim başarısız sayılmaz; takılı iş yalnız 10 dk'dan eski creating", async () => {
    const digest = await collectDailyDigest(client(state()), { now: NOW });
    expect(digest.signups).toBe(2);
    expect(digest.payments).toEqual({ paid: 2, paidKurus: 119800, failed: 1, pending: 0, refunded: 0 });
    expect(digest.failures.total).toBe(3);
    expect(digest.failures.slow).toBe(1);
    expect(digest.failures.byReason[0]).toMatchObject({ reason: "concept_dropped", label: "Kavram atıldı (düzelmedi)", count: 2 });
    expect(digest.stuck).toBe(1);
  });

  it("TRT günü anahtarı ve alıcı", () => {
    expect(digestDayKey(new Date("2026-10-17T22:30:00Z"))).toBe("2026-10-18");
    expect(digestRecipient({})).toBe("cortexplus@cortexplus.app");
    expect(digestRecipient({ ADMIN_DIGEST_EMAIL: "off" })).toBeNull();
    expect(digestRecipient({ ADMIN_DIGEST_EMAIL: "ops@example.com" })).toBe("ops@example.com");
  });
});

describe("günlük özet: metin", () => {
  it("konu satırı sayıları taşır, sorun varsa Dikkat ile başlar; kişisel veri yok", async () => {
    const digest = await collectDailyDigest(client(state()), { now: NOW });
    const mail = renderDailyDigest(digest, "https://cortexplus.app");
    expect(mail.subject).toMatch(/^Dikkat · Cortex Plus günlük özet · 18 Ekim 2026 · 2 kayıt · 2 ödeme · 3 hata$/);
    expect(mail.text).toContain("Yeni kayıt: 2");
    expect(mail.text).toContain("1 başarısız");
    expect(mail.text).toContain("Kavram atıldı (düzelmedi): 2");
    expect(mail.text).toContain("1 yavaş/yeniden yazım");
    expect(mail.html).toContain("/admin/ders-hatalari");
    expect(mail.text).not.toMatch(/@(?!cortexplus\.app)/);
  });

  it("K093 · %24,999 günlük özette eşik uyarısıyla birlikte doğru görünür", async () => {
    const digest = await collectDailyDigest(client(state()), { now:NOW });
    const balance = dailyBalance(100000,75001);
    const mail = renderDailyDigest({ ...digest, balance }, "https://cortexplus.app");
    expect(mail.text).toContain("Net marj %24,999");
    expect(mail.text).toContain("%25 altında");
    expect(marginLabel(24.99999999)).toBe("%25’in hemen altında");
    expect(marginLabel(-0.00000001)).toBe("%0’ın hemen altında");
  });

  it("sakin günde konu Dikkat ile başlamaz", () => {
    const mail = renderDailyDigest({
      from: "2026-10-17T06:00:00Z",
      to: NOW.toISOString(),
      signups: 0,
      payments: { paid: 0, paidKurus: 0, failed: 0, pending: 0, refunded: 0 },
      failures: { total: 0, slow: 0, byReason: [] },
      stuck: 0,
    });
    expect(mail.subject.startsWith("Cortex Plus günlük özet")).toBe(true);
    expect(mail.text).toContain("Dikkat isteyen bir şey yok.");
  });
});

describe("günlük özet: gönderim", () => {
  let db: PGlite;
  const sql = (folder: string) => readFileSync(`supabase/${folder}/20261228234000_daily_digest_claim.sql`, "utf8");
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role service_role; create role authenticated; create role anon;
      create table audit_logs(id uuid primary key default gen_random_uuid(), action text not null, entity_id text, entity_type text);
      grant select,insert on audit_logs to service_role;`);
    await db.exec(sql("migrations"));
  }, 30_000);
  afterAll(() => db.close());
  beforeEach(async () => {
    await db.exec("reset role; truncate audit_logs; set role service_role");
  });

  it("gönderir ve günlüğe yazar; aynı gün ikinci kez göndermez; force kilidi aşar", async () => {
    const s = state();
    const send = vi.fn<(mail: { to: string; subject: string }) => Promise<{ ok: true }>>().mockResolvedValue({ ok: true });
    const first = await sendDailyDigest(client(s, db), { now: NOW, send });
    expect(first.ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: "cortexplus@cortexplus.app" });
    expect(s.audit).toHaveLength(1);
    expect(s.audit[0]).toMatchObject({ action: DIGEST_AUDIT_ACTION, entity_id: "2026-10-18" });

    const second = await sendDailyDigest(client(s, db), { now: NOW, send });
    expect(second).toEqual({ ok: false, reason: "already_sent" });
    expect(send).toHaveBeenCalledTimes(1);

    const forced = await sendDailyDigest(client(s, db), { now: NOW, send, force: true });
    expect(forced.ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).not.toHaveProperty("idempotencyKey");
  });

  it("K093 · aynı İstanbul gününde 12 eşzamanlı istekte tek gönderim, ertesi gün yeni hak", async () => {
    const s = state();
    const send = vi.fn<(mail: { to: string }) => Promise<{ ok: true }>>().mockResolvedValue({ ok: true });
    const attempts = await Promise.all(Array.from({ length: 12 }, () => sendDailyDigest(client(s, db), { now: NOW, send })));
    expect(attempts.filter(result => result.ok)).toHaveLength(1);
    expect(attempts.filter(result => !result.ok && ["already_claimed", "already_sent"].includes(result.reason))).toHaveLength(11);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ idempotencyKey: "ops-daily-digest-2026-10-18", singleProvider: true });
    expect(s.audit).toHaveLength(1);
    await sendDailyDigest(client(s, db), { now: new Date("2026-10-18T21:00:00Z"), send });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toMatchObject({ idempotencyKey: "ops-daily-digest-2026-10-19" });
  });

  it("gönderim yanıtı kaybolunca günlük hak korunur, yalnız yönetici tekrar gönderebilir", async () => {
    const s = state();
    const send = vi.fn(async () => ({ ok: true as const })).mockRejectedValueOnce(new Error("timeout"));
    await expect(sendDailyDigest(client(s, db), { now: NOW, send })).rejects.toThrow("timeout");
    expect(await sendDailyDigest(client(s, db), { now: NOW, send })).toEqual({ ok: false, reason: "already_claimed" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(s.audit).toHaveLength(0);
    expect((await sendDailyDigest(client(s, db), { now: NOW, send, force: true })).ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("önceki sürümün başarılı özetinden sonra yeni hak ayırmaz", async () => {
    await db.query("insert into audit_logs(action,entity_id) values ($1,$2)", [DIGEST_AUDIT_ACTION, digestDayKey(NOW)]);
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await sendDailyDigest(client(state(), db), { now: NOW, send })).toEqual({ ok: false, reason: "already_sent" });
    expect(send).not.toHaveBeenCalled();
    expect((await db.query("select * from audit_logs")).rows).toHaveLength(1);
  });

  it("göç uygulanmamışsa göndermez, normal kullanıcı çağrı yapamaz, geri alma günlükleri korur", async () => {
    const send = vi.fn(async () => ({ ok: true as const }));
    await expect(sendDailyDigest(client(state()), { now: NOW, send })).resolves.toMatchObject({ ok: false, detail: "digest_claim_failed" });
    expect(send).not.toHaveBeenCalled();
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(db.query("select claim_daily_digest(current_date)")).rejects.toThrow(/permission denied for function/);
    }
    await db.exec("set role service_role; select claim_daily_digest(current_date); reset role");
    await db.exec(sql("rollback"));
    expect((await db.query("select * from audit_logs")).rows).toHaveLength(1);
    await db.exec(sql("migrations"));
    expect((await db.query("select claim_daily_digest(current_date) status")).rows).toEqual([{ status: "already_claimed" }]);
  });

  it("kapalıysa ya da posta gitmezse günlüğe yazmaz", async () => {
    const s = state();
    expect(await sendDailyDigest(client(s), { now: NOW, env: { ADMIN_DIGEST_EMAIL: "off" } })).toEqual({
      ok: false,
      reason: "disabled",
    });
    const failing = vi.fn(async () => ({ ok: false as const, reason: "smtp_send_failed" }));
    const result = await sendDailyDigest(client(s, db), { now: NOW, send: failing });
    expect(result).toEqual({ ok: false, reason: "send_failed", detail: "smtp_send_failed" });
    expect(s.audit).toHaveLength(0);
  });
});

describe("günlük özet: bekçi", () => {
  const root = path.resolve(__dirname, "..", "..");
  const read = (rel: string) => readFileSync(path.join(root, rel), "utf8").replace(/\r\n/g, "\n");

  it("günlük cron'un sonunda çağrılır; üçüncü cron açılmaz", () => {
    const cron = read("src/app/api/cron/subscription-renewal/route.ts");
    expect(cron).toContain("sendDailyDigest(service, { now })");
    // Faz 13 (26 Kasım 2026): ürün sahibinin kararıyla tek yeni cron kurucu sağlık kontrolü; özet yine günlük turda.
    const vercel = JSON.parse(read("vercel.json")) as { crons: { path: string }[] };
    expect(vercel.crons.map((entry) => entry.path).sort()).toEqual([
      "/api/cron/founder-health-check",
      "/api/cron/lifecycle-notifications",
      "/api/cron/prep-jobs",
      "/api/cron/subscription-renewal",
    ]);
  });

  it("ders hataları sayfası sebep adlarını aynı kaynaktan okur", () => {
    expect(read("src/app/admin/ders-hatalari/page.tsx")).toContain("FAILURE_REASON_LABEL");
  });
});

// Plan 4.9 (19 Ekim 2026): destek sözü 24 saat. Özet pencerede gelen talepleri ve 24 saati geçmiş açık
// talepleri sayar; süresi geçen talep varsa konu "Dikkat" ile başlar.
describe("günlük özet: destek talepleri", () => {
  it("yeni ve cevapsız talepleri sayar, gecikme dikkat ister", async () => {
    const s = state();
    s.support = [
      { id: "t1", status: "open", created_at: inWindow },
      { id: "t2", status: "open", created_at: "2026-10-16T05:00:00Z" },
      { id: "t3", status: "closed", created_at: "2026-10-16T05:00:00Z" },
    ];
    const digest = await collectDailyDigest(client(s), { now: NOW });
    expect(digest.support).toEqual({ opened: 1, overdue: 1 });
    const mail = renderDailyDigest(digest, "https://cortexplus.app");
    expect(mail.text).toContain("Destek: 1 yeni talep · 1 cevapsız (24 saati geçti)");
    expect(mail.subject.startsWith("Dikkat")).toBe(true);
  });
});
