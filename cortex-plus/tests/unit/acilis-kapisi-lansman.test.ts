import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHECKPOINT_DETAIL,
  backupVerdict,
  compareVersions,
  healthVerdict,
  isVercelCheckpoint,
  legalVersionVerdicts,
  legalVersionsFromSource,
  mobileConfigVerdicts,
  speechModelVerdict,
} from "../../scripts/acilis-kapisi-kurallari.mjs";
import { KVKK_TEXT_DATE, LEGAL_VERSIONS } from "@/lib/legal/versions";
import { LIVE_MODELS, RETIRED_MODELS } from "@/lib/ai/model-retirement";

/*
  Açılış kapısı, lansman günü maddeleri (L-8, 11 Aralık 2026): betik ağdan ve depodan okur, karar saf kurallarda.
  Betik yalnız okur; buradaki her işlev ağa çıkmaz ve yazmaz.
*/

const ROOT = path.resolve(__dirname, "../..");
const NOW = new Date("2026-12-11T09:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3600_000).toISOString();

describe("yedek: son 24 saat", () => {
  it("hiçbir kaynak okunamazsa ölçülemedi (atlandı), geçti sayılmaz", () => {
    expect(backupVerdict({}, NOW).ok).toBeNull();
  });

  it("Supabase'in tamamlanmış günlük yedeği 24 saat içindeyse geçer", () => {
    const verdict = backupVerdict({ supabase: { backups: [{ status: "COMPLETED", inserted_at: hoursAgo(5) }] } }, NOW);
    expect(verdict.ok).toBe(true);
    expect(verdict.detail).toContain("5 saat önce");
  });

  it("yalnız eski ya da tamamlanmamış yedek varsa geçemez", () => {
    expect(backupVerdict({ supabase: { backups: [{ status: "COMPLETED", inserted_at: hoursAgo(30) }] } }, NOW).ok).toBe(false);
    expect(backupVerdict({ supabase: { backups: [{ status: "FAILED", inserted_at: hoursAgo(1) }] } }, NOW).ok).toBe(false);
    expect(backupVerdict({ supabase: { backups: [] } }, NOW).ok).toBe(false);
  });

  it("GitHub gece yedeği: iş başarılı ama dosya bırakmadıysa (sırlar yok) yedek sayılmaz", () => {
    expect(backupVerdict({ github: { runs: [{ conclusion: "success", created_at: hoursAgo(2), artifacts: 0 }] } }, NOW).ok).toBe(false);
    expect(backupVerdict({ github: { runs: [{ conclusion: "success", created_at: hoursAgo(2), artifacts: 1 }] } }, NOW).ok).toBe(true);
    expect(backupVerdict({ github: { runs: [{ conclusion: "failure", created_at: hoursAgo(2), artifacts: 1 }] } }, NOW).ok).toBe(false);
    // G1: yedek özel kovada; doğrulanmış yüklemeyle biten iş artifact'sız da yedek sayılır.
    expect(backupVerdict({ github: { runs: [{ conclusion: "success", created_at: hoursAgo(2), artifacts: 0, stored: true }] } }, NOW).ok).toBe(true);
    expect(backupVerdict({ github: { runs: [{ conclusion: "failure", created_at: hoursAgo(2), artifacts: 0, stored: true }] } }, NOW).ok).toBe(false);
  });

  it("iki kaynaktan biri yeter; en yenisi yazılır", () => {
    const verdict = backupVerdict(
      {
        supabase: { backups: [{ status: "COMPLETED", inserted_at: hoursAgo(40) }] },
        github: { runs: [{ conclusion: "success", created_at: hoursAgo(3), artifacts: 1 }] },
      },
      NOW,
    );
    expect(verdict).toEqual({ ok: true, detail: "GitHub gece yedeği, 3 saat önce" });
  });
});

describe("mobil uygulama ayarı", () => {
  const base = {
    minSupportedVersion: "1.0",
    latestVersion: "1.0",
    storeBillingLive: false,
    revenueCatApiKey: null,
    maintenanceMode: { active: false, message: null },
  };

  it("satın alma iki platformda kapalıysa geçer ve açma sırasını söyler", () => {
    const verdicts = mobileConfigVerdicts({ ios: base, android: base });
    expect(verdicts.every((row) => row.ok !== false)).toBe(true);
    expect(verdicts.find((row) => row.label === "Mağaza satın alması")?.detail).toContain("lansman-gunu.md");
  });

  it("açıkken anahtar o platformun genel anahtarı olmalı", () => {
    const ok = mobileConfigVerdicts({
      ios: { ...base, storeBillingLive: true, revenueCatApiKey: "appl_x" },
      android: { ...base, storeBillingLive: true, revenueCatApiKey: "goog_y" },
    });
    expect(ok.every((row) => row.ok === true)).toBe(true);
    const wrong = mobileConfigVerdicts({ ios: { ...base, storeBillingLive: true, revenueCatApiKey: "goog_y" } });
    expect(wrong.some((row) => row.ok === false)).toBe(true);
  });

  it("yalnız bir platformda açıksa uyarır (öbür uygulama yayında değilse doğru), kapıyı düşürmez", () => {
    const verdicts = mobileConfigVerdicts({
      ios: base,
      android: { ...base, storeBillingLive: true, revenueCatApiKey: "goog_y" },
    });
    const mixed = verdicts.find((row) => row.label.includes("iki platformda aynı"));
    expect(mixed?.ok).toBeNull();
    expect(mixed?.detail).toContain("yalnız android");
  });

  it("bakım kipi açıksa ve sürüm politikası ters ise geçemez; okunamayan ayar geçemez", () => {
    expect(mobileConfigVerdicts({ ios: { ...base, maintenanceMode: { active: true, message: "x" } } }).some((r) => r.ok === false)).toBe(true);
    expect(mobileConfigVerdicts({ ios: { ...base, minSupportedVersion: "1.2", latestVersion: "1.1" } }).some((r) => r.ok === false)).toBe(true);
    expect(mobileConfigVerdicts({ ios: null }).some((r) => r.ok === false)).toBe(true);
  });

  it("sürüm karşılaştırması sayısal ve geçersiz sürüm geçemez", () => {
    expect(compareVersions("1.2.10", "1.10")).toBe(-1);
    expect(compareVersions("1.0", "1.0.0")).toBe(0);
    expect(compareVersions("2", "1.9")).toBe(1);
    expect(compareVersions("abc", "1.0")).toBe(1);
  });
});

describe("hukuki sürümler canlıda depodakiyle aynı", () => {
  const source = readFileSync(path.join(ROOT, "src/lib/legal/versions.ts"), "utf8");
  const versions = legalVersionsFromSource(source);

  it("depodaki sürüm kaynağı doğru okunur (koddaki sabitlerle aynı)", () => {
    expect(versions).toEqual({ "/kvkk": KVKK_TEXT_DATE, "/kullanim-kosullari": LEGAL_VERSIONS.kullanim_kosullari });
  });

  it("site haritasındaki gün sürümle aynıysa geçer, değilse iki günü de yazar; adresin kökü bakılmaz", () => {
    const site = "https://cortexplus.app";
    const xml = (kvkk: string, terms: string) =>
      `<url><loc>${site}/kvkk</loc><lastmod>${kvkk}T09:00:00.000Z</lastmod></url>` +
      `<url><loc>${site}/kullanim-kosullari</loc><lastmod>${terms}T09:00:00.000Z</lastmod></url>`;
    const same = legalVersionVerdicts(xml(KVKK_TEXT_DATE, LEGAL_VERSIONS.kullanim_kosullari), versions);
    expect(same.every((row) => row.ok === true)).toBe(true);
    const stale = legalVersionVerdicts(xml("2026-11-26", LEGAL_VERSIONS.kullanim_kosullari), versions);
    expect(stale[0]).toMatchObject({ ok: false, detail: `canlı 2026-11-26, depo ${KVKK_TEXT_DATE}` });
    expect(legalVersionVerdicts("", versions).every((row) => row.ok === false)).toBe(true);
  });

  it("site haritası sürüm gününü İstanbul öğlesi yazar: UTC tarihi aynı gündür", () => {
    const sitemap = readFileSync(path.join(ROOT, "src/app/sitemap.ts"), "utf8");
    expect(sitemap).toContain("T12:00:00+03:00");
    expect(sitemap).toMatch(/"\/kvkk": KVKK_TEXT_DATE/);
    expect(sitemap).toMatch(/"\/kullanim-kosullari": LEGAL_VERSIONS\.kullanim_kosullari/);
  });
});

describe("ses modeli", () => {
  const source = readFileSync(path.join(ROOT, "src/lib/ai/model-retirement.ts"), "utf8");

  it("bugünkü kodda canlı ses modeli emekli değil; en yakın emekli ses modelinin kapanışı yazılır", () => {
    const verdict = speechModelVerdict(source, NOW);
    expect(verdict.ok).toBe(true);
    expect(verdict.detail).toContain(LIVE_MODELS.speech);
    expect(verdict.detail).toMatch(/\d+ gün sonra \(\d{4}-\d{2}-\d{2}\) kapanıyor/);
    expect(RETIRED_MODELS.some((row) => row.model === LIVE_MODELS.speech)).toBe(false);
  });

  it("canlı ses modeli emekli listesine girerse geçemez", () => {
    const broken = source.replace(`speech: "${LIVE_MODELS.speech}"`, 'speech: "gpt-4o-mini-tts"');
    expect(speechModelVerdict(broken, NOW).ok).toBe(false);
  });
});

describe("sistem satırları ve Vercel denetimi", () => {
  it("/api/health: proje ve şema", () => {
    const ref = "dgjfyewgrukglsehyntc";
    expect(healthVerdict({ supabaseProjectRef: ref, schemaOk: true }, ref).ok).toBe(true);
    expect(healthVerdict({ supabaseProjectRef: ref, schemaOk: false }, ref).ok).toBe(false);
    expect(healthVerdict({ supabaseProjectRef: ref, schemaOk: null }, ref).ok).toBeNull();
    expect(healthVerdict({ supabaseProjectRef: "baska", schemaOk: true }, ref).ok).toBe(false);
    expect(healthVerdict(null, ref).ok).toBe(false);
  });

  it("Vercel güvenlik denetimi sayfası tanınır ve öğrenciye değil kurucuya anlaşılır bir not verir", () => {
    expect(isVercelCheckpoint("<title>Vercel Security Checkpoint</title>")).toBe(true);
    expect(isVercelCheckpoint("<title>Cortex Plus</title>")).toBe(false);
    expect(CHECKPOINT_DETAIL).toContain("kendi bilgisayarından");
  });
});

describe("betik yalnız okur", () => {
  const script = readFileSync(path.join(ROOT, "scripts/acilis-kapisi.mjs"), "utf8");
  const rules = readFileSync(path.join(ROOT, "scripts/acilis-kapisi-kurallari.mjs"), "utf8");

  it("yazan istek ya da veritabanı yazımı yok", () => {
    for (const source of [script, rules]) {
      expect(source).not.toMatch(/method:\s*"(POST|PUT|PATCH|DELETE)"/);
      expect(source).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    }
  });

  it("lansman maddeleri betikte", () => {
    for (const needle of ["backupVerdict", "mobileConfigVerdicts", "legalVersionVerdicts", "speechModelVerdict", "healthVerdict"]) {
      expect(script).toContain(needle);
    }
  });
});
