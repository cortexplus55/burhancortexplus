import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
  Geri yükleme provası ve bekleyen göçlerin geri alma dosyası (17 Aralık 2026). Prova yalnız ürün sahibinin
  bilgisayarında çalışır (gerçek veri GitHub koşucusuna gitmez); betik yalnız yerel veritabanına yazar. Burada sözleşme
  sınanır; aynı betik CI'da sentetik veriyle koşar.
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const LIVE_LAST = "20261211180000";

describe("prova yalnız yerelde (ürün sahibinin kararı, 17 Aralık 2026)", () => {
  it("gerçek yedeği GitHub'da açan iş akışı yok", () => {
    expect(existsSync("../.github/workflows/geri-yukleme-provasi.yml")).toBe(false);
    for (const name of readdirSync("../.github/workflows")) {
      const flow = read(`../.github/workflows/${name}`);
      // Hiçbir iş akışı yedeği açmaz: parola ile çözme ya da gizli anahtarla açma komutu yok.
      expect(flow, name).not.toMatch(/gpg[^\n]*--decrypt[^\n]*\$\{?YEDEK|secrets\.BACKUP_AGE_(IDENTITY|KEY)/);
      expect(flow, name).not.toMatch(/gh run download[^\n]*veritabani-yedek/);
    }
  });

  const local = read("scripts/prova-yerel.sh");

  it("yerel betik üç yedek biçimini açar, parolayı ekrana yazmaz, gizli anahtarı dışarı göndermez", () => {
    for (const ext of ["*.dump.age)", "*.dump.gpg)", "*.dump)"]) expect(local, ext).toContain(ext);
    expect(local).toContain('age -d -i "$ANAHTAR"');
    expect(local).toContain("read -r -s -p");
    expect(local).toContain("--passphrase-fd 0");
    expect(local).not.toMatch(/\b(curl|wget|gh |scp|rsync)\b/);
    expect(local).not.toMatch(/supabase\.co|SUPABASE_DB_URL|SERVICE_ROLE/);
  });

  it("geçici veritabanı ayrı ad ve portta; çıkışta her şey silinir; geri alma da denenir", () => {
    expect(local).toContain('PROJE="cortex-prova"');
    expect(local).toContain("port = 54399");
    expect(local).toContain("trap temizle EXIT");
    expect(local).toContain("stop --no-backup");
    expect(local).toContain('shred -u "$DOKUM"');
    expect(local).toContain("PROVA_GERI_AL=1");
    expect(local).toContain("bash scripts/geri-yukleme-provasi.sh");
  });
});

describe("prova betiği", () => {
  const script = read("scripts/geri-yukleme-provasi.sh");

  it("yalnız yerel veritabanına bağlanır; bekleyen bütün göçler uygulanır (U1 17 Aralık'ta birleşti)", () => {
    expect(script).toContain("*127.0.0.1*|*localhost*) ;;");
    expect(script).not.toContain('[ "$surum" = "20261217190000" ]');
    expect(script).toContain('[ "$uygulanan" -ge 17 ]');
  });

  it("ayrı tahta korumasından önceki 17 aday göç tarih sırasıyla provaya girer", () => {
    expect(script).toContain("to_jsonb(m)->>'name' = 'board_retry_guard'");
    expect(script).toContain('[ "$onceki" = "20261221150421" ]');
    expect(script).toContain('esik="$onceki"');
    expect(script).toContain('[ "$surum" \\> "$esik" ] || continue');
    const middle = readdirSync("supabase/migrations").filter(file =>
      file.slice(0, 14) > "20261221150421" && file.slice(0, 14) < "20261230021500");
    expect(middle).toHaveLength(17);
    expect(middle.some(file => file.endsWith("_credit_reservation_scope.sql"))).toBe(true);
  });

  it("sayı eşitliğiyle yetinmez: tutarlılık, erişim önce/sonra, vektör, arama, yol ekleme, sayaç, ziyaretçi fiyatı", () => {
    for (const probe of [
      "hesabı olmayan % profil",
      "parçası olmayan % vektör",
      "PERFORM prova.cek('once');",
      "PERFORM prova.cek('sonra');",
      "PERFORM prova.cek('geri');",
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

describe("sentetik prova (CI)", () => {
  const ci = read("../.github/workflows/goc-temiz.yml");
  const job = ci.slice(ci.indexOf("\n  prova-sentetik:"));

  it("sır ve gerçek veri kullanmaz; asıl provanın betiğini geri almayla birlikte koşar", () => {
    expect(job.length).toBeGreaterThan(200);
    expect(ci).not.toContain("secrets.");
    expect(job).toContain("bash scripts/prova-sentetik.sh");
    expect(job).toContain("bash scripts/geri-yukleme-provasi.sh");
    expect(job).toContain('PROVA_GERI_AL: "1"');
    // Sayım raporu sentetik kaynakta koşar ve provanın beklenen girdisi olur.
    expect(job).toContain("-f scripts/kayit-sayilari.sql");
    expect(job).toContain('echo "PROVA_BEKLENEN=$beklenen" >> "$GITHUB_ENV"');
    for (const use of job.matchAll(/uses: ([^\s]+)/g)) expect(use[1], use[1]).toMatch(/@[0-9a-f]{40}$/);
  });

  it("sentetik veri gerçek kişi taşımaz ve yalnız yerel veritabanına yazılır", () => {
    const seed = read("scripts/prova-sentetik-veri.sql");
    expect(seed).toContain("@ornek.invalid");
    expect(seed).not.toMatch(/@(gmail|hotmail|outlook|cortexplus)\./);
    expect(read("scripts/prova-sentetik.sh")).toContain("*127.0.0.1*|*localhost*) ;;");
  });

  it("geri alma dosyasında 7. göçün yeri işaretli (prova dosyayı oradan ikiye böler)", () => {
    expect(read("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql")).toMatch(/^-- >>> 7\) 20261217150000_v2_rls_hizlandirma/m);
  });
});

describe("göç sonrası doğrulama dosyası", () => {
  const sql = read("scripts/goc-sonrasi-dogrulama.sql");
  const statements = sql.replace(/--[^\n]*/g, "");

  it("salt okunur: tek işlem, yalnız SELECT", () => {
    expect(statements).toMatch(/BEGIN TRANSACTION READ ONLY;/);
    expect(statements.trim().endsWith("ROLLBACK;")).toBe(true);
    // Metin sabitleri (aranan kalıplar) komut değildir; onlar çıkarılıp bakılır.
    expect(statements.replace(/'[^']*'/g, "''")).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|GRANT|REVOKE|TRUNCATE|COMMIT)\b/i);
  });

  it("bekleyen 17 göçün her birinin en az bir satırı var; satır içeriği okumaz", () => {
    const pending = readdirSync("supabase/migrations").filter((name) => name.slice(0, 14) > "20261211180000");
    expect(pending.length).toBeGreaterThanOrEqual(11);
    for (let i = 1; i <= 17; i += 1) expect(sql, `göç ${i}`).toContain(`'${String(i).padStart(2, "0")} `);
    for (const name of pending) expect(sql, name).toContain(name.slice(15, -4).replace(/_hizlandirma$/, ""));
    // Uygulama tablolarından yalnız üç sayım döner. Modelin fiyatı veya müşteri verisi döndürülmez.
    expect(statements.match(/FROM public\.[a-z_]+/g)).toEqual([
      "FROM public.document_embeddings", "FROM public.ai_model_prices", "FROM public.ai_model_prices",
    ]);
    expect(statements).toContain("SELECT count(*) FROM public.ai_model_prices");
    expect(statements).toContain("model = 'gpt-live-transcribe' AND input_per_1k > 0");
    const prova = read("scripts/geri-yukleme-provasi.sh");
    expect(prova).toContain("Önceden kayıtlı canlı yazı fiyatı değişti");
    expect(prova).toContain("Canlı yazı fiyatı eski durumuna dönmedi");
    expect(prova).toContain("Yedek ses modeli fiyatları eski durumuna dönmedi");
    expect(statements).toContain("model IN ('gpt-realtime-2.1','gpt-realtime-2.1-audio')");
  });

  it("provanın bir adımı: bir satır tamam değilse prova düşer", () => {
    const script = read("scripts/geri-yukleme-provasi.sh");
    const creditRollback = "supabase/rollback/20261221_kredi_donem_anahtarlari_geri_al.sql";
    const run = script.indexOf(`sql -f ${creditRollback}`);
    expect(run).toBeGreaterThan(0);
    expect(run).toBeLessThan(script.indexOf("supabase/rollback/20261220_veli_odeme_istegi_geri_al.sql"));
    for (const name of ["credit_expire_period", "grant_free_daily_credits"]) {
      expect(read(creditRollback)).toContain(`CREATE OR REPLACE FUNCTION public.${name}`);
      expect(script.slice(0, run)).toContain(`('${name}', pg_get_functiondef(`);
      expect(script.slice(run)).toContain(`IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = '${name}')`);
    }
    for (const name of ["veli_odeme_istegi", "kismi_iade_kredi"]) {
      const path = `supabase/rollback/20261220_${name}_geri_al.sql`;
      expect(script).toContain(path);
      expect(read(path)).toContain("CREATE OR REPLACE FUNCTION public.");
    }
    expect(script).toContain("Göç sonrası doğrulama sorgusu çalışmadı");
    expect(script).toContain('dogrulama="scripts/goc-sonrasi-dogrulama.sql"');
    expect(script).toContain("Göç sonrası doğrulama tutmadı");
    expect(read("scripts/prova-yerel.sh")).toContain("scripts/goc-sonrasi-dogrulama.sql");
    expect(read("../.github/workflows/goc-temiz.yml")).toContain("cortex-plus/scripts/goc-sonrasi-dogrulama.sql");
  });
});

describe("9.9 · yedek işinin başlangıç uyarısı", () => {
  const workflow = read("../.github/workflows/veritabani-yedek.yml");
  // Sadece ilk kontrol. Veritabanına bağlanan veya dosya oluşturan adımlar çalıştırılmaz.
  const step = workflow.split("      - name: Sır var mı\n")[1]?.split("\n      - name:")[0];
  const script = step?.split("        run: |\n")[1] ?? "";
  const sample = "yalniz-sentetik-kontrol";
  it.each([
    ["", sample, "SUPABASE_DB_URL"],
    [sample, "", "BACKUP_PASSPHRASE"],
    ["", "", "SUPABASE_DB_URL BACKUP_PASSPHRASE"],
  ])("eksik ayarda durur ve yalnız ayar adını gösterir (%s, %s)", (DB_URL, PASSPHRASE, missing) => {
    expect(script).toContain("::error::");
    expect(script).not.toMatch(/docker|pg_dump|curl|wget|\$\{\{/);
    const run = spawnSync("/bin/bash", ["--noprofile", "--norc", "-e", "-c", script], {
      env: { DB_URL, PASSPHRASE, PATH: "", NODE_ENV: "test" }, encoding: "utf8", timeout: 3000,
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("::error::Depo sırrı eksik: " + missing);
    expect(run.stdout).toContain("Yedek ALINMADI");
    expect(run.stdout + run.stderr).not.toContain(sample);
  });
});
