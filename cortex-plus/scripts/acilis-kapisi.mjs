/**
 * Açılış kapısı — ölçülebilir şartları tek komutta sınar.
 *
 * Çalıştırma:
 *   node scripts/acilis-kapisi.mjs                      # yalnızca dışarıdan ölçülenler
 *   node scripts/acilis-kapisi.mjs --db                 # veritabanı kontrolleri de
 *   SITE=https://... node scripts/acilis-kapisi.mjs     # başka bir hedef (önizleme)
 *
 * Lansman günü maddeleri (L-8, 11 Aralık 2026; `docs/ops/lansman-gunu.md` T-1): yedek son 24 saatte (Supabase günlük
 * yedeği için SUPABASE_ACCESS_TOKEN; GitHub gece yedeği için `gh` oturumu ya da GITHUB_TOKEN), mobil uygulama ayarı
 * (`/api/mobile/config`) tutarlı, hukuki metin canlıda depodaki sürümde, ses modeli emekli değil, kritik sistem
 * satırları (`/api/health` şema ↔ kod). Kararlar `acilis-kapisi-kurallari.mjs`te. Betik yalnız okur.
 *
 * Neden var: `docs/delivery/ACILIS-KAPISI.md` altı şartı ve her birinin
 * komutunu yazıyor, ama komutlar elle tek tek çalıştırılıyor. Bu projede iki
 * kez "yazıldı ama yayında değil" hatası yaşandı — dört hukuki sayfa dalda
 * kaldı, sonra göç dosyaları veritabanına uygulanmadı. İkisi de elle
 * bakılsaydı görülecekti; bakılmadı.
 *
 * Betik KAPIYI AÇMIYOR. Gerçek kartla alım-iade provası ve PayTR'nin canlı
 * kipte olduğu buradan ölçülemez (bkz. belgedeki 1. ve 3. madde) — ikisi de
 * panelden bakmayı gerektiriyor ve betik bunu açıkça söylüyor.
 *
 * Çıkış kodu 0 = ölçülebilen her şart geçti.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHECKPOINT_DETAIL,
  backupVerdict,
  healthVerdict,
  isVercelCheckpoint,
  legalVersionVerdicts,
  legalVersionsFromSource,
  mobileConfigVerdicts,
  speechModelVerdict,
} from "./acilis-kapisi-kurallari.mjs";

const SITE = (process.env.SITE ?? "https://cortexplus.app").replace(/\/$/, "");
const WITH_DB = process.argv.includes("--db");
const EXPECTED_REF = "dgjfyewgrukglsehyntc";
// Uygulama klasörü (cortex-plus/), çalıştırılan yerden bağımsız: depo kökünden
// `node cortex-plus/scripts/acilis-kapisi.mjs --db` da .env.local'ı ve kredi tablosunu bulur.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/*
  Fiyat elle yazılmaz, tarifenin tek kaynağından okunur (src/lib/credits/config.ts: eylem kodu → `ACTION_FEATURE`
  → `CREDIT_COSTS`; göçteki `credit_rules` aynası aynı sayıyı taşır, test ikisini karşılaştırır). Betik denemeyi
  20260918100000'in fiyatında (5) bekliyordu: 20261008120000 15 yaptı ve her `--db` çalıştırması o satırda kırmızıydı.
*/
function tablePrice(code) {
  const source = fs.readFileSync(path.join(ROOT, "src", "lib", "credits", "config.ts"), "utf8");
  const feature = source.match(new RegExp(`\\b${code}: "(\\w+)"`))?.[1];
  if (!feature) return null;
  const match = source.match(new RegExp(`\\n  ${feature}: (\\d+),`));
  return match ? Number(match[1]) : null;
}

let failed = 0;
let skipped = 0;

const line = (s = "") => console.log(s);

function report(ok, label, detail) {
  if (ok === null) {
    skipped += 1;
    line(`  ~  ${label}${detail ? `  — ${detail}` : ""}`);
    return;
  }
  if (!ok) failed += 1;
  line(`  ${ok ? "✓" : "✗"}  ${label}${detail ? `  — ${detail}` : ""}`);
}

async function check(label, fn) {
  try {
    const result = await fn();
    if (result && typeof result === "object" && "ok" in result) {
      report(result.ok, label, result.detail);
    } else {
      report(Boolean(result), label);
    }
  } catch (error) {
    report(false, label, error.message);
  }
}

/** Sayfayı getirir; ağ hatası da başarısızlık sayılır, sessizce geçmez. */
async function fetchText(url) {
  // Takılan bir bağlantı betiği sonsuza dek bekletmesin (11 Aralık 2026).
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
  return { status: res.status, body: await res.text() };
}

/*
  Vercel'in bot denetimi (saldırı koruması) açıkken sunucu sayfa yerine "Vercel Security Checkpoint" döndürür. O
  durumda aşağıdaki her madde yanlış kırmızı olur; betik baştan söyler ve durur (11 Aralık 2026'da bulut
  ortamından çalıştırılınca görüldü).
*/
{
  const { body } = await fetchText(SITE);
  if (isVercelCheckpoint(body)) {
    line(`  ✗  ${SITE}  — ${CHECKPOINT_DETAIL}`);
    process.exit(1);
  }
}

/*
  React `₺` ile sayının arasına bir yorum düğümü koyuyor (`₺{value}` JSX'inin
  metin ayırıcısı), yani ham HTML'de `₺<!-- -->599` duruyor. Etiketleri
  ayıklamayan her arama paketleri göremez ve "göç uygulanmamış" der —
  18 Eylül 2026'da tam olarak bu oldu.
*/
function visibleText(html) {
  return html.replace(/<[^>]+>/g, "");
}

// --- 2. Göç dosyaları canlı veritabanında (dolaylı ölçüm) -------------------

line("Kademe planları canlı veritabanından geliyor mu");

await check("/fiyatlandirma açılıyor", async () => {
  const { status } = await fetchText(`${SITE}/fiyatlandirma`);
  return { ok: status === 200, detail: `HTTP ${status}` };
});

await check("Plus ve Sigma fiyatları sayfada", async () => {
  const { body } = await fetchText(`${SITE}/fiyatlandirma`);
  const text = visibleText(body);
  const missing = ["599", "1.999"].filter((price) => !text.includes(`₺${price}`));
  return {
    ok: missing.length === 0,
    detail: missing.length ? `eksik: ${missing.join(", ")}` : "₺599 · ₺1.999",
  };
});

/*
  Kredi paketleri vitrinde artık YALNIZCA aboneye görünüyor, o yüzden
  herkese açık sayfada bulunmamaları normal ve göç hakkında hiçbir şey
  söylemez. Burada aranmıyor; doğrulaması `--db` tarafında.
*/

// --- 6. Kamuya açık sayfaların hepsi ayakta ---------------------------------

line();
line("Kamuya açık sayfalar");

const { body: sitemapXml, status: sitemapStatus } = await fetchText(
  `${SITE}/sitemap.xml`,
);
report(sitemapStatus === 200, "/sitemap.xml açılıyor", `HTTP ${sitemapStatus}`);

const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => m[1],
);
report(sitemapUrls.length > 0, `sitemap ${sitemapUrls.length} adres listeliyor`);

/*
  Hukuki sayfalar ayrıca sayılıyor: sitemap'te olmasalar bile 404 vermemeleri
  gerekiyor. 17 Eylül'de dördü birden canlıda 404 döndü — yazılmış, test
  edilmiş, commit edilmişti ama dalda duruyordu.
*/
const LEGAL = [
  "/mesafeli-satis",
  "/on-bilgilendirme",
  "/iptal-iade",
  "/teslimat",
  "/gizlilik",
  "/kullanim-kosullari",
  "/kvkk",
];

const targets = [...new Set([...sitemapUrls, ...LEGAL.map((p) => `${SITE}${p}`)])];
const broken = [];
for (const url of targets) {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (res.status !== 200) broken.push(`${url.replace(SITE, "")} → ${res.status}`);
}
report(
  broken.length === 0,
  `${targets.length} adresin hepsi 200`,
  broken.length ? broken.slice(0, 5).join(", ") : undefined,
);

// --- 5. Ölçüm açık ----------------------------------------------------------

line();
line("Ölçüm");

await check("/api/health iyi durumda", async () => {
  const { status, body } = await fetchText(`${SITE}/api/health`);
  return { ok: status === 200, detail: body.slice(0, 80) };
});

/*
  PostHog anahtarı HTML'de DEĞİL, derlenmiş JS parçasında duruyor:
  `NEXT_PUBLIC_*` değerleri paket içine gömülüyor. Ana sayfanın HTML'inde
  "posthog" aramak bu yüzden yanlış cevap verir.
*/
await check("PostHog anahtarı canlı pakette", async () => {
  const { body } = await fetchText(SITE);
  const chunks = [...body.matchAll(/\/_next\/static\/chunks\/[^"']+\.js/g)]
    .map((m) => m[0])
    .slice(0, 12);
  for (const chunk of chunks) {
    const { body: js } = await fetchText(`${SITE}${chunk}`);
    if (js.includes("phc_")) return { ok: true, detail: chunk.split("/").pop() };
  }
  /*
    7 Kasım 2026'dan beri analitik yalnız çerez izniyle, sonradan yüklenen bir parçada geliyor; anahtar ilk paketlerde
    olmayabilir. Bulunamaması bozukluk kanıtı değil: ölçülemedi (11 Aralık 2026'da canlıda bu yüzden hep kırmızıydı).
  */
  return { ok: null, detail: `${chunks.length} ilk parçada yok; analitik yalnız çerez izniyle yüklenir (tarayıcıda izin verip ağ sekmesine bak)` };
});

// --- Veritabanı: yeni göç dosyalarının kanıt nesneleri ----------------------

line();
line("Veritabanı (yeni göç dosyaları)");

function loadEnv() {
  const fromProcess = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SECRET_KEY,
  };
  if (fromProcess.url && fromProcess.key) return fromProcess;

  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return null;
  const parsed = {};
  for (const l of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) parsed[m[1]] = m[2];
  }
  return parsed.NEXT_PUBLIC_SUPABASE_URL && parsed.SUPABASE_SECRET_KEY
    ? { url: parsed.NEXT_PUBLIC_SUPABASE_URL, key: parsed.SUPABASE_SECRET_KEY }
    : null;
}

if (!WITH_DB) {
  report(null, "atlandı", "çalıştırmak için --db ekleyin");
} else {
  const env = loadEnv();
  if (!env) {
    report(
      null,
      "atlandı",
      "NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY gerekiyor (.env.local ya da ortam)",
    );
  } else {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(env.url, env.key, { auth: { persistSession: false } });

    const hasTable = async (table) => {
      const { error } = await sb.from(table).select("*").limit(1);
      return !error;
    };

    await check("20260918090000 — AUDIO_SYNTHESIZE kuralı", async () => {
      const { data } = await sb
        .from("credit_rules")
        .select("credit_cost")
        .eq("action_code", "AUDIO_SYNTHESIZE")
        .maybeSingle();
      return { ok: Boolean(data), detail: data ? `${data.credit_cost} kredi` : "yok" };
    });

    /*
      Asıl kritik madde. `reserveCredits` artık `p_quantity` gönderiyor; eski
      üç argümanlı imza duruyorsa PostgREST işlevi bulamaz ve HER kredi
      ayırma isteği düşer.

      VAR OLMAYAN bir eylem koduyla soruluyor: fonksiyonun ikinci adımı
      kuralı bulamayıp `invalid_action` ile çıkıyor, yani hiçbir satır
      yazılmıyor ve cüzdana dokunulmuyor. Gerçek bir eylem kodu akışı cüzdan
      güncellemesine kadar götürürdü ve yazmamasını yalnızca
      `credit_reservations.user_id` üzerindeki yabancı anahtara borçlu
      olurduk; bir yoklama tesadüfe dayanmamalı.
    */
    await check("20260918090000 — credit_reserve miktar alıyor", async () => {
      const { error } = await sb.rpc("credit_reserve", {
        p_user_id: "00000000-0000-0000-0000-000000000000",
        p_action_code: "__schema_probe__",
        p_idempotency_key: "__schema_probe__",
        p_quantity: 1,
      });
      const missing =
        error && /could not find the function|PGRST202/i.test(error.message);
      return {
        ok: !missing,
        detail: missing ? "eski imza duruyor — göç uygulanmamış" : "yeni imza yerinde",
      };
    });

    /*
      Merkezi Kredi (3 Aralık 2026): her ayırma credit_reserve_amount'tan geçer (tutar koddan, iki havuz). Göç
      yoksa yeni kod hiçbir işi açamaz. /admin/sistem'deki yoklamayla aynı soru: geçersiz istek
      (`invalid_credit_request`) döner, hiçbir satır yazılmaz.
    */
    await check("20261203120000 — credit_reserve_amount yerinde", async () => {
      const { error } = await sb.rpc("credit_reserve_amount", {
        p_user_id: "00000000-0000-0000-0000-000000000000",
        p_action_code: "__schema_probe__",
        p_amount: 0,
        p_idempotency_key: "",
        p_metadata: {},
      });
      const missing =
        error && /could not find the function|PGRST202/i.test(error.message);
      return {
        ok: !missing,
        detail: missing ? "yok — merkezi kredi göçü uygulanmamış, kredi işleri açılmaz" : "yerinde",
      };
    });

    const examPrice = tablePrice("PRACTICE_EXAM_GENERATE");
    await check(`20260918100000 + 20261008120000 — deneme üretimi ${examPrice ?? "?"} kredi`, async () => {
      const { data } = await sb
        .from("credit_rules")
        .select("credit_cost")
        .eq("action_code", "PRACTICE_EXAM_GENERATE")
        .maybeSingle();
      return {
        ok: examPrice !== null && data?.credit_cost === examPrice,
        detail: examPrice === null
          ? "kredi tablosunda PRACTICE_EXAM_GENERATE bulunamadı"
          : `${data?.credit_cost ?? "?"} kredi (kredi tablosu ${examPrice})`,
      };
    });

    await check("20260918110000 — model_upgrade_grants tablosu", () =>
      hasTable("model_upgrade_grants"),
    );
    await check("20260918120000 — document_page_grants tablosu", () =>
      hasTable("document_page_grants"),
    );

    await check("20260918130000 — davet çarpanı indirildi", async () => {
      const { data } = await sb
        .from("referral_tiers")
        .select("multiplier")
        .eq("status", "subscribed")
        .maybeSingle();
      return {
        ok: typeof data?.multiplier === "number" && data.multiplier < 400,
        detail: `${data?.multiplier ?? "?"} kat`,
      };
    });

    /*
      Lansman paketinin göçleri (L-8, 11 Aralık 2026). Kod hepsi yokken de çalışır ama özellik kapalı kalır; bu
      yüzden kapıda. 11 Aralık'ta canlıda altısı uygulanmamıştı. Yalnız okuma: tablonun varlığı ve kural satırı.
      `20261210130000_guvenlik_search_path` (yalnız işlev ayarı) PostgREST'ten görünmez: /admin/sistem ve SQL ekranı.
    */
    const LAUNCH_TABLES = [
      ["20261210140000 — ilk açılış hunisi tablosu", "first_run_metric_daily"],
      ["20261211130000 — sesli görüşme hediyesi tablosu", "voice_gift_claims"],
      ["20261211140000 — mağaza denemesi tablosu", "store_trials"],
      ["20261211150000 — öğrenci yorumları tablosu", "student_testimonials"],
    ];
    for (const [label, table] of LAUNCH_TABLES) {
      await check(label, () => hasTable(table));
    }
    await check("20261211160000 — ders programı fotoğrafı kredi kuralı", async () => {
      const { data } = await sb
        .from("credit_rules")
        .select("credit_cost")
        .eq("action_code", "SCHEDULE_PHOTO_READ")
        .maybeSingle();
      return { ok: Boolean(data), detail: data ? `${data.credit_cost} kredi` : "yok (kesinti tutarı koddan; yalnız yönetim görünümü eksik)" };
    });
  }
}

// --- Lansman günü (L-8, 11 Aralık 2026) --------------------------------------
/*
  docs/ops/lansman-gunu.md'nin T-1 kapısı: yedek son 24 saatte, mobil uygulama ayarı tutarlı, hukuki metin canlıda
  depodaki sürümde, ses modeli emekli değil, kritik sistem satırları (şema ↔ kod) yeşil. Hepsi yalnız okur; karar
  `acilis-kapisi-kurallari.mjs`te (birim testi aynı işlevleri çağırır).
*/

line();
line("Lansman günü");

/** Bir okumanın sonucunu kural satırı olarak yazar; ağ hatası geçemez, ölçülemeyen atlanır. */
function reportVerdict(label, verdict) {
  report(verdict.ok, label, verdict.detail);
}

async function fetchJson(url, init) {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000), ...init });
  const body = await res.text();
  if (isVercelCheckpoint(body)) throw new Error(CHECKPOINT_DETAIL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(body);
}

/** Supabase günlük yedekleri (Pro): yalnız SUPABASE_ACCESS_TOKEN verilmişse; okunamazsa null. */
async function readSupabaseBackups() {
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!token) return null;
  try {
    return await fetchJson(`https://api.supabase.com/v1/projects/${EXPECTED_REF}/database/backups`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    return null;
  }
}

/** GitHub gece yedeği: son çalıştırmalar ve her birinin yedek dosyası sayısı; `gh` oturumu ya da GITHUB_TOKEN. */
async function readGithubBackups() {
  const repo = process.env.GITHUB_REPOSITORY?.trim() || "cortexplus55/burhancortexplus";
  const api = async (pathname) => {
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
    if (token) {
      return fetchJson(`https://api.github.com/${pathname}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      });
    }
    const { execFileSync } = await import("node:child_process");
    return JSON.parse(execFileSync("gh", ["api", pathname], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  };
  try {
    const list = await api(`repos/${repo}/actions/workflows/veritabani-yedek.yml/runs?per_page=5&status=completed`);
    const runs = [];
    for (const run of list.workflow_runs ?? []) {
      const artifacts = run.conclusion === "success" ? (await api(`repos/${repo}/actions/runs/${run.id}/artifacts`)).total_count ?? 0 : 0;
      // G1 (17 Aralık 2026): yedek özel kovada; iş yüklemeyi doğrulamadan yeşil bitemez.
      const stored = run.conclusion === "success" && Date.parse(run.created_at) >= Date.parse("2026-12-17T00:00:00Z");
      runs.push({ conclusion: run.conclusion, created_at: run.created_at, artifacts, stored });
    }
    return { runs };
  } catch {
    return null;
  }
}

reportVerdict(
  "Veritabanı yedeği son 24 saatte",
  backupVerdict({ supabase: await readSupabaseBackups(), github: await readGithubBackups() }),
);

const mobileConfigs = {};
for (const platform of ["ios", "android"]) {
  try {
    mobileConfigs[platform] = await fetchJson(`${SITE}/api/mobile/config?platform=${platform}`);
  } catch (error) {
    mobileConfigs[platform] = null;
    report(false, `${platform}: /api/mobile/config`, error.message);
  }
}
for (const verdict of mobileConfigVerdicts(mobileConfigs)) {
  if (verdict.label.endsWith("/api/mobile/config")) continue; // okuma hatası yukarıda yazıldı
  report(verdict.ok, verdict.label, verdict.detail);
}

const legalSource = fs.readFileSync(path.join(ROOT, "src", "lib", "legal", "versions.ts"), "utf8");
for (const verdict of legalVersionVerdicts(sitemapXml, legalVersionsFromSource(legalSource))) {
  report(verdict.ok, verdict.label, verdict.detail);
}

reportVerdict(
  "Ses modeli emekli değil (kod)",
  speechModelVerdict(fs.readFileSync(path.join(ROOT, "src", "lib", "ai", "model-retirement.ts"), "utf8")),
);

try {
  reportVerdict("Kritik sistem satırları (şema ↔ kod, /api/health)", healthVerdict(await fetchJson(`${SITE}/api/health`), EXPECTED_REF));
} catch (error) {
  report(false, "Kritik sistem satırları (şema ↔ kod, /api/health)", error.message);
}

// --- Kapının dışarıdan ölçülemeyen maddeleri --------------------------------

line();
line("Panelden bakılması gerekenler (bu betik ölçemez)");
line("  1. /admin/sistem → PayTR satırı 'canlı kipte' diyor mu");
line("     Test kipinde akış baştan sona çalışır, abonelik açılır, kredi");
line("     yüklenir — yalnızca PARA GELMEZ. Atlamak, ürünü sessizce bedava");
line("     dağıtmak demek.");
line("  3. Gerçek kartla bir alım ve PayTR panelinden bir iade");
line("  7a. /admin/sistem → 'Ses modeli' satırı yeşil (Vercel ortamında emekli");
line("      model ayarı kalmamış; bu betik ortam değişkenlerini okuyamaz)");
line("  7b. Satın alma açılacaksa: sandbox satırları cihazda yeşil, sonra");
line("      MOBILE_STORE_BILLING=on (docs/ops/lansman-gunu.md)");

line();
if (failed) {
  line(`${failed} şart geçemedi.`);
  process.exit(1);
}
line(skipped ? `Ölçülen şartların hepsi geçti (${skipped} atlandı).` : "Hepsi geçti.");
