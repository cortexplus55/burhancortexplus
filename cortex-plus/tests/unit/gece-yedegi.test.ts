import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
  Gece veritabanı yedeği (11 Aralık 2026). İş sırlar yokken "başarılı" bitip yedek almadan atlıyordu; ilk
  zamanlanmış çalışma böyle geçti ve dosya bırakmadı. Bekçi: sessiz atlama yok, dökümün kapsamı, içerik
  doğrulaması, açma provası, bağlantı adresinin günlüğe yazılmaması.
*/

const WORKFLOW = readFileSync(path.resolve(__dirname, "../../../.github/workflows/veritabani-yedek.yml"), "utf8");
const RUNBOOK = readFileSync(path.resolve(__dirname, "../../../docs/ops/veritabani-yedek.md"), "utf8");

describe("gece yedeği iş akışı", () => {
  it("sır yoksa iş kırmızı düşer; hiçbir adım sır varlığına göre sessizce atlanmaz", () => {
    expect(WORKFLOW).toMatch(/Depo sırrı eksik[\s\S]{0,200}exit 1/);
    expect(WORKFLOW).not.toMatch(/steps\.creds\.outputs\.ok/);
    expect(WORKFLOW).not.toMatch(/hata vermeden atlan/);
  });

  it("döküm public, auth ve supabase_migrations şemalarını alır", () => {
    for (const schema of ["public", "auth", "supabase_migrations"]) {
      expect(WORKFLOW).toContain(`--schema=${schema}`);
    }
  });

  it("temel tabloların verisi pg_restore --list ile doğrulanır", () => {
    expect(WORKFLOW).toContain("pg_restore --list");
    for (const table of [
      "public profiles",
      "public documents",
      "public credit_wallets",
      "auth users",
      "supabase_migrations schema_migrations",
    ]) {
      expect(WORKFLOW).toContain(`"${table}"`);
    }
    expect(WORKFLOW).toContain('grep -Eq "TABLE DATA ${table}( |$)"');
  });

  it("şifreli dosya açma provasından geçer, şifresiz döküm silinir ve yüklenmez", () => {
    expect(WORKFLOW).toContain("--cipher-algo AES256");
    expect(WORKFLOW).toMatch(/--decrypt[\s\S]{0,120}sha256sum/);
    expect(WORKFLOW).toContain("Açma provası tutmadı");
    expect(WORKFLOW).toContain("shred -u yedek/cortex.dump");
    expect(WORKFLOW).toMatch(/path: \|\n\s+yedek\/\*\.dump\.gpg\n\s+yedek\/\*\.sha256/);
  });

  it("döküm kabı koşucunun kullanıcısıyla çalışır (kök dosyayı shred silemezdi)", () => {
    const fileRuns = WORKFLOW.match(/docker run --rm[^\n]*-v "\$PWD\/yedek:\/out"/g) ?? [];
    expect(fileRuns.length).toBeGreaterThanOrEqual(2);
    for (const run of fileRuns) expect(run).toContain('--user "$(id -u):$(id -g)"');
  });

  it("bağlantı adresi ve parola günlüğe yazılmaz", () => {
    expect(WORKFLOW).not.toMatch(/echo[^\n]*\$DB_URL/);
    expect(WORKFLOW).not.toMatch(/echo[^\n]*\$PASSPHRASE/);
    expect(WORKFLOW).not.toMatch(/set -x/);
  });

  it("işletim rehberi yeni davranışı anlatır", () => {
    expect(RUNBOOK).toContain("supabase_migrations");
    expect(RUNBOOK).toContain("açma provası");
    expect(RUNBOOK).toMatch(/Sırlardan biri yoksa iş \*\*kırmızı\*\* düşer/);
  });
});
