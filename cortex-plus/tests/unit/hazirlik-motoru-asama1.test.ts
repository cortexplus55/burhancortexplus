import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Hazırlık Motoru Aşama 1 (12 Aralık 2026): kalıcı iş kuyruğu. Göç gerçek PostgreSQL'de (PGlite) denenir: tekil anahtar,
  sahiplenme ve kira, 30 sn / 2 dk / 10 dk yeniden deneme, 4. başarısızlıkta "dead", süresi dolan kiranın geri alınması,
  tarayıcı rollerinin erişememesi. Bayrak kapalıyken kurulumun `after()` yolu birebir aynı kalır.
*/

const sentry = vi.hoisted(() => ({ calls: [] as { error: unknown; hint: Record<string, unknown> }[] }));
vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown, hint: Record<string, unknown>) => {
    sentry.calls.push({ error, hint });
    return "id";
  },
}));
vi.mock("server-only", () => ({}));

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const MIGRATION = read("supabase/migrations/20261212120000_prep_jobs.sql");

const USER = "11111111-1111-4111-8111-111111111111";
const PREP = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  sentry.calls.length = 0;
});

describe("göç: prep_jobs (gerçek PostgreSQL)", () => {
  const db = new PGlite();

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE TABLE public.exam_preps (id uuid PRIMARY KEY);`);
    await db.query("INSERT INTO auth.users (id) VALUES ($1)", [USER]);
    await db.query("INSERT INTO public.exam_preps (id) VALUES ($1)", [PREP]);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION); // iki kez çalışmak zararsız
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    await db.exec("DELETE FROM public.prep_jobs");
  });

  async function enqueue(key = `${PREP}:first_lesson`) {
    return db.query(
      "INSERT INTO public.prep_jobs (prep_id, user_id, kind, dedupe_key) VALUES ($1, $2, 'first_lesson', $3) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id",
      [PREP, USER, key],
    );
  }
  async function job() {
    const { rows } = await db.query<{ status: string; attempts: number; wait: number | null; lease: number | null; last_error: string | null }>(
      `SELECT status, attempts, last_error,
         round(extract(epoch FROM run_after - now()))::int AS wait,
         round(extract(epoch FROM lease_until - now()))::int AS lease
       FROM public.prep_jobs`,
    );
    return rows[0];
  }
  async function claim(batch = 4) {
    return (await db.query<{ id: string; attempts: number }>("SELECT id, attempts FROM public.claim_prep_jobs($1)", [batch])).rows;
  }
  async function finish(id: string, ok: boolean, error: string | null = null) {
    return (await db.query<{ s: string | null }>("SELECT public.finish_prep_job($1, $2, $3) AS s", [id, ok, error])).rows[0].s;
  }
  async function makeDue() {
    await db.exec("UPDATE public.prep_jobs SET run_after = now() - interval '1 second'");
  }

  it("aynı hazırlık ve adım için ikinci iş eklenmez", async () => {
    expect((await enqueue()).rows).toHaveLength(1);
    expect((await enqueue()).rows).toHaveLength(0);
    expect((await enqueue(`${PREP}:first_lesson:u02`)).rows).toHaveLength(1);
  });

  it("sahiplenme: deneme sayısı artar, kira 5 dakika; sahiplenilmiş iş ikinci kez alınmaz", async () => {
    await enqueue();
    const [first] = await claim();
    expect(first.attempts).toBe(1);
    const state = await job();
    expect(state.status).toBe("running");
    expect(state.lease).toBeGreaterThanOrEqual(299);
    expect(state.lease).toBeLessThanOrEqual(300);
    expect(await claim()).toHaveLength(0);
  });

  it("toplu sahiplenme birbirinden ayrık; süresi gelmemiş iş alınmaz", async () => {
    for (let i = 0; i < 5; i += 1) await enqueue(`${PREP}:first_lesson:s${i}`);
    await db.exec(`UPDATE public.prep_jobs SET run_after = now() + interval '1 hour' WHERE dedupe_key LIKE '%:s4'`);
    const a = await claim(2);
    const b = await claim(10);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(2);
    expect(new Set([...a, ...b].map((row) => row.id)).size).toBe(4);
  });

  it("başarısızlıkta 30 sn, 2 dk, 10 dk sonra yeniden; 4. başarısızlıkta dead", async () => {
    await enqueue();
    const waits: number[] = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await makeDue();
      const [row] = await claim();
      expect(row.attempts).toBe(attempt);
      expect(await finish(row.id, false, "facts_unavailable")).toBe("queued");
      const state = await job();
      expect(state.last_error).toBe("facts_unavailable");
      expect(state.lease).toBeNull();
      waits.push(state.wait ?? -1);
    }
    expect(waits).toEqual([30, 120, 600]);
    await makeDue();
    const [last] = await claim();
    expect(last.attempts).toBe(4);
    expect(await finish(last.id, false, "request_failed")).toBe("dead");
    expect(await claim()).toHaveLength(0);
  });

  it("başarı done yazar; bitmiş ya da kirası geri alınmış işin geç sonucu yok sayılır", async () => {
    await enqueue();
    const [row] = await claim();
    expect(await finish(row.id, true)).toBe("done");
    expect(await finish(row.id, false, "geç")).toBeNull();
    expect((await job()).status).toBe("done");
  });

  it("süresi dolan kira geri alınır: başarısız deneme sayılır, 4. denemede dead", async () => {
    await enqueue();
    await claim();
    await db.exec("UPDATE public.prep_jobs SET lease_until = now() - interval '1 second'");
    const released = (await db.query<{ new_status: string }>("SELECT new_status FROM public.release_expired_prep_jobs()")).rows;
    expect(released.map((row) => row.new_status)).toEqual(["queued"]);
    const state = await job();
    expect(state.last_error).toBe("lease_expired");
    expect(state.wait).toBe(30);

    await db.exec("UPDATE public.prep_jobs SET status = 'running', attempts = 4, lease_until = now() - interval '1 second'");
    const dead = (await db.query<{ new_status: string; job_kind: string }>("SELECT new_status, job_kind FROM public.release_expired_prep_jobs()")).rows;
    expect(dead).toEqual([{ new_status: "dead", job_kind: "first_lesson" }]);
  });

  it("SQL bekleme aralığı koddaki sayılarla aynı", async () => {
    const { prepJobBackoffMs, PREP_JOB_LEASE_MS, PREP_JOB_MAX_ATTEMPTS } = await import("@/lib/learning/prep-jobs-core");
    for (const attempts of [1, 2, 3]) {
      const { rows } = await db.query<{ s: number }>("SELECT extract(epoch FROM public.prep_job_backoff($1))::int AS s", [attempts]);
      expect(rows[0].s * 1000).toBe(prepJobBackoffMs(attempts));
    }
    expect(PREP_JOB_LEASE_MS).toBe(5 * 60_000);
    expect(PREP_JOB_MAX_ATTEMPTS).toBe(4);
    expect(MIGRATION).toContain("interval '5 minutes'");
    expect(MIGRATION).toContain("attempts >= 4");
  });

  it("hazırlık silinince işi de gider; tarayıcı rolleri tabloyu ve işlevleri kullanamaz", async () => {
    await enqueue();
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      await expect(db.query("SELECT * FROM public.prep_jobs")).rejects.toThrow();
      await expect(db.query("SELECT * FROM public.claim_prep_jobs(1)")).rejects.toThrow();
      await db.exec("RESET ROLE");
    }
    await db.query("DELETE FROM public.exam_preps WHERE id = $1", [PREP]);
    expect((await db.query("SELECT id FROM public.prep_jobs")).rows).toHaveLength(0);
    await db.query("INSERT INTO public.exam_preps (id) VALUES ($1)", [PREP]);
  });

  it("göç yalnız ekler", () => {
    expect(MIGRATION.replace(/--.*$/gm, "")).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\b|ALTER TABLE public\.(?!prep_jobs)|\bUPDATE\s+public\.(?!prep_jobs)/i);
  });
});

type Call = { table: string; op: string; row?: unknown; options?: unknown };

function fakeService(opts: { flag?: { enabled: boolean; metadata?: unknown } | null; upsertError?: unknown; rpc?: Record<string, { data?: unknown; error?: unknown } | ((args: unknown) => { data?: unknown; error?: unknown })> } = {}) {
  const calls: Call[] = [];
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const service = {
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: table === "feature_flags" ? (opts.flag ?? null) : null, error: null }),
        upsert: async (row: unknown, options: unknown) => {
          calls.push({ table, op: "upsert", row, options });
          return { error: opts.upsertError ?? null };
        },
      };
      return chain;
    },
    async rpc(fn: string, args: unknown) {
      rpcCalls.push({ fn, args });
      const entry = opts.rpc?.[fn];
      const result = typeof entry === "function" ? entry(args) : (entry ?? { data: [], error: null });
      return { data: result.data ?? null, error: result.error ?? null };
    },
  };
  return { service, calls, rpcCalls };
}

describe("kuyruğa yazma (queuePrepJob)", () => {
  it("bayrak kapalıyken hiçbir şey yazılmaz ve false döner (kurulum bugünkü yolu koşar)", async () => {
    const { queuePrepJob } = await import("@/lib/learning/prep-jobs");
    const fake = fakeService({ flag: null });
    expect(await queuePrepJob(fake.service as never, { kind: "first_lesson", prepId: PREP, userId: USER, payload: { origin: "https://cortexplus.app" } })).toBe(false);
    expect(fake.calls).toEqual([]);
    const off = fakeService({ flag: { enabled: false } });
    expect(await queuePrepJob(off.service as never, { kind: "first_lesson", prepId: PREP, userId: USER })).toBe(false);
    expect(off.calls).toEqual([]);
  });

  it("bayrak açıkken (ya da pilot listesinde) tekil anahtarla yazılır", async () => {
    const { queuePrepJob } = await import("@/lib/learning/prep-jobs");
    const fake = fakeService({ flag: { enabled: false, metadata: { pilot_user_ids: [USER] } } });
    expect(await queuePrepJob(fake.service as never, { kind: "first_lesson", prepId: PREP, userId: USER, payload: { origin: "https://cortexplus.app" } })).toBe(true);
    expect(fake.calls).toEqual([
      {
        table: "prep_jobs",
        op: "upsert",
        row: { prep_id: PREP, user_id: USER, kind: "first_lesson", dedupe_key: `${PREP}:first_lesson`, payload: { origin: "https://cortexplus.app" } },
        options: { onConflict: "dedupe_key", ignoreDuplicates: true },
      },
    ]);
  });

  it("tablo yoksa (göç uygulanmadı) false döner ve Sentry'ye düşmez; başka hata Sentry'ye bayrakla düşer", async () => {
    const { queuePrepJob } = await import("@/lib/learning/prep-jobs");
    const missing = fakeService({ flag: { enabled: true }, upsertError: { code: "42P01", message: 'relation "prep_jobs" does not exist' } });
    expect(await queuePrepJob(missing.service as never, { kind: "first_lesson", prepId: PREP, userId: USER })).toBe(false);
    expect(sentry.calls).toHaveLength(0);
    const broken = fakeService({ flag: { enabled: true }, upsertError: { code: "57014", message: "timeout" } });
    expect(await queuePrepJob(broken.service as never, { kind: "first_lesson", prepId: PREP, userId: USER })).toBe(false);
    expect((sentry.calls[0].hint.tags as Record<string, string>).flag).toBe("prep_engine_jobs");
  });
});

describe("işçi turu (runPrepJobs)", () => {
  const JOB = { id: "j1", prep_id: PREP, user_id: USER, kind: "first_lesson", payload: { origin: "https://cortexplus.app" }, attempts: 1 };

  it("önce kira geri alınır, sonra işler koşar; başarı done", async () => {
    const { runPrepJobs } = await import("@/lib/learning/prep-jobs");
    const fake = fakeService({ rpc: { claim_prep_jobs: { data: [JOB] }, finish_prep_job: { data: "done" } } });
    const handler = vi.fn(async () => undefined);
    const summary = await runPrepJobs(fake.service as never, { first_lesson: handler });
    expect(fake.rpcCalls.map((c) => c.fn)).toEqual(["release_expired_prep_jobs", "claim_prep_jobs", "finish_prep_job"]);
    expect(fake.rpcCalls[2].args).toEqual({ p_id: "j1", p_ok: true, p_error: null });
    expect(handler).toHaveBeenCalledOnce();
    expect(summary).toMatchObject({ available: true, claimed: 1, done: 1, dead: 0 });
  });

  it("atan iş yeniden kuyruğa; 4. başarısızlık dead olur ve Sentry'ye bayrakla düşer", async () => {
    const { runPrepJobs } = await import("@/lib/learning/prep-jobs");
    const retry = fakeService({ rpc: { claim_prep_jobs: { data: [JOB] }, finish_prep_job: { data: "queued" } } });
    const summary = await runPrepJobs(retry.service as never, { first_lesson: async () => { throw new Error("facts_unavailable"); } });
    expect(retry.rpcCalls[2].args).toEqual({ p_id: "j1", p_ok: false, p_error: "facts_unavailable" });
    expect(summary.retried).toBe(1);
    expect(sentry.calls).toHaveLength(0);

    const dead = fakeService({ rpc: { claim_prep_jobs: { data: [{ ...JOB, attempts: 4 }] }, finish_prep_job: { data: "dead" } } });
    expect((await runPrepJobs(dead.service as never, { first_lesson: async () => { throw new Error("request_failed"); } })).dead).toBe(1);
    expect(sentry.calls[0].hint.tags).toMatchObject({ area: "prep", prep_code: "prep_job_dead", flag: "prep_engine_jobs" });
  });

  it("kirası dolup dead olan iş de Sentry'ye düşer; bilinmeyen tür başarısız sayılır", async () => {
    const { runPrepJobs } = await import("@/lib/learning/prep-jobs");
    const fake = fakeService({
      rpc: {
        release_expired_prep_jobs: { data: [{ job_id: "j0", job_prep_id: PREP, job_kind: "first_lesson", new_status: "dead" }] },
        claim_prep_jobs: { data: [{ ...JOB, kind: "bilinmeyen" }] },
        finish_prep_job: { data: "queued" },
      },
    });
    const summary = await runPrepJobs(fake.service as never, {});
    expect(summary).toMatchObject({ released: 1, dead: 1, retried: 1 });
    expect((fake.rpcCalls[2].args as { p_error: string }).p_error).toBe("unknown_kind:bilinmeyen");
    expect(sentry.calls).toHaveLength(1);
  });

  it("göç yoksa işçi hiçbir şey yapmaz ve hata vermez", async () => {
    const { runPrepJobs } = await import("@/lib/learning/prep-jobs");
    const fake = fakeService({ rpc: { release_expired_prep_jobs: { error: { code: "PGRST202", message: "Could not find the function" } } } });
    expect(await runPrepJobs(fake.service as never, {})).toMatchObject({ available: false, claimed: 0 });
    expect(fake.rpcCalls).toHaveLength(1);
    expect(sentry.calls).toHaveLength(0);
  });
});

describe("ilk ders işi (first_lesson)", () => {
  it("geçici sonuç yeniden denenir; uygunluk kararı işi bitirir; köken yalnız http(s)", async () => {
    const { FIRST_LESSON_RETRY_REASONS, jobOrigin } = await import("@/lib/learning/prep-jobs-core");
    expect([...FIRST_LESSON_RETRY_REASONS].sort()).toEqual(["facts_unavailable", "flag_failed", "request_failed"]);
    for (const reason of ["not_first_prep", "prefetched_before", "insufficient_credits", "spend_cap", "protection_mode", "no_secret", "lesson_opened"]) {
      expect(FIRST_LESSON_RETRY_REASONS).not.toContain(reason);
    }
    expect(jobOrigin({ origin: "https://cortexplus.app/yol" })).toBe("https://cortexplus.app");
    expect(jobOrigin({ origin: "javascript:alert(1)" })).toBeNull();
    expect(jobOrigin({})).toBeNull();
  });
});

describe("kurulum ucu: bayrak kapalıyken after() yolu birebir aynı", () => {
  // Aşama 1'den önceki (main, #828) after() gövdesi. Kuyruk dalı çıkarılınca kalan metin bununla aynı olmalı.
  const BEFORE = `    after(async () => {
      const documentIds = await loadPrepDocumentIds(service, result.prepId).catch((error: unknown) => {
        reportPrepError(error, { step: "create", code: "prep_documents_read_failed", prepId: result.prepId });
        return [] as string[];
      });
      if (documentIds.length) {
        await Promise.race([
          ensureTeacherAnalyses(service, { userId, documentIds }).catch((error: unknown) =>
            reportPrepError(error, { step: "create", code: "teacher_analysis_failed", prepId: result.prepId }),
          ),
          new Promise((resolve) => setTimeout(resolve, TEACHER_ANALYSIS_WAIT_MS)),
        ]);
      }
      await requestFirstLessonPrefetch(service, { origin: prefetchOrigin, userId, prepId: result.prepId }).catch((error: unknown) =>
        reportPrepError(error, { step: "create", code: "first_lesson_request_failed", prepId: result.prepId }),
      );
    });`;

  it("kuyruk dalları yalnız kuyruğa yazar; dal false dönünce (bayrak kapalı) gövdenin kalanı değişmedi", () => {
    const route = read("src/app/api/learning/exam-prep/create/route.ts");
    const start = route.indexOf("    after(async () => {");
    const end = route.indexOf("\n    });", start) + "\n    });".length;
    const lines = route.slice(start, end).split("\n");
    // Kuyruk satırları: Aşama 1 ilk ders (bayrak açıkken döner), Aşama 3 omurga (yalnız yazar). Açıklama satırları da.
    const queueLines = lines.filter((line) => line.includes("queuePrepJob("));
    expect(queueLines).toHaveLength(2);
    expect(queueLines[0]).toContain('kind: "spine_build"');
    expect(queueLines[0]).toContain("requireFlag: PREP_SPINE_SHADOW_FLAG");
    expect(queueLines[1]).toContain('kind: "first_lesson"');
    expect(queueLines[1].trim().endsWith(") return;")).toBe(true);
    const firstQueue = lines.findIndex((line) => line.includes("queuePrepJob("));
    const lastQueue = lines.findLastIndex((line) => line.includes("queuePrepJob("));
    expect(lines.slice(1, firstQueue).every((line) => line.trim().startsWith("//"))).toBe(true);
    const withoutQueue = [lines[0], ...lines.slice(lastQueue + 1)].join("\n");
    expect(withoutQueue).toBe(BEFORE);
    expect(route.match(/after\(async/g)).toHaveLength(1);
  });

  it("cron ucu yalnız CRON_SECRET ile; dakikada bir", () => {
    const route = read("src/app/api/cron/prep-jobs/route.ts");
    expect(route).toContain("cronAuthorized(request)");
    expect(route).toContain("export const maxDuration = 300;");
    const vercel = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    expect(vercel.crons.find((c) => c.path === "/api/cron/prep-jobs")?.schedule).toBe("* * * * *");
    expect(read("src/lib/privacy/account-deletion.ts")).toContain('"prep_jobs"');
  });
});
