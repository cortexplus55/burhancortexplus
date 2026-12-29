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

  it("G1: açık anahtarla (age) şifrelenir, açma provası geçici anahtarla yapılır, şifresiz döküm silinir", () => {
    expect(WORKFLOW).toMatch(/BACKUP_AGE_RECIPIENT: age1[0-9a-z]{58}/);
    expect(WORKFLOW).toContain('age -r "$BACKUP_AGE_RECIPIENT" -r "$prova"');
    expect(WORKFLOW).toMatch(/age -d -i yedek\/prova\.key[\s\S]{0,120}sha256sum/);
    expect(WORKFLOW).toContain("shred -u yedek/prova.key");
    expect(WORKFLOW).toContain("Açma provası tutmadı");
    expect(WORKFLOW).toContain("shred -u yedek/cortex.dump");
    // Simetrik parola ve gpg yok; gizli anahtar koşucuda değil.
    expect(WORKFLOW).not.toContain("BACKUP_PASSPHRASE");
    expect(WORKFLOW).not.toContain("--symmetric");
    expect(WORKFLOW).not.toMatch(/AGE-SECRET-KEY/);
  });

  it("G1: açık repoda artifact yok; yedek özel kovaya gider, kova özel değilse yüklenmez", () => {
    expect(WORKFLOW).not.toContain("upload-artifact");
    expect(WORKFLOW).toContain("BACKUP_BUCKET: db-backups");
    expect(WORKFLOW).toContain('\\"public\\":false');
    expect(WORKFLOW).toContain("özel değil (public=");
    expect(WORKFLOW).toContain('[ -n "$STORAGE_KEY" ] || missing="$missing SUPABASE_BACKUP_KEY"');
    expect(WORKFLOW).toContain("Kovadaki yedek boyutu tutmuyor");
    expect(WORKFLOW).toContain('BACKUP_RETENTION_DAYS: "14"');
    expect(WORKFLOW).toMatch(/^permissions:\r?\n  contents: read\r?$/m);
  });

  it("döküm kabı koşucunun kullanıcısıyla çalışır (kök dosyayı shred silemezdi)", () => {
    const fileRuns = WORKFLOW.match(/docker run --rm[^\n]*-v "\$PWD\/yedek:\/out"/g) ?? [];
    expect(fileRuns.length).toBeGreaterThanOrEqual(2);
    for (const run of fileRuns) expect(run).toContain('--user "$(id -u):$(id -g)"');
  });

  it("bağlantı adresi ve parola günlüğe yazılmaz", () => {
    expect(WORKFLOW).not.toMatch(/echo[^\n]*\$DB_URL/);
    expect(WORKFLOW).not.toMatch(/echo[^\n]*\$STORAGE_KEY/);
    expect(WORKFLOW).not.toMatch(/set -x/);
  });

  it("işletim rehberi yeni davranışı anlatır", () => {
    expect(RUNBOOK).toContain("supabase_migrations");
    expect(RUNBOOK).toContain("açma provası");
    expect(RUNBOOK).toContain("db-backups");
    expect(RUNBOOK).toContain("age -d -i anahtar.txt");
    expect(RUNBOOK).toMatch(/Sırlardan biri yoksa iş \*\*kırmızı\*\* düşer/);
  });
});
