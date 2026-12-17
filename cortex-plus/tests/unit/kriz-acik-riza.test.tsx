// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/*
  Güvenlik kaydı için açık rıza ve 17 Aralık 2026 hukuki paketi (Burhan: "onay alınması gereken her şeyin onayı
  alınsın"). Kendine zarar verme işaretinin kişiye bağlı kaydı yalnız ayrı, isteğe bağlı açık rızayla; 24 saat sonra
  silinir; geri alınınca hemen silinir. Yardım hattı herkese aynen gösterilir (anlık denetim).
*/

vi.mock("server-only", () => ({}));

type Call = { table: string; op: string; filters: string[]; payload?: unknown };
function fakeService(rows: { evidence: unknown }[] | "error", calls: Call[]) {
  return {
    from(table: string) {
      const call: Call = { table, op: "select", filters: [] };
      calls.push(call);
      const builder: Record<string, unknown> = {};
      const chain = (name: string) => (...args: unknown[]) => {
        call.filters.push(`${name}:${args.map(String).join(",")}`);
        return builder;
      };
      for (const name of ["select", "eq", "order", "limit", "or", "lt", "is"]) builder[name] = chain(name);
      builder.insert = (payload: unknown) => {
        call.op = "insert";
        call.payload = payload;
        return Promise.resolve({ error: null });
      };
      builder.delete = () => {
        call.op = "delete";
        return builder;
      };
      builder.then = (resolve: (value: unknown) => void) =>
        resolve(rows === "error" ? { data: null, error: { message: "x" }, count: null } : { data: rows, error: null, count: 2 });
      return builder;
    },
  };
}

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("güvenlik kaydı için açık rıza", async () => {
  const mod = await import("@/lib/legal/safety-consent");

  it("yalnız kendine zarar verme işareti sayılır", () => {
    expect(mod.isSafetySignal({ signal: "moderation", scope: "chat-support" })).toBe(true);
    expect(mod.isSafetySignal({ signal: "moderation", scope: "board", metadata: { outcome: "support" } })).toBe(true);
    expect(mod.isSafetySignal({ signal: "moderation", scope: "chat", metadata: { outcome: "block" } })).toBe(false);
    expect(mod.isSafetySignal({ signal: "rate_limit", scope: "chat-support" })).toBe(false);
  });

  it("en son karar okunur; kayıt yoksa sorulur, okunamazsa null", async () => {
    expect(await mod.loadSafetyConsent(fakeService([], []) as never, "u1")).toBe("unknown");
    expect(await mod.loadSafetyConsent(fakeService([{ evidence: { granted: true } }], []) as never, "u1")).toBe("granted");
    expect(await mod.loadSafetyConsent(fakeService([{ evidence: { granted: false } }], []) as never, "u1")).toBe("refused");
    expect(await mod.loadSafetyConsent(fakeService("error", []) as never, "u1")).toBeNull();
  });

  it("geri alınınca karar kaydedilir ve var olan işaret kayıtları silinir; verilince silinmez", async () => {
    const calls: Call[] = [];
    expect(await mod.recordSafetyConsent(fakeService([], calls) as never, { userId: "u1", granted: false, ip: "1.2.3.4" })).toBe(true);
    const insert = calls.find((call) => call.op === "insert")!;
    expect(insert.table).toBe("consent_records");
    expect(insert.payload).toMatchObject({ consent_type: "acik_riza_guvenlik", version: "2026-12-17", evidence: { granted: false } });
    expect(JSON.stringify(insert.payload)).not.toContain("1.2.3.4");
    const del = calls.find((call) => call.op === "delete")!;
    expect(del.table).toBe("abuse_events");
    expect(del.filters).toContain("eq:user_id,u1");

    const granted: Call[] = [];
    await mod.recordSafetyConsent(fakeService([], granted) as never, { userId: "u1", granted: true, ip: null });
    expect(granted.some((call) => call.op === "delete")).toBe(false);
  });

  it("günlük bakım 24 saati geçen işaretleri ve 2 yılı geçen bağsız cihaz özetlerini siler", async () => {
    const calls: Call[] = [];
    const now = new Date("2026-12-17T12:00:00Z");
    const result = await mod.sweepSensitiveRecords(fakeService([], calls) as never, now);
    expect(result).toEqual({ safety: 2, devices: 2 });
    const [safety, devices] = calls;
    expect(safety!.table).toBe("abuse_events");
    expect(safety!.filters).toContain("lt:created_at,2026-12-16T12:00:00.000Z");
    expect(devices!.table).toBe("device_rewards");
    expect(devices!.filters).toContain("is:user_id,null");
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("await sweepSensitiveRecords(service, now)");
  });
});

describe("kayıt yalnız açık rızayla yazılır", () => {
  const inserts: unknown[] = [];
  let consentRows: { evidence: unknown }[] = [];
  beforeEach(() => {
    inserts.length = 0;
    vi.resetModules();
    vi.doMock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true }) }));
    vi.doMock("@/lib/supabase/server", () => ({
      createServiceClient: () => ({
        from(table: string) {
          if (table === "consent_records") return fakeService(consentRows, []).from(table);
          return { insert: async (payload: unknown) => (inserts.push(payload), { error: null }) };
        },
      }),
    }));
  });
  afterEach(() => vi.doUnmock("@/lib/supabase/server"));

  it("rıza yoksa işaret yazılmaz; başka kötüye kullanım kayıtları aynen yazılır", async () => {
    consentRows = [];
    const { recordAbuse } = await import("@/lib/abuse/record");
    await recordAbuse({ signal: "moderation", severity: "high", scope: "chat-support", userId: "u1", metadata: { outcome: "support" } });
    await recordAbuse({ signal: "moderation", severity: "high", scope: "chat", userId: "u1", metadata: { outcome: "support", categories: ["self-harm"] } });
    expect(inserts).toEqual([]);
    await recordAbuse({ signal: "moderation", severity: "high", scope: "chat", userId: "u1", metadata: { outcome: "block" } });
    expect(inserts).toHaveLength(1);
  });

  it("rıza verildiyse işaret yazılır; oturumsuz işaret hiç yazılmaz", async () => {
    consentRows = [{ evidence: { granted: true } }];
    const { recordAbuse } = await import("@/lib/abuse/record");
    await recordAbuse({ signal: "moderation", severity: "high", scope: "chat-support", userId: "u1", metadata: { outcome: "support" } });
    expect(inserts).toHaveLength(1);
    await recordAbuse({ signal: "moderation", severity: "high", scope: "chat-support", metadata: { outcome: "support" } });
    expect(inserts).toHaveLength(1);
  });
});

describe("onay kapısı", async () => {
  const { ConsentGateDialog } = await import("@/components/legal/consent-gate");
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("yalnız güvenlik sorusu varsa kutu işaretsiz gelir; karar sunucuya gider", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, missing: [], ageNeeded: false, safetyAsk: false })));
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn();
    render(<ConsentGateDialog state={{ missing: [], ageNeeded: false, safetyAsk: true }} onDone={onDone} />);
    const box = (await screen.findByRole("checkbox", { name: /Güvenlik kaydı için açık rıza/ })) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet ve devam et" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ safety: true });
  });
});

describe("hukuki metinler (17 Aralık 2026)", async () => {
  const { KVKK_SECTIONS } = await import("@/lib/legal/kvkk-text");
  const { TERMS_SECTIONS } = await import("@/lib/legal/terms-text");
  const { COOKIE_ROWS } = await import("@/lib/legal/cookie-text");
  const { LEGAL_VERSIONS, COOKIE_POLICY_VERSION } = await import("@/lib/legal/versions");
  const kvkk = KVKK_SECTIONS.flatMap((section) => section.body).join("\n");
  const terms = TERMS_SECTIONS.flatMap((section) => [section.heading, ...section.body]).join("\n");

  it("aydınlatma: cihaz özeti, güvenlik denetimi, m.6 açık rıza, davet, saklama süreleri", () => {
    expect(LEGAL_VERSIONS.kvkk_aydinlatma).toBe("2026-12-17");
    for (const phrase of ["ANDROID_ID", "SHA-256", "Özel nitelikli kişisel veri için açık rıza (m.6)", "24 saat", "en çok 2 yıl", "Davet:"]) {
      expect(kvkk).toContain(phrase);
    }
  });

  it("koşullar: Go tek seferlik, 7 gün önceden duyuru, günlük kredi devretmez, davet, 112", () => {
    for (const phrase of ["Go yedi gün geçerli, tek seferlik", "en az 7 gün önce", "devretmez", "Davet ödülleri", "112", "geri alınır"]) {
      expect(terms).toContain(phrase);
    }
  });

  it("çerez politikası cp_did'i zorunlu çerez olarak yazar", () => {
    expect(COOKIE_POLICY_VERSION).toBe("2026-12-17");
    expect(COOKIE_ROWS.find((row) => row.name === "cp_did")?.category).toBe("zorunlu");
  });
});
