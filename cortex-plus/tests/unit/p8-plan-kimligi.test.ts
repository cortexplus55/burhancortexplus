import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAN_DISPLAY_NAMES, PLAN_UPGRADE_LABEL, planIdentity } from "@/lib/student/plan-identity";
import { lockLabel } from "@/components/entitlements/gate";
import { fixtureAccount } from "@/app/e2e/ana-ekran/fixture";
import { UI_V2_KEYS } from "@/lib/ui-v2/flags";

/*
  P8 (17 Aralık 2026, denetim planı): plan kimliği. Bayrak `ui.v2.plan` (kapalı). Paket görünen adları Ücretsiz, Go,
  Pro (eski Plus), Elite (eski Sigma); plan kimlikleri, fiyat ve kredi değişmez. Fark yalnız üst çubukta, renkte ve
  kilit etiketinde.
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const NOW = new Date("2026-12-17T10:00:00Z");

describe("plan kimliği yeni adlarla", () => {
  it("bayrak kapalıyken bugünkü adlar", () => {
    expect(planIdentity(fixtureAccount("plus"), NOW).label).toBe("Plus");
    expect(planIdentity(fixtureAccount("sigma"), NOW).label).toBe("Sigma");
    expect(planIdentity(fixtureAccount("free"), NOW).label).toBe("Ücretsiz");
  });

  it("bayrak açıkken Go, Pro, Elite; görünüm aileleri aynı (Go ve Pro altın, Elite kırmızı)", () => {
    const v2 = { v2: true };
    expect(planIdentity(fixtureAccount("plus"), NOW, v2)).toMatchObject({ kind: "plus", look: "plus", label: "Pro", aria: "Profil, Pro paket" });
    expect(planIdentity(fixtureAccount("sigma"), NOW, v2)).toMatchObject({ kind: "sigma", look: "sigma", label: "Elite", aria: "Profil, Elite paket" });
    const go = planIdentity(fixtureAccount("week"), NOW, v2);
    expect(go.kind).toBe("week");
    expect(go.look).toBe("plus");
    expect(go.label).toMatch(/^Go · \d+ gün$/);
    expect(planIdentity(fixtureAccount("free"), NOW, v2).label).toBe("Ücretsiz");
    expect(planIdentity(fixtureAccount("founder"), NOW, v2).label).toBe("Kurucu");
    expect(PLAN_DISPLAY_NAMES).toEqual({ free: "Ücretsiz", week: "Go", plus: "Pro", sigma: "Elite" });
    // Go tek seferlik paket: hiçbir yerde abonelik denmez.
    expect(JSON.stringify(go)).not.toMatch(/abonelik/i);
  });

  it("kilit etiketi her paketin kendi adıyla; Elite kilidi de etiketli", () => {
    expect(lockLabel({ state: "locked", reason: "plan", requiredPlan: "sigma" } as never)).toBe("ELITE");
    expect(lockLabel({ state: "locked", reason: "plan", requiredPlan: "plus" } as never)).toBe("PRO");
    expect(lockLabel({ state: "locked", reason: "plan", requiredPlan: "week" } as never)).toBe("GO");
    expect(lockLabel({ state: "locked", reason: "insufficient_credits", remaining: 0 } as never)).toBeNull();
  });
});

describe("üst çubuk ve renk (bayrak arkasında)", () => {
  it("ücretsizde zayıf 'Pro'ya geç' yalnız bayrak açıkken; kurucu ve ücretli görmez; telefonda gizli", () => {
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain("{planV2 && !isAdmin && !isPremium ? (");
    expect(shell).toContain('<Link href="/pay" className="cx-plan-upgrade">');
    expect(PLAN_UPGRADE_LABEL).toBe("Pro'ya geç");
    expect(shell).toContain("data-plan-v2={planV2 || undefined}");
    const css = read("src/styles/cx-profile.css");
    expect(css).toMatch(/@media \(max-width: 599px\) \{\s*\.cx-plan-upgrade \{\s*display: none;/);
    expect(css).toContain(".cp-sor-root--plus[data-plan-v2]::before {\n  content: none;");
    expect(css).toContain('[data-plan-v2] .cs-pay-pkg-icon[data-pkg="sigma"]');
    expect(read("src/styles/tokens.css").match(/--cx-sigma:/g)).toHaveLength(2);
  });

  it("bayrak kabuk yükleyicisinden ve profil sayfası aynı adı kullanır", () => {
    expect(read("src/lib/student/parity-shell-props.ts")).toContain('uiV2("plan", userId)');
    expect(read("src/app/profil/page.tsx")).toContain("planIdentity(account, undefined, { v2: shell.planV2 })");
    expect(UI_V2_KEYS).toContain("plan");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.plan"');
  });

  it("fiyat, kredi ve ürün kimlikleri değişmedi", () => {
    const store = read("src/lib/billing/store-products.ts");
    for (const id of ["sinav_haftasi", "plus_monthly", "sigma_monthly"]) expect(store).toContain(id);
  });
});
