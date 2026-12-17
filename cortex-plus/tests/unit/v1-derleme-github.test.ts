import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guestHomeWithoutSession, isMarketingPath, MARKETING_PREFIXES } from "@/lib/supabase/middleware";

const root = (path: string) => readFileSync(`../${path}`, "utf8");
const read = (path: string) => readFileSync(path, "utf8");

describe("V1: derleme GitHub Actions'ta (17 Aralık 2026)", () => {
  const deploy = root(".github/workflows/vercel-deploy.yml");

  it("yalnız CI yeşil bitince ve elle; pull request tetiği yok", () => {
    expect(deploy).toMatch(/workflow_run:\s*\n\s*workflows: \[CI\]/);
    expect(deploy).toContain("workflow_dispatch:");
    expect(deploy).not.toMatch(/^\s*pull_request(_target)?:/m);
    expect(deploy).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(deploy).toContain("github.event.workflow_run.event == 'push'");
    expect(deploy).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(deploy).toContain("head_repository.full_name == github.repository");
  });

  it("en dar izin, production ortamı, tek yayın, sabit CLI ve SHA'lı action'lar", () => {
    expect(deploy).toMatch(/permissions:\s*\n\s*contents: read/);
    expect(deploy).toContain("environment: production");
    expect(deploy).toContain("group: vercel-production-deploy");
    expect(deploy).toMatch(/VERCEL_CLI: vercel@\d+\.\d+\.\d+/);
    for (const line of deploy.split("\n").filter((l) => /^\s*-?\s*uses: [^.]/.test(l))) {
      expect(line).toMatch(/@[0-9a-f]{40}/);
    }
    expect(deploy).toContain("pull --yes --environment=production");
    expect(deploy).toContain("build --prod");
    expect(deploy).toContain("deploy --prebuilt --prod");
    expect(deploy).toContain("uses: ./.github/workflows/canli-duman.yml");
  });

  it("canlı duman testi çağrılabilir", () => {
    const smoke = root(".github/workflows/canli-duman.yml");
    expect(smoke).toContain("workflow_call:");
    expect(smoke).toContain("github.event_name != 'deployment_status'");
  });

  it("Vercel git derlemesi kapalı; bölge ve cron'lar aynı", () => {
    const cfg = JSON.parse(read("vercel.json")) as {
      git?: { deploymentEnabled?: boolean };
      regions?: string[];
      crons?: { path: string }[];
    };
    expect(cfg.git?.deploymentEnabled).toBe(false);
    expect(cfg.regions).toEqual(["fra1"]);
    expect(cfg.crons?.map((c) => c.path)).toEqual([
      "/api/cron/subscription-renewal",
      "/api/cron/lifecycle-notifications",
      "/api/cron/founder-health-check",
      "/api/cron/prep-jobs",
    ]);
  });
});

describe("V1: ara katman tanıtım sayfalarında oturum sormaz", () => {
  it("tanıtım sayfaları listede, korumalı ve giriş sayfaları değil", () => {
    for (const path of ["/fiyatlandirma", "/ornek", "/blog/yazi", "/rehber/x", "/mufredat/a/b", "/kvkk", "/llms.txt"]) {
      expect(isMarketingPath(path)).toBe(true);
    }
    for (const path of ["/", "/ogretmen", "/giris", "/kayit", "/pay", "/deneme-sinavlari", "/api/x", "/davet/kod", "/ornekler"]) {
      expect(isMarketingPath(path)).toBe(false);
    }
    expect(MARKETING_PREFIXES).not.toContain("/");
  });

  it("ana sayfada yalnız çerezsiz misafir atlanır", () => {
    expect(guestHomeWithoutSession("none", false)).toBe(true);
    expect(guestHomeWithoutSession("none", true)).toBe(false);
    expect(guestHomeWithoutSession("valid", false)).toBe(false);
    expect(guestHomeWithoutSession("refresh", false)).toBe(false);
  });

  it("tanıtım dalı mobil ödeme yönlendirmesinden sonra", () => {
    const src = read("src/lib/supabase/middleware.ts");
    expect(src.indexOf("nativePaymentDecision(path")).toBeLessThan(src.indexOf("if (isMarketingPath(path))"));
  });
});

describe("V1: durağan sayfalar en az 3600 sn ve anında tazelenir", () => {
  it("süreler", () => {
    for (const file of ["src/app/giris/layout.tsx", "src/app/kayit/layout.tsx", "src/app/sifremi-unuttum/layout.tsx"]) {
      expect(read(file)).toContain("export const revalidate = 3600;");
    }
    for (const file of [
      "src/app/page.tsx",
      "src/app/yks-hazirlik/page.tsx",
      "src/app/lgs-hazirlik/page.tsx",
      "src/app/kpss-hazirlik/page.tsx",
      "src/app/tus-hazirlik/page.tsx",
      "src/app/llms.txt/route.ts",
      "src/app/llms-full.txt/route.ts",
    ]) {
      expect(read(file)).toContain("export const revalidate = 3600;");
    }
  });

  it("plan ve bayrak değişince yeniden çizilir", () => {
    const actions = read("src/app/admin/actions.ts");
    expect(actions).toContain("revalidatePriceStaticPages();");
    expect(actions).toContain("revalidateAuthStaticPages();");
  });
});
