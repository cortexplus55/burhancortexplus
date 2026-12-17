import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/* G9 (17 Aralık 2026): toplu küçük güvenlik işleri. */

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));
vi.mock("@sentry/nextjs", () => sentry);
const refunds = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/lib/credits/service", async (orig) => ({
  ...(await orig<typeof import("@/lib/credits/service")>()),
  refundCreditsByKey: vi.fn(async (_service: unknown, input: { originalIdempotencyKey: string }) => {
    refunds.calls.push(input.originalIdempotencyKey);
    return { ok: true, refunded: 2 };
  }),
}));

afterEach(() => {
  sentry.captureMessage.mockReset();
  refunds.calls = [];
});

const read = (file: string) => readFileSync(file, "utf8");

describe("1. hız sınırı: Redis yokken pahalı uç reddedilir", () => {
  it("kapı K0'ın yardımcısını ve bayrağı kullanır; altı pahalı uç işaretli", () => {
    const guards = read("src/lib/api/guards.ts");
    expect(guards).toContain("if (options.expensive && !isAdmin && !sharedCounterAvailable())");
    expect(guards).toContain("isFeatureEnabled(service, RATE_LIMIT_STRICT_FLAG, user.id)");
    expect(guards).toContain('code: "rate_limit_unavailable"');
    const marked = [
      "src/app/api/learning/board/route.ts",
      "src/app/api/learning/exam-prep/video/route.ts",
      "src/app/api/learning/exam-prep/podcast/route.ts",
      "src/app/api/learning/podcast/generate/route.ts",
      "src/app/api/learning/exam-prep/mock-exam/route.ts",
      "src/app/api/learning/exam/generate/route.ts",
    ];
    for (const file of marked) expect(read(file), file).toContain("expensive: true");
    // Yol ucunun ilerleme yoklaması aynı uca gittiği için işaretli değil (kredi ayırmasında durur).
    expect(read("src/app/api/learning/exam-prep/node/route.ts")).not.toContain("expensive: true");
  });

  it("Sentry uyarısı tür başına 5 dakikada bir", async () => {
    const { reportRateLimitDegraded, resetRateLimitAlertsForTest, RATE_LIMIT_ALERT_INTERVAL_MS } = await import("@/lib/abuse/rate-limit-alert");
    resetRateLimitAlertsForTest();
    expect(reportRateLimitDegraded("expensive_rejected", "board", 1_000)).toBe(true);
    expect(reportRateLimitDegraded("expensive_rejected", "board", 2_000)).toBe(false);
    expect(reportRateLimitDegraded("expensive_rejected", "podcast", 2_000)).toBe(true);
    expect(reportRateLimitDegraded("expensive_rejected", "board", 1_000 + RATE_LIMIT_ALERT_INTERVAL_MS)).toBe(true);
    expect(sentry.captureMessage).toHaveBeenCalledTimes(3);
    expect(sentry.captureMessage.mock.calls[0]?.[1]).toMatchObject({ level: "warning", tags: { area: "rate_limit", kind: "expensive_rejected", scope: "board" } });
  });

  it("kesici canlıda açılınca da uyarı", () => {
    const limiter = read("src/lib/rate-limit.ts");
    expect(limiter).toContain('if (process.env.VERCEL_ENV === "production")');
    expect(limiter).toContain('module.reportRateLimitDegraded("memory_fallback", null)');
  });
});

describe("2. CSP nonce", () => {
  it("bilinçli olarak yapılmadı: script-src bugünkü gibi (karar DEVIR.md ve PR'da)", () => {
    expect(read("src/lib/security/csp.ts")).toContain(`const script = ["'self'", "'unsafe-inline'", POSTHOG, POSTHOG_ASSETS];`);
  });
});

describe("3. CI", () => {
  const root = path.resolve("..");
  const workflows = readdirSync(path.join(root, ".github/workflows")).filter((name) => name.endsWith(".yml"));

  it("her iş akışında üst düzey izin bloğu", () => {
    for (const name of workflows) {
      expect(read(path.join(root, ".github/workflows", name)), name).toMatch(/^permissions:\r?\n  contents: read/m);
    }
  });

  it("npm audit kapısı, gitleaks, Dependabot ve temiz veritabanı işi", () => {
    const ci = read(path.join(root, ".github/workflows/ci.yml"));
    expect(ci).toContain("node scripts/audit-gate.mjs");
    expect(ci).toContain("zricethezav/gitleaks:");
    expect(existsSync(path.join(root, ".github/dependabot.yml"))).toBe(true);
    const clean = read(path.join(root, ".github/workflows/goc-temiz.yml"));
    expect(clean).toContain("supabase db start --workdir");
    expect(clean).toContain("-v ON_ERROR_STOP=1");
    const allow = JSON.parse(read("scripts/audit-allowlist.json")) as { package: string; reason: string; until: string }[];
    for (const entry of allow) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("4. örnek ekranlar canlıda 404", () => {
  it("yardımcı: yalnız E2E_FIXTURE=1 ve canlı değilse", async () => {
    const { e2eFixturesEnabled, isE2eFixturePath } = await import("@/lib/e2e-fixture");
    expect(e2eFixturesEnabled({ E2E_FIXTURE: "1" })).toBe(true);
    expect(e2eFixturesEnabled({ E2E_FIXTURE: "1", VERCEL_ENV: "production" })).toBe(false);
    expect(e2eFixturesEnabled({})).toBe(false);
    expect(isE2eFixturePath("/e2e/ana-ekran")).toBe(true);
    expect(isE2eFixturePath("/api/e2e/realtime-session/x")).toBe(true);
    expect(isE2eFixturePath("/e2eX")).toBe(false);
  });

  it("bütün örnek sayfalar yardımcıyı kullanır; ara katman canlıda keser", () => {
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, name.name);
        if (name.isDirectory()) walk(full);
        else if (name.name === "page.tsx") pages.push(full);
      }
    };
    walk("src/app/e2e");
    expect(pages.length).toBeGreaterThan(50);
    for (const page of pages) {
      const text = read(page);
      expect(text, page).toContain("if (!e2eFixturesEnabled()) notFound();");
      expect(text, page).not.toContain("process.env.E2E_FIXTURE");
    }
    expect(read("src/middleware.ts")).toContain('process.env.VERCEL_ENV === "production" && isE2eFixturePath(request.nextUrl.pathname)');
  });
});

describe("5. toplu çözüm: başladı işareti veritabanında", () => {
  type Rows = { starts: string[]; startsError?: { message: string; code?: string } | null; ledger: string[] };
  function service(rows: Rows) {
    return {
      from: (table: string) => {
        if (table === "solve_question_starts") {
          return {
            upsert: async () => ({ error: rows.startsError ?? null }),
            select: () => ({
              eq: (_column: string, key: string) => ({
                maybeSingle: async () =>
                  rows.startsError ? { data: null, error: rows.startsError } : { data: rows.starts.includes(key) ? { charge_key: key } : null, error: null },
              }),
            }),
          };
        }
        if (table === "credit_ledger") {
          return { select: () => ({ eq: () => ({ in: async () => ({ data: rows.ledger.map((key) => ({ idempotency_key: key })), error: null }) }) }) };
        }
        throw new Error(table);
      },
    } as never;
  }

  it("veritabanında işareti olan soru iade edilmez; olmayan edilir", async () => {
    const { releaseUnstartedQuestions, questionChargeKey, resetSolveStartMarksForTests } = await import("@/lib/solve/solve-batch");
    resetSolveStartMarksForTests();
    const started = questionChargeKey("u1", "b1", "1");
    const idle = questionChargeKey("u1", "b1", "2");
    const released = await releaseUnstartedQuestions(service({ starts: [started], ledger: [started, idle] }), "u1", { batchId: "b1", questions: ["1", "2"] });
    expect(released).toEqual(["2"]);
    expect(refunds.calls).toEqual([idle]);
  });

  it("tablo var ama okunamıyorsa iade yok; tablo yoksa eski yol", async () => {
    const { releaseUnstartedQuestions, questionChargeKey, resetSolveStartMarksForTests } = await import("@/lib/solve/solve-batch");
    resetSolveStartMarksForTests();
    const key = questionChargeKey("u1", "b2", "1");
    expect(
      await releaseUnstartedQuestions(service({ starts: [], startsError: { message: "timeout", code: "57014" }, ledger: [key] }), "u1", { batchId: "b2", questions: ["1"] }),
    ).toEqual([]);
    expect(
      await releaseUnstartedQuestions(service({ starts: [], startsError: { message: 'relation "solve_question_starts" does not exist', code: "42P01" }, ledger: [key] }), "u1", {
        batchId: "b2",
        questions: ["1"],
      }),
    ).toEqual(["1"]);
  });

  it("göç dosyası: tarayıcıya izin yok, hesap silmede silinir", () => {
    const sql = read("supabase/migrations/20261217160000_solve_question_starts.sql");
    expect(sql).toContain("REVOKE ALL ON public.solve_question_starts FROM PUBLIC, anon, authenticated;");
    expect(read("src/lib/privacy/account-deletion.ts")).toContain('"solve_question_starts"');
  });
});

describe("6. eklentiler extensions şemasına", () => {
  it("koşullu taşıma; pg_net yeniden kurulur; vector'u adla arayan işlevin arama yolu", () => {
    const sql = read("supabase/migrations/20261217161000_extensions_schema.sql");
    expect(sql).toContain("ALTER EXTENSION vector SET SCHEMA extensions;");
    expect(sql).toContain("ALTER EXTENSION pg_trgm SET SCHEMA extensions;");
    expect(sql).toContain("CREATE EXTENSION pg_net WITH SCHEMA extensions;");
    expect(sql).toContain("SET search_path = public, extensions, pg_temp");
  });
});
