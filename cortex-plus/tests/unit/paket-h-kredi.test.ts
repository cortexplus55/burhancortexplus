import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ACTION_CODES, CODE_SEEDED_RULE_NOTE, CREDIT_PRICE_TABLE, creditRuleSeed } from "@/lib/credits/price-table";
import { actionCreditCost } from "@/lib/credits/config";
import type { ActionCode } from "@/lib/env";

vi.mock("server-only", () => ({}));

const { getActionCost } = await import("@/lib/credits/service");
const { probeCreditRules, probeSchema } = await import("@/lib/admin/schema-probe");

/*
  Paket H — kredi kuralı yedeği (29 Ekim 2026) ve Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı).

  Merkezi Kredi'den beri tutar koddan gelir (`src/lib/credits/config.ts`, tek kaynak) ve `credit_reserve_amount`'a
  verilir; `credit_rules` yalnız yönetim görünümünün aynasıdır. Eksik ya da ayrışan ayna satırı işleri düşürmez
  (eski "invalid_action (409)" yolu ve koddan ekleme yedeği kalktı). Ders-bağımsız: senaryolar matematik, tıp,
  hukuk ve iktisattan; kod hiçbir derse özel bir şey bilmez.
*/

const seedOf = (code: ActionCode) => ({
  action_code: code,
  credit_cost: CREDIT_PRICE_TABLE[code].credits,
  model_tier: "standard",
  description: CODE_SEEDED_RULE_NOTE,
  active: true,
});

describe("fiyat tablosu: çalışma zamanı listesi ve tohum", () => {
  it("ACTION_CODES tablonun bütün anahtarları", () => {
    expect([...ACTION_CODES].sort()).toEqual(Object.keys(CREDIT_PRICE_TABLE).sort());
  });

  it("tohum yalnız fiyat tablosundan: bedel, standart kademe, işaretli açıklama, açık", () => {
    for (const code of ACTION_CODES) {
      expect(creditRuleSeed(code)).toEqual(seedOf(code));
    }
    expect(CODE_SEEDED_RULE_NOTE).toMatch(/göç/);
  });

  it("servis credit_rules'a yazmaz ve okumaz (tutar koddan)", () => {
    const src = readFileSync("src/lib/credits/service.ts", "utf8");
    expect(src).not.toMatch(/from\("credit_rules"\)[\s\S]{0,80}\.(update|insert|upsert)\(/);
  });
});

describe("getActionCost: tutar tek kaynaktan", () => {
  it("matematik, tıp, hukuk: her kod config.ts bedeli; veritabanına gidilmez", async () => {
    const service = { from: vi.fn(), rpc: vi.fn() };
    for (const code of ["STUDY_PLAN_GENERATE", "PODCAST_GENERATE", "ORAL_EXAM_GENERATE"] as const) {
      expect(await getActionCost(service as never, code)).toBe(actionCreditCost(code));
    }
    expect(service.from).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
  });
});

describe("probeCreditRules: yönetim aynası", () => {
  type Rule = { credit_cost?: number; active?: boolean; description?: string | null };

  function probeService(rules: Partial<Record<ActionCode, Rule>>, options: { readError?: { message: string } } = {}) {
    return {
      from: (table: string) => ({
        select: () => ({
          limit: async () => {
            if (table !== "credit_rules") return { data: [], error: null };
            if (options.readError) return { data: null, error: options.readError };
            return {
              data: Object.entries(rules).map(([action_code, rule]) => ({ action_code, active: true, description: null, ...rule })),
              error: null,
            };
          },
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      }),
      rpc: vi.fn(async () => ({ data: null, error: null })),
    } as never;
  }

  const fullTable = (): Partial<Record<ActionCode, Rule>> =>
    Object.fromEntries(ACTION_CODES.map((code) => [code, { credit_cost: CREDIT_PRICE_TABLE[code].credits }]));

  const row = (checks: Awaited<ReturnType<typeof probeCreditRules>>, part: string) =>
    checks.find((check) => check.name.includes(part))!;

  it("sağlıklı canlıda iki satır, ikisi de yeşil ve kritik değil", async () => {
    const checks = await probeCreditRules(probeService(fullTable()));
    expect(checks.map((check) => check.name)).toEqual(["Kredi kuralı aynası (credit_rules)", "Koddan eklenmiş kural"]);
    expect(checks.every((check) => check.ok && !check.critical)).toBe(true);
  });

  it("iktisat: eksik ya da kapalı ayna satırı işleri düşürmez (uyarı da değil, tutar koddan)", async () => {
    const rules = fullTable();
    delete rules.SKETCH_VIDEO_GENERATE;
    rules.ORAL_EXAM_GENERATE = { credit_cost: 4, active: false };
    const checks = await probeCreditRules(probeService(rules));
    expect(checks.every((check) => !check.critical)).toBe(true);
  });

  it("tıp: bedel farkı uyarı satırında adıyla, kritik değil", async () => {
    const rules = fullTable();
    rules.PODCAST_GENERATE = { credit_cost: 99 };
    const drift = row(await probeCreditRules(probeService(rules)), "aynası");
    expect(drift).toMatchObject({ ok: false, critical: false });
    expect(drift.detail).toContain(`PODCAST_GENERATE: aynada 99, kod ${CREDIT_PRICE_TABLE.PODCAST_GENERATE.credits}`);
  });

  it("matematik: koddan eklenmiş eski satır uyarı", async () => {
    const rules = fullTable();
    rules.SKETCH_VIDEO_GENERATE = { credit_cost: CREDIT_PRICE_TABLE.SKETCH_VIDEO_GENERATE.credits, description: `${CODE_SEEDED_RULE_NOTE} (test)` };
    const seeded = row(await probeCreditRules(probeService(rules)), "Koddan eklenmiş");
    expect(seeded).toMatchObject({ ok: false, critical: false });
    expect(seeded.detail).toContain("SKETCH_VIDEO_GENERATE");
  });

  it("okuma hatası tek 'okunamadı' uyarı satırı, kritik değil", async () => {
    const checks = await probeCreditRules(probeService(fullTable(), { readError: { message: "permission denied" } }));
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ ok: false, critical: false });
    expect(checks[0]!.detail).toContain("okunamadı");
  });

  it("probeSchema aynayı taşır; ayna eksikliği kritikler arasında değil", async () => {
    const rules = fullTable();
    delete rules.VIDEO_GENERATE;
    const checks = await probeSchema(probeService(rules));
    expect(checks.filter((check) => check.name === "Kredi kuralı aynası (credit_rules)")).toHaveLength(1);
    expect(checks.filter((check) => check.critical && !check.ok).map((check) => check.name)).not.toContain("Kredi kuralı aynası (credit_rules)");
  });
});

describe("belgeler kuralı söylüyor", () => {
  it("KREDI-SISTEMI.md 'Değişirse' ve yanlis-kredi.md yeni eylem kodu kuralını yazıyor", () => {
    const kredi = readFileSync("../docs/delivery/KREDI-SISTEMI.md", "utf8");
    const section = kredi.slice(kredi.indexOf("## Değişirse"));
    expect(section).toContain("ON CONFLICT (action_code) DO UPDATE");
    expect(section).toContain("plus_only_action");
    expect(section).toMatch(/var olan satırı ezmez/);
    const ops = readFileSync("../docs/ops/yanlis-kredi.md", "utf8");
    expect(ops).toContain("Kredi kuralı satırları");
    expect(ops).toContain("invalid_action");
  });
});
