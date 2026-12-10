import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getGate, gateFromRefusal } from "@/lib/entitlements/gate";
import { ACTION_CODE, actionCost } from "@/lib/entitlements/config";
import { actionCreditCost } from "@/lib/credits/config";
import type { Action, EntitlementSnapshot } from "@/lib/entitlements/types";

/*
  Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): kapı her planda tek koşula bakar, kredi yetiyor mu. Paket kilidi
  (Plus'a özel iş, ücretsiz sayaç, ilk ders, konu kilidi, hazırlık sayısı) yok. Eski hak sistemi bekçilerinin
  (hak-sistemi, free-meters, ilk-ders-dongusu, ucretsiz-tek-ders, sinav-sabahi-plus) yerine.
*/

const ALL = Object.keys(ACTION_CODE) as Action[];
const snapshot = (over: Partial<EntitlementSnapshot> = {}): EntitlementSnapshot => ({ plan: "free", balance: 0, ...over });

describe("kapı: kredi yeterliliği", () => {
  it("eylem bedelleri config.ts'ten", () => {
    for (const action of ALL) {
      const code = ACTION_CODE[action];
      expect(actionCost(action), action).toBe(code ? (actionCreditCost(code) ?? 0) : 0);
    }
  });

  it("ücretsiz hesap kredisi yetiyorsa her işi açar (Plus'a özel iş yok)", () => {
    for (const action of ALL) {
      const gate = getGate(snapshot({ balance: 100 }), action);
      expect(gate.state, action).not.toBe("locked");
    }
  });

  it("kredi yetmezse kilit nedeni yalnız insufficient_credits; bedelsiz iş açık", () => {
    for (const action of ALL) {
      const gate = getGate(snapshot({ balance: 0 }), action);
      if (actionCost(action) === 0) expect(gate.state, action).toBe("open");
      else expect(gate, action).toMatchObject({ state: "locked", reason: "insufficient_credits" });
    }
  });

  it("ücretli planda Paket Kredisi + Ek Kredi birlikte sayılır", () => {
    const plus = snapshot({ plan: "plus", balance: 2, quota: { remaining: 3, allowance: 600, usedPercent: 99 } });
    expect(getGate(plus, "lesson.create")).toMatchObject({ state: "limited", remaining: 1 });
    const empty = snapshot({ plan: "plus", balance: 0, quota: { remaining: 0, allowance: 600, usedPercent: 100 } });
    expect(getGate(empty, "lesson.create")).toMatchObject({ state: "locked", reason: "insufficient_credits" });
  });

  it("kurucu her işi açar; maliyet sigortaları yalnız ücretsizde", () => {
    for (const action of ALL) expect(getGate(snapshot({ plan: "founder" }), action).state).toBe("open");
    expect(getGate(snapshot({ balance: 100, spendCap: true }), "lesson.create")).toMatchObject({ reason: "spend_cap" });
  });

  it("402 gövdesindeki kapı yalnız kredi ve sigorta kodlarından", () => {
    expect(gateFromRefusal("INSUFFICIENT_CREDITS")).toMatchObject({ state: "locked", reason: "insufficient_credits" });
    expect(gateFromRefusal("spend_cap_free")).toMatchObject({ reason: "spend_cap" });
    for (const old of ["free_lesson_limit", "free_topic_limit", "premium_required", "free_prep_limit"]) {
      expect(gateFromRefusal(old), old).toBeNull();
    }
  });
});

describe("Sınav Sabahı Kağıdı sayfası", () => {
  const root = path.resolve(__dirname, "../..");
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");

  it("kilit Plus değil kredi: ödenmediyse 'Aç (3 Kredi)' kartı, kâğıt kapıdan sonra yüklenir", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/sinav-sabahi/page.tsx");
    expect(page).not.toContain("plusOnlyLocked");
    expect(page.indexOf("cramSheetUnlocked(")).toBeGreaterThan(0);
    expect(page.indexOf("cramSheetUnlocked(")).toBeLessThan(page.indexOf("loadCramSheet(service"));
    expect(page).toContain("CramSheetUnlock");
    expect(page).toContain('export const dynamic = "force-dynamic"');
    expect(page).not.toMatch(/<Suspense/);
  });

  it("açma ucu sahipliği denetler ve standart 402 döner", () => {
    const route = read("src/app/api/learning/exam-prep/cram-sheet/route.ts");
    expect(route).toContain("unlockCramSheet");
    expect(route).toContain("creditRefusalResponse");
    expect(route).toMatch(/export async function POST/);
  });

  it("hazırlık sayfasındaki bağlantıda Plus rozeti yok", () => {
    expect(read("src/components/parity/exam-prep-home.tsx")).not.toContain("cramSheetLocked");
    expect(read("src/components/parity/prep-share-tools.tsx")).not.toContain("plus-only-gate");
  });
});

// hak-sistemi.test.ts'ten taşındı: plan okuyan yeni bileşen hak kapısından geçmeli.
describe("bekçi: yeni plan okuyan bileşen yok", () => {
  it("lib/entitlements dışında yeni `planIdentity` okuyucusu eklenmedi", () => {
    const root = path.resolve(__dirname, "../..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(tsx?|jsx?)$/.test(name)) files.push(path.relative(root, full).split(path.sep).join("/"));
      }
    };
    for (const dir of ["src/components", "src/app"]) walk(path.join(root, dir));
    const readers = files.filter((f) => /\bplanIdentity\(/.test(readFileSync(path.join(root, f), "utf8"))).sort();
    // 10 Aralık 2026 (PR-5): mobil galerinin profil fikstürü de okur (yalnız test fikstürü, E2E_FIXTURE=1).
    expect(readers).toEqual(
      ["src/app/e2e/mobil/[ekran]/gallery-pr5.tsx", "src/app/e2e/profil/fixture.tsx", "src/app/profil/page.tsx", "src/components/parity/sor-shell.tsx"].sort(),
    );
  });
});
