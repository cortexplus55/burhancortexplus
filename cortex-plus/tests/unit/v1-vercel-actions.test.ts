import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isMarketingPath } from "@/lib/supabase/middleware";

/*
  V1 (17 Aralık 2026): canlı yayının derlemesi GitHub Actions'ta, Vercel'e yalnız hazır çıktı gider. Repo herkese açık
  ve iş akışı VERCEL_TOKEN taşıyor: yalnız main, pull request tetiği yok, en dar izin, eylemler SHA ile sabit.
*/

const root = path.resolve(__dirname, "../../..");
const DEPLOY = readFileSync(path.join(root, ".github/workflows/vercel-deploy.yml"), "utf8");
const SMOKE = readFileSync(path.join(root, ".github/workflows/canli-duman.yml"), "utf8");
const VERCEL = JSON.parse(readFileSync(path.join(root, "cortex-plus/vercel.json"), "utf8")) as {
  git?: { deploymentEnabled?: boolean };
  regions?: string[];
  crons?: Array<{ path: string }>;
};

describe("V1 yayın iş akışı", () => {
  it("yalnız main'de CI yeşil bitince ya da elle; pull request tetiği yok", () => {
    expect(DEPLOY).toMatch(/workflow_run:\s*\n\s*workflows: \["CI"\]\s*\n\s*types: \[completed\]\s*\n\s*branches: \[main\]/);
    expect(DEPLOY).toContain("workflow_dispatch:");
    expect(DEPLOY).not.toMatch(/^\s*pull_request(_target)?:/m);
    expect(DEPLOY).toContain("github.ref == 'refs/heads/main'");
    expect(DEPLOY).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(DEPLOY).toContain("github.event.workflow_run.event == 'push'");
  });

  it("en dar izin, Production ortamı, eylemler commit SHA'sıyla, CLI sürümü sabit", () => {
    expect(DEPLOY).toMatch(/^permissions:\r?\n  contents: read\r?$/m);
    expect(DEPLOY).toContain("environment: Production");
    for (const line of DEPLOY.match(/uses: [^\s]+/g) ?? []) {
      if (line.startsWith("uses: ./")) continue;
      expect(line).toMatch(/@[0-9a-f]{40}$/);
    }
    expect(DEPLOY).toMatch(/npm install --global vercel@\d+\.\d+\.\d+/);
    expect(DEPLOY).toContain("persist-credentials: false");
  });

  it("pull, build, prebuilt deploy; sır günlüğe yazılmaz; eksik sırda kırmızı", () => {
    expect(DEPLOY).toContain("vercel pull --yes --environment=production");
    expect(DEPLOY).toContain("vercel build --prod");
    expect(DEPLOY).toContain("vercel deploy --prebuilt --prod");
    expect(DEPLOY).not.toMatch(/echo[^\n]*\$VERCEL_TOKEN/);
    expect(DEPLOY).not.toMatch(/set -x/);
    expect(DEPLOY).toMatch(/sır eksik[\s\S]{0,80}exit 1/);
    expect(DEPLOY).not.toContain("vercel env pull");
  });

  // 17 Aralık 2026 ilk yayın: vercel pull duyarlı değişkenleri yer tutucuyla yazar; GitHub'daki anahtar varsa yerine geçer.
  it("derleme anahtarı isteğe bağlı; değer günlüğe yazılmaz; yoksa derleme sürer", () => {
    expect(DEPLOY).toContain("SUPABASE_SECRET_KEY: ${{ secrets.SUPABASE_SECRET_KEY }}");
    expect(DEPLOY).not.toMatch(/echo[^\n]*\$SUPABASE_SECRET_KEY/);
    expect(DEPLOY.indexOf("name: Derleme anahtarı")).toBeGreaterThan(DEPLOY.indexOf("vercel pull"));
    expect(DEPLOY.indexOf("name: Derleme anahtarı")).toBeLessThan(DEPLOY.indexOf("vercel build --prod"));
    expect(DEPLOY).toMatch(/SUPABASE_SECRET_KEY GitHub'da yok[^\n]*\n\s*exit 0/);
  });

  it("geç biten CI sırada bekleyen main yayınını iptal edemez", () => {
    expect(DEPLOY).toMatch(/^concurrency:\s+group: vercel-deploy-production\s+queue: max$/m);
    expect(DEPLOY).not.toContain("cancel-in-progress: true");
    const [preflight, deploy] = DEPLOY.split(/^  deploy:$/m);
    expect(preflight).toContain("github.event_name == 'workflow_dispatch'");
    expect(preflight).toContain("github.event.workflow_run.head_sha == github.sha");
    expect(preflight).toContain("git/ref/heads/main");
    expect(preflight).toContain('[[ "$latest" != "$GITHUB_SHA" ]]');
    expect(preflight).not.toMatch(/secrets\.|environment: Production/);
    expect(deploy).toContain("needs: preflight");
    expect(deploy).toContain("if: needs.preflight.outputs.sha == github.sha");
    expect(deploy).toContain("ref: ${{ needs.preflight.outputs.sha }}");
  });

  it("derlemeden sonra main değişirse yayın, canlı denetim ve duman testi atlanır", () => {
    const verify = DEPLOY.slice(DEPLOY.indexOf("vercel build --prod"), DEPLOY.indexOf("vercel deploy --prebuilt"));
    expect(verify).toContain('[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]');
    expect(verify).toContain("git/ref/heads/main");
    expect(verify).toContain('[[ "$latest" != "$GITHUB_SHA" ]]');
    expect(verify).toContain("if: steps.verify.outputs.ready == 'true'");
    expect(DEPLOY).toContain("if: steps.deploy.outputs.published == 'true'");
    expect(DEPLOY).toMatch(/smoke:\s*\n\s*needs: deploy\s*\n\s*uses: \.\/\.github\/workflows\/canli-duman\.yml/);
    expect(DEPLOY).toContain("if: needs.deploy.outputs.published == 'true'");
    expect(SMOKE).toContain("workflow_call:");
    expect(SMOKE).toContain("github.event_name == 'workflow_run'");
  });
});

describe("V1 vercel.json", () => {
  it("Vercel'in git derlemesi kapalı (önizleme de); bölge ve cron'lar aynı", () => {
    expect(VERCEL.git?.deploymentEnabled).toBe(false);
    expect(VERCEL.regions).toEqual(["fra1"]);
    expect((VERCEL.crons ?? []).map((cron) => cron.path).sort()).toEqual([
      "/api/cron/founder-health-check",
      "/api/cron/lifecycle-notifications",
      "/api/cron/prep-jobs",
      "/api/cron/subscription-renewal",
    ]);
  });
});

describe("V1 tanıtım sayfalarında oturum sorgusu yok", () => {
  it("tanıtım sayfaları atlanır; ana sayfa, giriş, uygulama ve yardım atlanmaz", () => {
    for (const path of ["/fiyatlandirma", "/ornek", "/ozellikler", "/yks-hazirlik", "/mufredat", "/mufredat/x/1", "/rehber/a", "/ders/matematik", "/fiyatlandirma/"]) {
      expect(isMarketingPath(path)).toBe(true);
    }
    for (const path of ["/", "/giris", "/kayit", "/ogretmen", "/deneme-sinavlari", "/dersler", "/yardim", "/mobil-uygulama", "/hesap-silme", "/pay"]) {
      expect(isMarketingPath(path)).toBe(false);
    }
  });

  it("istisna API kapısından sonra, oturum okumasından önce", () => {
    const source = readFileSync(path.join(root, "cortex-plus/src/lib/supabase/middleware.ts"), "utf8");
    const marketing = source.indexOf("if (isMarketingPath(path)) return supabaseResponse;");
    expect(marketing).toBeGreaterThan(source.indexOf("if (isApiPath(path)) return supabaseResponse;"));
    expect(marketing).toBeLessThan(source.indexOf("supabase.auth.getUser()"));
    expect(marketing).toBeGreaterThan(source.indexOf("nativePaymentDecision(path"));
  });
});
