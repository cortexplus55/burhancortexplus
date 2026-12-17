import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
  Geri yükleme provası ve bekleyen göçlerin geri alma dosyası (17 Aralık 2026). İş akışı yalnız elle çalışır, canlıya
  bağlanmaz, veri saklamaz; betik yalnız yerel veritabanına yazar. Burada sözleşme sınanır; iş akışı gerçek yedekle
  yalnız Burhan'ın onayıyla çalıştırılır.
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const LIVE_LAST = "20261211180000";

describe("geri yükleme provası iş akışı", () => {
  const flow = read("../.github/workflows/geri-yukleme-provasi.yml");

  it("yalnız elle çalışır ve onay sözcüğü ister", () => {
    const on = flow.slice(flow.indexOf("\non:"), flow.indexOf("\npermissions:"));
    expect(on).toContain("workflow_dispatch:");
    expect(on).not.toMatch(/\n  (push|pull_request|schedule|workflow_run|deployment_status):/);
    expect(flow).toContain('[ "$ONAY" = "PROVA" ]');
  });

  it("canlı veritabanı sırrı kullanmaz; tek sır yedek parolasıdır ve yalnız ortam değişkeniyle geçer", () => {
    const secrets = [...flow.matchAll(/secrets\.([A-Z_]+)/g)].map((match) => match[1]);
    expect([...new Set(secrets)]).toEqual(["BACKUP_PASSPHRASE"]);
    expect(flow).not.toMatch(/SUPABASE_DB_URL|SERVICE_ROLE|SUPABASE_SECRET_KEY|supabase\.co/);
    expect(flow).toContain("--passphrase-fd 0");
    // Sırrın DEĞERİ hiçbir satırda yazdırılmaz (adı hata iletisinde geçebilir).
    expect(flow).not.toMatch(/echo[^\n]*\$\{?PASSPHRASE/);
  });

  it("izinler en az; action sürümleri özetle sabit; artifact saklanmaz; geçici veriler her durumda silinir", () => {
    expect(flow).toContain("permissions:\n  contents: read\n  actions: read\n");
    for (const use of flow.matchAll(/uses: ([^\s]+)/g)) expect(use[1], use[1]).toMatch(/@[0-9a-f]{40}$/);
    expect(flow).not.toContain("upload-artifact");
    expect(flow).toContain("persist-credentials: false");
    const cleanup = flow.slice(flow.indexOf("- name: Geçici verileri sil"));
    expect(cleanup).toContain("if: always()");
    expect(cleanup).toContain("--no-backup");
    expect(cleanup).toContain("shred -u");
  });
});

describe("prova betiği", () => {
  const script = read("scripts/geri-yukleme-provasi.sh");

  it("yalnız yerel veritabanına bağlanır; U1 göçü ayrı onayla", () => {
    expect(script).toContain("*127.0.0.1*|*localhost*) ;;");
    expect(script).toContain('[ "$surum" = "20261217190000" ] && [ "${PROVA_U1:-0}" != "1" ]');
  });

  it("sayı eşitliğiyle yetinmez: tutarlılık, erişim önce/sonra, vektör, arama, yol ekleme, sayaç, ziyaretçi fiyatı", () => {
    for (const probe of [
      "hesabı olmayan % profil",
      "belgesi olmayan % vektör",
      "SELECT prova.cek('once');",
      "SELECT prova.cek('sonra');",
      "vektör kimlikleri değişti",
      "public.match_document_chunks(",
      "public.exam_path_insert_after(",
      "public.bump_mistake_wrong_count(",
      "Ziyaretçinin plan okuması göçten sonra değişti",
      "REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;",
    ]) {
      expect(script, probe).toContain(probe);
    }
  });
});

describe("kayıt sayısı raporu", () => {
  it("salt okunur: yalnız sayım, kişisel alan yok, yazma yok", () => {
    const sql = read("scripts/kayit-sayilari.sql");
    expect(sql).toContain("BEGIN TRANSACTION READ ONLY;");
    const body = sql.split("\n").filter((line) => !line.startsWith("--")).join("\n");
    expect(body).not.toMatch(/\b(insert|update|delete|alter|drop|create|truncate|grant)\b/i);
    expect(body).not.toMatch(/email|full_name|phone|\bname\b/i);
  });
});

describe("bekleyen göçlerin geri alma dosyası", () => {
  const rollback = read("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql");

  it("bütün olarak çalıştırılamaz; V2 dışındaki her bekleyen göçün bölümü var", () => {
    expect(rollback).toContain("RAISE EXCEPTION 'Bu dosya bütün olarak çalıştırılmaz");
    const pending = readdirSync("supabase/migrations")
      .filter((file) => file.endsWith(".sql") && file.slice(0, 14) > LIVE_LAST)
      .map((file) => file.replace(/\.sql$/, ""));
    expect(pending.length).toBeGreaterThanOrEqual(11);
    for (const name of pending) {
      if (name.includes("v2_rls_hizlandirma")) continue;
      expect(rollback, name).toContain(name);
    }
    expect(read("supabase/rollback/20261217_v2_rls_geri_al.sql")).toContain("DROP POLICY IF EXISTS plans_public_anon ON public.plans;");
  });

  it("yol ekleme işlevinin eski gövdesi kilitsiz hâliyle geri yazılır", () => {
    const fn = rollback.slice(rollback.indexOf("CREATE OR REPLACE FUNCTION public.exam_path_insert_after"));
    expect(fn.slice(0, fn.indexOf("$function$;"))).not.toContain("FOR UPDATE");
    expect(fn).toContain("SET search_path TO 'public'");
  });
});
