/**
 * L-1 (10 Aralık 2026): sağlamlık ve görünürlük. Telefon bildirimi sınaması, e-posta yedeği, kimliksiz ilk açılış
 * hunisi, yalnız iPhone ve mağaza inceleme hesabı betiği. Güvenlik göçü PGlite'ta `faz2-migrations.test.ts`'te.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

const smtp = vi.hoisted(() => ({
  configured: true,
  sendMail: vi.fn<(mail: Record<string, unknown>) => Promise<undefined>>(async () => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/email/smtp", () => ({
  getSmtpConfig: () =>
    smtp.configured
      ? { host: "smtp.example", port: 587, user: "cortexplus@cortexplus.app", pass: "gizli-parola-123", from: "Cortex Plus <cortexplus@cortexplus.app>" }
      : null,
  createSmtpTransport: () => ({ sendMail: smtp.sendMail }),
}));

describe("e-posta yedeği: Resend kotası dolunca doğrulama e-postası SMTP'den gider", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    smtp.configured = true;
    smtp.sendMail.mockReset();
    smtp.sendMail.mockResolvedValue(undefined);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    process.env.EMAIL_FROM = "Cortex Plus <cortexplus@cortexplus.app>";
    process.env.RESEND_API_KEY = "re_test_key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RESEND_API_KEY;
  });

  it("Resend 429 (günlük kota) → aynı doğrulama e-postası yedek SMTP ile, aynı alıcıya ve aynı bağlantıyla", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => '{"name":"daily_quota_exceeded","message":"You have reached your daily email sending quota."}',
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { sendVerifyEmail } = await import("@/lib/email/mailer");
    const result = await sendVerifyEmail({ to: "ogrenci@example.com", name: "Elif", url: "https://cortexplus.app/api/auth/eposta-dogrula?t=abc" });
    expect(result).toEqual({ ok: true, via: "smtp" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(smtp.sendMail).toHaveBeenCalledTimes(1);
    const mail = smtp.sendMail.mock.calls[0]![0] as { to: string; html: string; text: string };
    expect(mail.to).toBe("ogrenci@example.com");
    expect(mail.html).toContain("https://cortexplus.app/api/auth/eposta-dogrula?t=abc");
    expect(warn).toHaveBeenCalledWith("email_resend_failed", expect.objectContaining({ fallbackSmtp: true }));
    warn.mockRestore();
  });

  it("yedek SMTP denemesi Resend'e hiç gitmez; hata nedeni parolasız döner; tanımlı değilse söyler", async () => {
    const { sendSmtpProbe } = await import("@/lib/email/mailer");
    expect(await sendSmtpProbe({ to: "kurucu@example.com", subject: "s", html: "<p>h</p>", text: "h" })).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
    smtp.sendMail.mockRejectedValueOnce(new Error("535 Auth failed for gizli-parola-123"));
    const failed = await sendSmtpProbe({ to: "kurucu@example.com", subject: "s", html: "<p>h</p>", text: "h" });
    expect(failed.ok).toBe(false);
    expect(JSON.stringify(failed)).not.toContain("gizli-parola-123");
    expect(JSON.stringify(failed)).toContain("535 Auth failed");
    smtp.configured = false;
    expect(await sendSmtpProbe({ to: "kurucu@example.com", subject: "s", html: "<p>h</p>", text: "h" })).toEqual({ ok: false, reason: "smtp_not_configured" });
  });

  it("yönetim kartında iki düğme; eylem yalnız kurucuya ve denetim kaydıyla", () => {
    const page = read("src/app/admin/eposta/page.tsx");
    expect(page).toContain("<SmtpProbeButton />");
    expect(read("src/components/admin/resend-status-card.tsx")).toContain("Yedek SMTP ile kendime deneme gönder");
    const actions = read("src/app/admin/eposta-actions.ts");
    const fn = actions.slice(actions.indexOf("export async function testSmtpDelivery"), actions.indexOf("const lifecycleIds"));
    expect(fn).toContain("checkFounderActor()");
    expect(fn).toContain('action: "email.smtp_probe"');
    expect(read("src/lib/admin/labels.ts")).toContain('"email.smtp_probe"');
  });
});

describe("telefon bildirimi sınama kartı", () => {
  it("satır metni sağlayıcının cevabını taşır; kimlik bilgisi değeri yazılmaz", async () => {
    const { pushTestLine } = await import("@/lib/notifications/push-test-copy");
    expect(pushTestLine({ platform: "ios", configured: false, devices: 0, delivered: 0, failed: 0, removed: 0, reasons: [] })).toBe(
      "iOS · kimlik bilgisi tanımlı değil",
    );
    expect(pushTestLine({ platform: "android", configured: true, devices: 0, delivered: 0, failed: 0, removed: 0, reasons: [] })).toBe(
      "Android · bu hesapta kayıtlı cihaz yok",
    );
    expect(
      pushTestLine({ platform: "android", configured: true, devices: 2, delivered: 1, failed: 0, removed: 1, reasons: ["404 NOT_FOUND Requested entity was not found."] }),
    ).toBe("Android · 2 cihaz · 1 ulaştı · 1 geçersiz anahtar silindi (404 NOT_FOUND Requested entity was not found.)");
  });

  it("deneme yalnız kurucunun kendi cihazlarına, sessiz saat ve tercih kapısı olmadan; geçersiz anahtar silinir", async () => {
    vi.resetModules();
    const sendApns = vi.fn(async () => ({ delivered: 1, invalidTokens: [] as string[], failed: 0, reasons: [] as string[] }));
    const sendFcm = vi.fn(async () => ({ delivered: 0, invalidTokens: ["a-eski"], failed: 0, reasons: ["404 NOT_FOUND"] }));
    vi.doMock("@/lib/notifications/push-apns", () => ({ apnsConfig: () => ({ keyId: "k" }), sendApns }));
    vi.doMock("@/lib/notifications/push-fcm", () => ({ fcmConfig: () => ({ projectId: "p" }), sendFcm }));
    vi.doMock("@/lib/notifications/push", () => ({
      pushPayload: (m: { title: string; body: string; actionUrl?: string }) => ({ title: m.title, body: m.body, url: m.actionUrl ?? null }),
    }));
    const eqCalls: [string, unknown][] = [];
    const deleted: string[][] = [];
    const service = {
      from: () => ({
        select: () => ({
          eq: (col: string, value: unknown) => {
            eqCalls.push([col, value]);
            return {
              limit: async () => ({
                data: [
                  { token: "i-1", platform: "ios" },
                  { token: "a-eski", platform: "android" },
                ],
                error: null,
              }),
            };
          },
        }),
        delete: () => ({ eq: () => ({ in: async (_col: string, tokens: string[]) => (deleted.push(tokens), { error: null }) }) }),
      }),
    };
    const { sendTestPushToSelf, PUSH_TEST_MESSAGE } = await import("@/lib/notifications/push-diagnostics");
    const outcome = await sendTestPushToSelf(service as never, "kurucu-1", {} as NodeJS.ProcessEnv);
    expect(eqCalls).toEqual([["user_id", "kurucu-1"]]);
    expect(outcome.ok).toBe(true);
    expect(outcome.platforms).toEqual([
      { platform: "ios", configured: true, devices: 1, delivered: 1, failed: 0, removed: 0, reasons: [] },
      { platform: "android", configured: true, devices: 1, delivered: 0, failed: 0, removed: 1, reasons: ["404 NOT_FOUND"] },
    ]);
    expect(deleted).toEqual([["a-eski"]]);
    expect(sendApns).toHaveBeenCalledWith({ keyId: "k" }, ["i-1"], { title: PUSH_TEST_MESSAGE.title, body: PUSH_TEST_MESSAGE.body, url: "/ogretmen" });
    vi.doUnmock("@/lib/notifications/push-apns");
    vi.doUnmock("@/lib/notifications/push-fcm");
    vi.doUnmock("@/lib/notifications/push");
    vi.resetModules();
  });

  it("uç yalnız kurucu kapısından geçer (kurucu değilse 404); kokpitte kart ve düğme", () => {
    const route = read("src/app/api/admin/kokpit/test-push/route.ts");
    expect(route).toContain("founderApiGuard()");
    expect(route).toContain("if (!guard.ok) return guard.response;");
    expect(route.indexOf("founderApiGuard()")).toBeLessThan(route.indexOf("sendTestPushToSelf("));
    expect(read("src/lib/founder-cockpit/api-guard.ts")).toContain("status: notFounder ? 404 : 403");
    const page = read("src/app/admin/kokpit/page.tsx");
    expect(page).toContain("<TestPushButton />");
    expect(page).toContain('title="Telefon bildirimi"');
    expect(page).toContain("requireFounderPage()");
    // Kimlik bilgisinin değeri hiçbir yerde gösterilmez: yalnız tanımlı mı.
    const diag = read("src/lib/notifications/push-diagnostics.ts");
    expect(diag).not.toMatch(/APNS_|FCM_|private_key|keyId:/);
  });
});

describe("ilk açılış hunisi (kimliksiz)", () => {
  it("adım listesi first-run.ts'ten: on iki adım + kayıt sayfası", async () => {
    const { FIRST_RUN_METRIC_STEPS, STEP, firstRunStepKey } = await import("@/lib/platform/first-run");
    expect(FIRST_RUN_METRIC_STEPS).toEqual([...Object.keys(STEP), "save"]);
    expect(FIRST_RUN_METRIC_STEPS).toHaveLength(13);
    expect(firstRunStepKey(STEP.welcome)).toBe("welcome");
    expect(firstRunStepKey(STEP.ready)).toBe("ready");
    expect(firstRunStepKey(99)).toBeNull();
  });

  it("gövde denetimi: bilinmeyen adım ve platform reddedilir; sürüm biçim denetlenir ama döndürülmez", async () => {
    const { parseFirstRunMetric } = await import("@/lib/platform/first-run-metric-input");
    expect(parseFirstRunMetric({ step: "welcome", platform: "ios", appVersion: "1.0.3" })).toEqual({ step: "welcome", platform: "ios" });
    expect(parseFirstRunMetric({ step: "save", platform: "android" })).toEqual({ step: "save", platform: "android" });
    expect(parseFirstRunMetric({ step: "welcome", platform: "android", appVersion: null })).toEqual({ step: "welcome", platform: "android" });
    expect(parseFirstRunMetric({ step: "hack", platform: "ios" })).toBeNull();
    // U1 (17 Aralık 2026): web kayıt sihirbazı da sayılır (rota bayrakla yazar); başka platform yok.
    expect(parseFirstRunMetric({ step: "welcome", platform: "web" })).toEqual({ step: "welcome", platform: "web" });
    expect(parseFirstRunMetric({ step: "welcome", platform: "desktop" })).toBeNull();
    expect(parseFirstRunMetric({ step: "welcome", platform: "ios", appVersion: "1.0'; drop" })).toBeNull();
    expect(parseFirstRunMetric({ step: "welcome", platform: "ios", appVersion: 3 })).toBeNull();
    expect(parseFirstRunMetric(null)).toBeNull();
    expect(parseFirstRunMetric([])).toBeNull();
  });

  it("uç yalnız gün, platform ve adımı yazar; geçersiz gövde 400; kapatma anahtarı yazmaz", async () => {
    vi.resetModules();
    const rpc = vi.fn(async () => ({ error: null }));
    vi.doMock("@/lib/supabase/server", () => ({ createServiceClient: () => ({ rpc }) }));
    vi.doMock("@/lib/api/guards", () => ({ guestLimit: async () => null }));
    const { POST } = await import("@/app/api/app/first-run-metric/route");
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      POST(
        new Request("https://cortexplus.app/api/app/first-run-metric", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", cookie: "sb-x=1", ...headers },
          body: JSON.stringify(body),
        }),
      );
    const ok = await post({ step: "goal", platform: "ios", appVersion: "1.0.0" });
    expect(ok.status).toBe(204);
    expect(rpc).toHaveBeenCalledTimes(1);
    const [fn, params] = rpc.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(fn).toBe("bump_first_run_metric");
    expect(Object.keys(params).sort()).toEqual(["p_day", "p_platform", "p_step"]);
    expect(params.p_platform).toBe("ios");
    expect(params.p_step).toBe("goal");
    expect(String(params.p_day)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(params)).not.toMatch(/203\.0\.113|sb-x|1\.0\.0/);

    expect((await post({ step: "bilinmeyen", platform: "ios" })).status).toBe(400);
    expect(rpc).toHaveBeenCalledTimes(1);
    process.env.FIRST_RUN_METRIC = "off";
    expect((await post({ step: "goal", platform: "android" })).status).toBe(204);
    delete process.env.FIRST_RUN_METRIC;
    expect(rpc).toHaveBeenCalledTimes(1);
    vi.doUnmock("@/lib/supabase/server");
    vi.doUnmock("@/lib/api/guards");
    vi.resetModules();
  });

  it("istemci: yalnız uygulamada, her adım bir kez, çerezsiz; hiçbir şey saklamaz", async () => {
    vi.resetModules();
    const native = { on: false, platform: "web" as "web" | "ios" | "android" };
    vi.doMock("@/lib/platform/native", () => ({ isNativeApp: () => native.on, getNativePlatform: () => native.platform }));
    vi.doMock("@/lib/platform/mobile-config-client", () => ({ nativeAppVersion: async () => "1.0.2" }));
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { reportFirstRunStep } = await import("@/lib/platform/first-run-metric");
    reportFirstRunStep("welcome");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).not.toHaveBeenCalled();
    native.on = true;
    native.platform = "android";
    reportFirstRunStep("welcome");
    reportFirstRunStep("welcome");
    reportFirstRunStep("name");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/app/first-run-metric");
    expect(init.credentials).toBe("omit");
    expect(JSON.parse(String(init.body))).toEqual({ step: "welcome", platform: "android", appVersion: "1.0.2" });
    const source = read("src/lib/platform/first-run-metric.ts");
    expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB|Preferences/);
    vi.unstubAllGlobals();
    vi.doUnmock("@/lib/platform/native");
    vi.doUnmock("@/lib/platform/mobile-config-client");
    vi.resetModules();
  });

  it("ilk açılış akışı her adımı ve kayıt sayfasını bildirir", () => {
    const flow = read("src/components/native/first-run/native-first-run.tsx");
    expect(flow).toContain("reportFirstRunStep(key)");
    expect(flow).toContain('if (ui.sheet === "save") reportFirstRunStep("save")');
  });

  it("göç: tablo kimlik taşımaz, tarayıcıya kapalı; sayaç gerçek PostgreSQL'de artar", async () => {
    const sql = read("supabase/migrations/20261210140000_first_run_metric.sql");
    const table = sql.slice(sql.indexOf("CREATE TABLE"), sql.indexOf(");", sql.indexOf("CREATE TABLE")));
    expect(table).not.toMatch(/user_id|device|ip|cookie|version|session|token|email/i);
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/GRANT[^;]*TO (anon|authenticated)/);

    const db = new PGlite();
    await db.exec(`
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    for (const run of [1, 2]) {
      try {
        await db.exec(sql);
      } catch (error) {
        throw new Error(`göç (çalıştırma ${run}): ${(error as Error).message}`);
      }
    }
    for (const step of ["welcome", "welcome", "name"]) {
      await db.query("SELECT public.bump_first_run_metric('2026-12-10'::date, 'ios', $1)", [step]);
    }
    await db.query("SELECT public.bump_first_run_metric('2026-12-10'::date, 'android', 'welcome')");
    const rows = await db.query<{ platform: string; step: string; count: number }>(
      "SELECT platform, step, count FROM public.first_run_metric_daily ORDER BY platform, step",
    );
    expect(rows.rows).toEqual([
      { platform: "android", step: "welcome", count: 1 },
      { platform: "ios", step: "name", count: 1 },
      { platform: "ios", step: "welcome", count: 2 },
    ]);
    await expect(db.query("SELECT public.bump_first_run_metric('2026-12-10'::date, 'web', 'welcome')")).rejects.toThrow();
    const access = await db.query<{ a: boolean; t: boolean; s: boolean }>(
      `SELECT has_function_privilege('anon', 'public.bump_first_run_metric(date, text, text)', 'execute') AS a,
              has_function_privilege('authenticated', 'public.bump_first_run_metric(date, text, text)', 'execute') AS t,
              has_table_privilege('authenticated', 'public.first_run_metric_daily', 'select') AS s`,
    );
    expect(access.rows[0]).toEqual({ a: false, t: false, s: false });
    await db.close();
  });

  it("kokpit hunisi: adım sırasıyla toplar, karşılamaya göre pay", async () => {
    const { buildFunnel, funnelSinceDay } = await import("@/lib/admin/first-run-funnel");
    const funnel = buildFunnel([
      { day: "2026-12-09", platform: "ios", step: "welcome", count: 6 },
      { day: "2026-12-10", platform: "android", step: "welcome", count: 4 },
      { day: "2026-12-10", platform: "ios", step: "name", count: 5 },
      { day: "2026-12-10", platform: "android", step: "save", count: 2 },
      { day: "2026-12-10", platform: "ios", step: "uydurma", count: 50 },
    ]);
    expect(funnel).toHaveLength(13);
    expect(funnel[0]).toMatchObject({ step: "welcome", label: "Karşılama", ios: 6, android: 4, total: 10, share: 100 });
    expect(funnel[1]).toMatchObject({ step: "name", total: 5, share: 50 });
    expect(funnel[12]).toMatchObject({ step: "save", label: "Planı kaydet sayfası", total: 2, share: 20 });
    expect(buildFunnel([])[0]!.share).toBeNull();
    expect(funnelSinceDay("2026-12-10", 30)).toBe("2026-11-11");
    expect(funnelSinceDay("2026-03-01", 2)).toBe("2026-02-28");
  });
});

describe("yalnız iPhone (1.0)", () => {
  it("Xcode projesi yalnız iPhone hedefler; Info.plist'te iPad yönü yok", () => {
    const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
    const families = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ("?)([^";]+)\1;/g)].map((m) => m[2]);
    expect(families.length).toBeGreaterThan(0);
    for (const value of families) expect(value).toBe("1");
    const plist = read("ios/App/App/Info.plist");
    expect(plist).not.toContain("~ipad");
    expect(plist).not.toContain("UIInterfaceOrientationLandscape");
  });
});

describe("mağaza inceleme hesabı betiği", () => {
  it("onaysız ve yanlış projede koşmaz; sırları ortamdan okur; yalnız inceleme işaretli hesaba yazar", () => {
    const script = read("scripts/seed-review-account.mjs");
    expect(script).toContain('process.env.REVIEW_SEED_ONAY !== "evet"');
    expect(script).toContain('PROJECT_REF = "dgjfyewgrukglsehyntc"');
    expect(script).toContain("process.env.REVIEW_ACCOUNT_EMAIL");
    expect(script).toContain("process.env.REVIEW_ACCOUNT_PASSWORD");
    expect(script).toContain("app_metadata?.review !== true");
    expect(script).toContain("email_confirm: true");
    expect(script).toContain('"--remove"');
    // Model çağrısı yok: yalnız kurulum ağacı ve kurulumun kendi ucu.
    expect(script).not.toMatch(/openai|generateJson|chat\/completions/i);
    expect(script).not.toMatch(/console\.log\([^)]*password/i);
  });

  it("paket kredisi ve plan config ile aynı; parola kuralı", async () => {
    const mod = (await import("../../scripts/seed-review-account.mjs")) as {
      REVIEW_PLAN_CREDITS: number;
      REVIEW_PLAN_SLUG: string;
      REVIEW_PLAN_DAYS: number;
      reviewPasswordStrong: (value: string) => boolean;
    };
    const { PLAN_CREDIT_GRANTS } = await import("@/lib/credits/config");
    const plan = PLAN_CREDIT_GRANTS.find((row) => row.slug === mod.REVIEW_PLAN_SLUG)!;
    expect(mod.REVIEW_PLAN_CREDITS).toBe(plan.credits);
    expect(mod.REVIEW_PLAN_DAYS).toBe(plan.days);
    expect(mod.reviewPasswordStrong("kisa")).toBe(false);
    expect(mod.reviewPasswordStrong("hepsikucukharf123")).toBe(false);
    expect(mod.reviewPasswordStrong("Inceleme-Hesabi-2026")).toBe(true);
  });

  it("örnek hazırlığın gövdesi resmî kurulum ağacından ve kurulumun kendi doğrulamasından geçer", async () => {
    const { reviewPrepBody, REVIEW_UNIT_COUNT } = (await import("../../scripts/seed-review-account.mjs")) as {
      reviewPrepBody: (tree: unknown, examDate: string) => {
        topics: string[];
        learningPreferences: { officialPlan: { units: { unitId: string; codes: string[]; topic: string }[] } };
      };
      REVIEW_UNIT_COUNT: number;
    };
    const { buildSetupTree, verifyPlannedUnits } = await import("@/lib/curriculum/official-setup");
    const body = reviewPrepBody(buildSetupTree("yks"), "2027-02-08");
    const units = body.learningPreferences.officialPlan.units;
    expect(units).toHaveLength(REVIEW_UNIT_COUNT);
    expect(verifyPlannedUnits(units)).toHaveLength(units.length);
    expect(body.topics).toEqual(units.map((u) => u.topic));
    for (const unit of units) expect(unit.unitId).toMatch(/^[a-z0-9-]{3,60}#\d{1,3}$/);
  });
});
