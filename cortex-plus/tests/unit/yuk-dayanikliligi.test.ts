import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/*
  Yük testi düzeltmeleri (4 Aralık 2026). 50 eşzamanlı öğrencide canlı site çöktü; üç kod kusuru:
  (1) Yazılı denemenin model merdiveni ikinci basamakta gpt-4.1'e geçince her taslak "düşünme düzeyi" alanıyla gitti,
      sağlayıcı 400 ile reddetti, döngü aynı isteği işlev süresi bitene kadar yineledi.
  (2) Ara katman veritabanını 25 sn bekledi; Vercel isteği MIDDLEWARE_INVOCATION_TIMEOUT (504) ile kesti.
  (3) Her API isteği oturumu iki kez (ara katman + rota), hesap satırını ve yönetici RPC'sini ayrı ayrı sordu; ders
      yazılırken 4 sn'de bir gelen yoklama konunun belge kaydını da her seferinde okudu.
*/

vi.mock("server-only", () => ({}));

const ssr = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  getUser: null as null | (() => Promise<unknown>),
  accountActive: null as null | (() => Promise<unknown>),
  getUserCalls: 0,
  signOut: vi.fn(async () => ({ error: null })),
}));

function fakeSupabase() {
  return {
    auth: {
      getUser: () => {
        ssr.getUserCalls += 1;
        return ssr.getUser ? ssr.getUser() : Promise.resolve({ data: { user: ssr.user } });
      },
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: ssr.signOut,
    },
    rpc: (name: string) =>
      name === "current_account_active"
        ? ssr.accountActive
          ? ssr.accountActive()
          : Promise.resolve({ data: true, error: null })
        : Promise.resolve({ data: null, error: null }),
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { primary_role: "student", onboarding_completed_at: "2026-10-01T00:00:00Z", deleted_at: null },
            error: null,
          }),
        }),
      }),
    }),
  };
}
vi.mock("@supabase/ssr", () => ({ createServerClient: () => fakeSupabase() }));

import { reasoningEffortFor } from "@/lib/ai/model-params";
import { guardedFetch, withoutUnsupportedReasoning } from "@/lib/ai/openai-client";
import {
  authStorageKey,
  BUDGET_TIMED_OUT,
  MIDDLEWARE_BUDGET_MS,
  MIDDLEWARE_REFRESH_BUDGET_MS,
  sessionCookieState,
  withinBudget,
} from "@/lib/supabase/middleware-budget";
import { isApiPath, updateSession } from "@/lib/supabase/middleware";
import { NODE_NON_START_ACTIONS } from "@/lib/learning/node/context";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const CHAT = "https://api.openai.com/v1/chat/completions";
const STORAGE_KEY = authStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co")!;

function sessionCookie(expiresAtSeconds: number): string {
  const json = JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: expiresAtSeconds });
  return `base64-${Buffer.from(json, "utf8").toString("base64url")}`;
}

describe("1. düşünme alanı yalnız akıl yürüten modele", () => {
  it("yardımcı: luna alanı alır; merdivendeki gpt-4.1 ve gpt-4o-mini almaz; düzey yoksa hiç", () => {
    expect(reasoningEffortFor("gpt-6-luna", "low")).toEqual({ reasoning_effort: "low" });
    expect(reasoningEffortFor("o4-mini", "medium")).toEqual({ reasoning_effort: "medium" });
    expect(reasoningEffortFor("gpt-4.1", "low")).toEqual({});
    expect(reasoningEffortFor("gpt-4o-mini", "low")).toEqual({});
    expect(reasoningEffortFor("gpt-6-luna", undefined)).toEqual({});
  });

  it("istemcinin son kapısı: akıl yürütmeyen modelin gövdesinden alan çıkar, uzunluk başlığı düşer; luna'ya dokunulmaz", () => {
    const init = {
      method: "POST",
      headers: { "content-length": "99", "content-type": "application/json" },
      body: JSON.stringify({ model: "gpt-4.1", reasoning_effort: "low", verbosity: "low", messages: [] }),
    };
    const out = withoutUnsupportedReasoning(CHAT, init)!;
    const body = JSON.parse(out.body as string);
    expect(body).toEqual({ model: "gpt-4.1", messages: [] });
    expect(new Headers(out.headers).get("content-length")).toBeNull();
    expect(new Headers(out.headers).get("content-type")).toBe("application/json");

    const luna = { method: "POST", body: JSON.stringify({ model: "gpt-6-luna", reasoning_effort: "low", messages: [] }) };
    expect(withoutUnsupportedReasoning(CHAT, luna)).toBe(luna);
    // Metin üretimi dışı uçlar (gömme, ses) olduğu gibi.
    const embed = { method: "POST", body: JSON.stringify({ model: "text-embedding-3-small", reasoning_effort: "low" }) };
    expect(withoutUnsupportedReasoning("https://api.openai.com/v1/embeddings", embed)).toBe(embed);
  });

  it("uçtan uca: sağlayıcı alanı reddetse de merdivendeki modelin isteği geçer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const provider = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if ("reasoning_effort" in body && !/^(gpt-5|gpt-6|o\d)/.test(body.model)) {
        return new Response(JSON.stringify({ error: { message: "Unrecognized request argument supplied: reasoning_effort" } }), { status: 400 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const call = guardedFetch(provider as never, null);
    const response = await call(CHAT, { method: "POST", body: JSON.stringify({ model: "gpt-4o-mini", reasoning_effort: "low", messages: [] }) });
    expect(response.status).toBe(200);
    expect(provider).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("bekçi: kaynakta düşünme alanını koşulsuz yazan çağrı yok", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) {
          const lines = read(path).split("\n");
          lines.forEach((line, index) => {
            const trimmed = line.trim();
            if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
            if (!/reasoning_effort\s*:/.test(line)) return;
            if (path.replace(/\\/g, "/").endsWith("src/lib/ai/model-params.ts")) return;
            // Koşul aynı satırda ya da hemen öncesinde: isReasoningModel(...) ya da ondan türetilmiş `reasoning` bayrağı.
            const window = lines.slice(Math.max(0, index - 3), index + 1).join("\n");
            if (/isReasoningModel\(|\breasoning && /.test(window)) return;
            offenders.push(`${path}:${index + 1}`);
          });
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });

  it("yazılı denemenin merdiveni akıl yürütmeyen modelleri içerir: test motoru yardımcıdan geçer", () => {
    expect(read("src/lib/learning/model-ladder.ts")).toContain("env.OPENAI_ADVANCED_MODEL");
    expect(read("src/lib/learning/teacher-quiz-run.ts")).toContain('reasoningEffortFor(model, "low")');
  });
});

describe("2. ara katmanın zaman tavanı", () => {
  it("tavanlar: normal istek 3,5 sn, oturum yenileme 8 sn (Vercel'in 25 sn sınırının altında)", () => {
    expect(MIDDLEWARE_BUDGET_MS).toBeGreaterThanOrEqual(3_000);
    expect(MIDDLEWARE_BUDGET_MS).toBeLessThanOrEqual(4_000);
    expect(MIDDLEWARE_REFRESH_BUDGET_MS).toBeLessThan(25_000);
  });

  it("bütçe yoksa iş hiç başlamaz; süre dolunca beklenmez, geç gelen hata yutulur", async () => {
    vi.useFakeTimers();
    try {
      const never = vi.fn(() => new Promise<number>(() => undefined));
      expect(await withinBudget(never, 0)).toBe(BUDGET_TIMED_OUT);
      expect(never).not.toHaveBeenCalled();

      let reject: (error: Error) => void = () => undefined;
      const late = withinBudget(() => new Promise<number>((_resolve, fail) => (reject = fail)), 1_000);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await late).toBe(BUDGET_TIMED_OUT);
      reject(new Error("geç hata")); // işlenmemiş ret kalmaz

      expect(await withinBudget(async () => 7, 1_000)).toBe(7);
    } finally {
      vi.useRealTimers();
    }
  });

  it("çerezden oturum durumu: yok, geçerli, yenilenecek; parçalı çerez; PKCE doğrulayıcısı ve başka proje sayılmaz", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const hourLater = Math.floor(now / 1000) + 3_600;
    const soon = Math.floor(now / 1000) + 60;
    expect(sessionCookieState([], now)).toBe("none");
    expect(sessionCookieState([{ name: `${STORAGE_KEY}-code-verifier`, value: "x" }], now, STORAGE_KEY)).toBe("none");
    expect(sessionCookieState([{ name: STORAGE_KEY, value: sessionCookie(hourLater) }], now, STORAGE_KEY)).toBe("valid");
    expect(sessionCookieState([{ name: STORAGE_KEY, value: sessionCookie(soon) }], now, STORAGE_KEY)).toBe("refresh");
    const whole = sessionCookie(hourLater);
    const chunks = [
      { name: `${STORAGE_KEY}.1`, value: whole.slice(20) },
      { name: `${STORAGE_KEY}.0`, value: whole.slice(0, 20) },
    ];
    expect(sessionCookieState(chunks, now, STORAGE_KEY)).toBe("valid");
    expect(sessionCookieState([{ name: STORAGE_KEY, value: "bozuk" }], now, STORAGE_KEY)).toBe("refresh");
    expect(sessionCookieState([{ name: "sb-baskaproje-auth-token", value: sessionCookie(soon) }], now, STORAGE_KEY)).toBe("none");
  });

  describe("istek", () => {
    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      vi.useFakeTimers();
      ssr.user = { id: "u1" };
      ssr.getUser = null;
      ssr.accountActive = null;
      ssr.getUserCalls = 0;
      ssr.signOut.mockClear();
      warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });
    afterEach(() => {
      vi.useRealTimers();
      warn.mockRestore();
    });

    const request = (path: string, expiresInSeconds = 3_600) =>
      new NextRequest(new URL(`https://cortexplus.app${path}`), {
        headers: { cookie: `${STORAGE_KEY}=${sessionCookie(Math.floor(Date.now() / 1000) + expiresInSeconds)}` },
      });

    async function settle<T>(promise: Promise<T>) {
      let done = false;
      void promise.then(() => (done = true));
      return { isDone: () => done, promise };
    }

    it("oturum sorgusu asılı kalırsa 3,5 sn'de istek geçirilir (yönlendirme yok, iz başlıkta)", async () => {
      ssr.getUser = () => new Promise(() => undefined);
      const run = await settle(updateSession(request("/ogretmen")));
      await vi.advanceTimersByTimeAsync(MIDDLEWARE_BUDGET_MS - 100);
      expect(run.isDone()).toBe(false);
      await vi.advanceTimersByTimeAsync(100);
      const response = await run.promise;
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-session-check")).toBe("skipped");
      expect(warn).toHaveBeenCalledWith("middleware_check_timeout", expect.objectContaining({ path: "/ogretmen", step: "user" }));
    });

    it("oturum yenilenirken (belirteç bitmek üzere) 8 sn'ye kadar beklenir: yarıda kesilen yenileme oturumu düşürebilir", async () => {
      ssr.getUser = () => new Promise(() => undefined);
      const run = await settle(updateSession(request("/ogretmen", 30)));
      await vi.advanceTimersByTimeAsync(MIDDLEWARE_BUDGET_MS + 500);
      expect(run.isDone()).toBe(false);
      await vi.advanceTimersByTimeAsync(MIDDLEWARE_REFRESH_BUDGET_MS);
      const response = await run.promise;
      expect(response.headers.get("x-session-check")).toBe("skipped");
      expect(warn).toHaveBeenCalledWith("middleware_check_timeout", expect.objectContaining({ step: "user_refresh" }));
    });

    it("hesap durumu sorgusu asılı kalırsa tavanda geçirilir; kuruluma ya da girişe gönderilmez", async () => {
      ssr.accountActive = () => new Promise(() => undefined);
      const run = await settle(updateSession(request("/deneme-sinavlari")));
      await vi.advanceTimersByTimeAsync(MIDDLEWARE_BUDGET_MS);
      const response = await run.promise;
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-account-check")).toBe("skipped");
      expect(warn).toHaveBeenCalledWith("middleware_check_timeout", expect.objectContaining({ step: "gate" }));
    });

    it("sağlıklı istekte davranış aynı: oturumlu korumalı sayfa geçer, oturumsuz ziyaretçi girişe", async () => {
      const ok = await updateSession(request("/ogretmen"));
      expect(ok.status).toBe(200);
      expect(ok.headers.get("x-session-check")).toBeNull();
      expect(ok.headers.get("x-account-check")).toBeNull();

      ssr.user = null;
      const guest = await updateSession(request("/ogretmen"));
      expect(guest.headers.get("location")).toContain("/giris?next=%2Fogretmen");
    });

    it("askıdaki hesapta çıkış isteği takılırsa oturum çerezleri yanıtta silinir", async () => {
      ssr.accountActive = async () => ({ data: false, error: null });
      ssr.signOut.mockImplementation(() => new Promise(() => undefined));
      const run = await settle(updateSession(request("/ogretmen")));
      await vi.advanceTimersByTimeAsync(MIDDLEWARE_BUDGET_MS);
      const response = await run.promise;
      expect(response.headers.get("location")).toContain("/giris");
      const cleared = response.cookies.get(STORAGE_KEY);
      expect(cleared?.value).toBe("");
      expect(cleared?.maxAge).toBe(0);
    });
  });
});

describe("3. tekrarlı sorgular", () => {
  beforeEach(() => {
    ssr.user = { id: "u1" };
    ssr.getUser = null;
    ssr.getUserCalls = 0;
  });

  it("API isteğinde ara katman oturum sormaz (rota kendisi sorar ve yeniler); CSRF ve mağaza kapısı önce çalışır", async () => {
    expect(isApiPath("/api/credits/wallet")).toBe(true);
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/apiler")).toBe(false);
    const response = await updateSession(new NextRequest(new URL("https://cortexplus.app/api/credits/wallet")));
    expect(response.status).toBe(200);
    expect(ssr.getUserCalls).toBe(0);
    const mw = read("src/lib/supabase/middleware.ts");
    expect(mw.indexOf("if (isApiPath(path)) return supabaseResponse;")).toBeGreaterThan(mw.indexOf("csrfDecision("));
    expect(mw.indexOf("if (isApiPath(path)) return supabaseResponse;")).toBeGreaterThan(mw.indexOf("nativePaymentDecision("));
  });

  it("yol etkinliğinde konunun belge kaydı yalnız açılışta okunur; liste yönlendiricinin eylemleriyle aynı", () => {
    const handler = read("src/lib/learning/node/handler.ts");
    const cases = [...handler.matchAll(/case "([a-z-]+)":/g)].map((match) => match[1]).sort();
    expect([...NODE_NON_START_ACTIONS].sort()).toEqual(cases);
    expect(read("src/lib/learning/node/context.ts")).toContain("if (nodeIdForTopic && !NODE_NON_START_ACTIONS.has(action");
  });
});
