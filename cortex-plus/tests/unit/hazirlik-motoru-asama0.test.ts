import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
  Hazırlık Motoru Aşama 0 (12 Aralık 2026): görünürlük. Davranış değişmez; hatalar Sentry'ye hazırlık ve adım
  etiketiyle gider, hazırlık hattının sağlığı tek uçtan (yalnız CRON_SECRET) ve kurucu sağlık kontrolünden okunur,
  göç ile canlı şema farkı yalnız okuyan bir betikle raporlanır.
*/

const sentry = vi.hoisted(() => ({ calls: [] as { error: unknown; hint: Record<string, unknown> }[] }));
vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown, hint: Record<string, unknown>) => {
    sentry.calls.push({ error, hint });
    return "id";
  },
}));
vi.mock("server-only", () => ({}));

afterEach(() => {
  sentry.calls.length = 0;
  vi.unstubAllEnvs();
});

describe("reportPrepError", () => {
  it("Sentry'ye area:prep, adım ve kod etiketiyle gider; yalnız kimlik ve kısa alanlar", async () => {
    const { reportPrepError } = await import("@/lib/observability/prep-error");
    reportPrepError(new Error("boom"), { step: "create", code: "exam_prep_insert_failed", prepId: "p-1", extra: { calls: 3 } }, "prep_engine_jobs");
    expect(sentry.calls).toHaveLength(1);
    const { hint } = sentry.calls[0];
    expect(hint.tags).toEqual({ area: "prep", prep_step: "create", prep_code: "exam_prep_insert_failed", flag: "prep_engine_jobs" });
    expect(hint.extra).toEqual({ prepId: "p-1", calls: 3 });
  });

  it("Error olmayan değer de gönderilir ve asla fırlatmaz", async () => {
    const { reportPrepError } = await import("@/lib/observability/prep-error");
    expect(() => reportPrepError({ message: "supabase hata" }, { step: "intake" })).not.toThrow();
    expect((sentry.calls[0].error as Error).message).toBe("supabase hata");
  });
});

describe("logNodeFailure → Sentry", () => {
  it("konsol satırı aynı kalır, Sentry'ye adım etiketi ve yalnız kısa kimliklerle gider", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { logNodeFailure } = await import("@/lib/learning/node/shared");
    logNodeFailure("node_complete_path_change_failed", { nodeId: "n-1", prepId: "p-9", note: "öğrencinin uzun cevabı burada " + "x".repeat(80) }, new Error("x"));
    expect(log).toHaveBeenCalledWith("node_complete_path_change_failed", expect.objectContaining({ nodeId: "n-1" }));
    const { hint } = sentry.calls[0];
    expect((hint.tags as Record<string, string>).prep_step).toBe("node_complete");
    expect(hint.extra).toEqual({ prepId: "p-9", nodeId: "n-1" });
    log.mockRestore();
  });
});

describe("hazırlık hattı sağlığı", () => {
  it("eşikler: 10+ başarısız ya da 3+ takılı uyarı, 40+ kritik, okunamazsa bilinmiyor", async () => {
    const { evaluatePrepHealth } = await import("@/lib/learning/prep-health");
    const base = { failedLastHour: 0, staleLeases: 0, stuckDocuments: 0, oldestPendingMinutes: null };
    expect(evaluatePrepHealth(base).level).toBe("ok");
    expect(evaluatePrepHealth({ ...base, failedLastHour: 10 }).level).toBe("warning");
    expect(evaluatePrepHealth({ ...base, staleLeases: 2, stuckDocuments: 1 }).level).toBe("warning");
    expect(evaluatePrepHealth({ ...base, failedLastHour: 40 }).level).toBe("critical");
    expect(evaluatePrepHealth(null).level).toBe("unknown");
    // Bekleyen materyal yalnız bilgi: taranmış kitap bilerek bekler.
    const old = evaluatePrepHealth({ ...base, oldestPendingMinutes: 3 * 24 * 60 });
    expect(old.level).toBe("ok");
    expect(old.detail).toContain("3 gün");
  });

  it("kurucu sağlık kartı ve alarmı: hazırlık uyarısı alarm üretir, düzelince kapanır", async () => {
    const { evaluatePrepHealth } = await import("@/lib/learning/prep-health");
    const { alertsFromChecks, resolvedKeysFromChecks } = await import("@/lib/founder-cockpit/alerts");
    const warning = evaluatePrepHealth({ failedLastHour: 12, staleLeases: 0, stuckDocuments: 0, oldestPendingMinutes: null });
    const alerts = alertsFromChecks([warning], { day: "2026-12-12", breakerJustTriggered: false, spendText: "$0" });
    expect(alerts.map((a) => a.key)).toEqual(["health:prep"]);
    const ok = evaluatePrepHealth({ failedLastHour: 0, staleLeases: 0, stuckDocuments: 0, oldestPendingMinutes: null });
    expect(resolvedKeysFromChecks([ok])).toContain("health:prep");
  });

  it("/api/health/prep yalnız CRON_SECRET ile; anahtarsız 401", async () => {
    vi.stubEnv("CRON_SECRET", "s".repeat(40));
    vi.doMock("@/lib/supabase/server", () => ({ createServiceClient: () => { throw new Error("veritabanına dokunulmamalı"); } }));
    vi.doMock("@/lib/security/security-event", () => ({
      cronDenied: () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }),
    }));
    const { GET } = await import("@/app/api/health/prep/route");
    for (const auth of [undefined, "Bearer yanlis"]) {
      const res = await GET(new Request("https://cortexplus.app/api/health/prep", { headers: auth ? { authorization: auth } : {} }));
      expect(res.status).toBe(401);
    }
    vi.doUnmock("@/lib/supabase/server");
    vi.doUnmock("@/lib/security/security-event");
  });
});

describe("rotalar: maxDuration ve hata yolları", () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
  it("create ve intake 300 sn sürebilir; hata yolları Sentry'ye bildirir", () => {
    for (const file of ["src/app/api/learning/exam-prep/create/route.ts", "src/app/api/learning/exam-prep/intake/route.ts"]) {
      const source = read(file);
      expect(source).toMatch(/export const maxDuration = 300;/);
      expect(source).toContain("reportPrepError(");
    }
    expect(read("src/lib/documents/outline-oneshot.ts")).toContain('code: "outline_generation_failed"');
    expect(read("src/lib/learning/teacher-lesson-run.ts")).toContain('code: "teacher_lesson_failed"');
  });
});

describe("şema farkı betiği (yalnız okur)", () => {
  it("göçlerden beklenen şemayı sırayla çıkarır: tablo, sütun, işlev; silineni düşer", async () => {
    const { expectedSchema } = await import("../../scripts/schema-drift.mjs");
    const result = expectedSchema([
      { sql: `create table if not exists public.a (id uuid primary key, "ad" text, constraint x check (true));\ncreate table auth.users (id uuid);` },
      { sql: `alter table public.a add column if not exists notu text, add column sayi int;\nalter table a drop column ad;\ncreate or replace function public.f(x int) returns int language sql as $$ select 1 $$;` },
      { sql: `create table public.b (id uuid);\ndrop table if exists public.b;\ncreate function g() returns void language sql as $$ $$;\ndrop function if exists public.g();` },
    ]);
    expect([...result.tables.keys()]).toEqual(["a"]);
    expect([...result.tables.get("a")]).toEqual(["id", "notu", "sayi"]);
    expect([...result.functions]).toEqual(["f"]);
  });

  it("betik yazmaz: insert/update/delete/rpc çağrısı yok", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "scripts/schema-drift.mjs"), "utf8");
    // Veritabanı istemcisi hiç kurulmaz; tek ağ isteği OpenAPI açıklamasının GET'i.
    expect(source).not.toMatch(/createClient|\.from\(|\.rpc\(/);
    expect(source.match(/fetch\(/g)).toHaveLength(1);
    expect(source).not.toMatch(/method:\s*"(POST|PATCH|PUT|DELETE)"/);
  });
});
