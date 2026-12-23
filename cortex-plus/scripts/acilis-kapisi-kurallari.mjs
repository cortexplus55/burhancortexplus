/**
 * Açılış kapısının saf kuralları (L-8, 11 Aralık 2026). `acilis-kapisi.mjs` ağdan ve dosyadan okur, karar buradadır;
 * birim testi aynı işlevleri çağırır (`tests/unit/acilis-kapisi-lansman.test.ts`). Hiçbiri ağa çıkmaz, yazmaz.
 *
 * Her işlev `{ ok, detail }` döndürür: `ok` true = geçti, false = geçemedi, null = ölçülemedi (atlandı).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Vercel'in bot denetimi isteği durdurduysa sayfa yerine bu gelir; "sayfa bozuk" sanılmasın. */
export function isVercelCheckpoint(body) {
  return typeof body === "string" && body.includes("Vercel Security Checkpoint");
}

export const CHECKPOINT_DETAIL =
  "Vercel güvenlik denetimi isteği durdurdu (saldırı koruması açık olabilir); betiği kendi bilgisayarından çalıştır";

/**
 * Son 24 saatte tamamlanmış yedek var mı. İki kaynak: Supabase'in günlük yedekleri (Pro; Management API) ve
 * GitHub'daki gece yedeği (iş başarılı VE yedek dosyası yüklenmiş; sırlar yokken iş "başarılı" biter ama dosya
 * bırakmaz). G1 (17 Aralık 2026) sonrası yedek özel kovaya gider; iş yüklemeyi doğrulamadan yeşil bitemez, bu yüzden
 * `stored` işaretli başarılı iş yedek sayılır. Biri yetmesi yeter. Hiçbir kaynak okunamadıysa ölçülemedi.
 *
 * @param {{
 *   supabase?: { backups?: Array<{ status?: string; inserted_at?: string }> } | null;
 *   github?: { runs?: Array<{ conclusion?: string | null; created_at?: string; artifacts?: number; stored?: boolean }> } | null;
 * }} [sources]
 * @param {Date} [now]
 */
export function backupVerdict({ supabase = null, github = null } = {}, now = new Date()) {
  const found = [];
  const read = [];
  if (supabase && Array.isArray(supabase.backups)) {
    read.push("Supabase");
    for (const backup of supabase.backups) {
      const at = Date.parse(backup?.inserted_at ?? "");
      const status = String(backup?.status ?? "").toUpperCase();
      if (Number.isFinite(at) && status === "COMPLETED") found.push({ source: "Supabase günlük yedeği", at });
    }
  }
  if (github && Array.isArray(github.runs)) {
    read.push("GitHub gece yedeği");
    for (const run of github.runs) {
      const at = Date.parse(run?.created_at ?? "");
      if (Number.isFinite(at) && run?.conclusion === "success" && (run?.artifacts > 0 || run?.stored === true)) {
        found.push({ source: "GitHub gece yedeği", at });
      }
    }
  }
  if (!read.length) {
    return { ok: null, detail: "SUPABASE_ACCESS_TOKEN ya da GitHub erişimi (gh oturumu / GITHUB_TOKEN) gerekiyor" };
  }
  const newest = found.sort((a, b) => b.at - a.at)[0];
  if (!newest) return { ok: false, detail: `${read.join(" ve ")} okundu; tamamlanmış yedek yok` };
  const hours = Math.max(0, Math.floor((now.getTime() - newest.at) / (60 * 60 * 1000)));
  return {
    ok: now.getTime() - newest.at <= DAY_MS,
    detail: `${newest.source}, ${hours} saat önce`,
  };
}

/** Platform başına satın alma anahtarı: açıksa doğru platformun genel anahtarı olmalı. */
const KEY_PREFIX = { ios: "appl_", android: "goog_" };

/**
 * `/api/mobile/config` iki platformda tutarlı mı. Satın alma uçta ancak anahtar, webhook sırrı ve
 * `MOBILE_STORE_BILLING=on` birlikteyken açık görünür; burada açıkken anahtarın doğru platformun anahtarı olduğu
 * ve iki platformun aynı durumda olduğu denetlenir. Bakım kipi açıksa kapı kapalıdır.
 */
export function mobileConfigVerdicts(configs) {
  const out = [];
  const platforms = Object.keys(configs);
  for (const platform of platforms) {
    const config = configs[platform];
    if (!config || typeof config !== "object") {
      out.push({ label: `${platform}: /api/mobile/config`, ok: false, detail: "okunamadı" });
      continue;
    }
    out.push({
      label: `${platform}: sürüm politikası`,
      ok: compareVersions(config.minSupportedVersion, config.latestVersion) <= 0,
      detail: `en düşük ${config.minSupportedVersion} · son ${config.latestVersion}`,
    });
    out.push({
      label: `${platform}: bakım kipi kapalı`,
      ok: config.maintenanceMode?.active !== true,
      detail: config.maintenanceMode?.active ? "MOBILE_MAINTENANCE_MODE açık" : undefined,
    });
    if (config.storeBillingLive) {
      const key = String(config.revenueCatApiKey ?? "");
      out.push({
        label: `${platform}: mağaza satın alması açık, anahtar doğru platformun`,
        ok: key.startsWith(KEY_PREFIX[platform] ?? "\u0000"),
        detail: key ? `${key.slice(0, 5)}…` : "anahtar yok",
      });
    }
  }
  const live = platforms.filter((platform) => configs[platform]?.storeBillingLive);
  if (live.length === 0) {
    out.push({ label: "Mağaza satın alması", ok: true, detail: "kapalı (açma sırası: docs/ops/lansman-gunu.md)" });
  } else if (live.length < platforms.length) {
    const off = platforms.filter((platform) => !live.includes(platform));
    out.push({
      label: "Mağaza satın alması iki platformda aynı",
      ok: null,
      detail: `yalnız ${live.join(", ")} açık; ${off.join(", ")} anahtarı yok (o uygulama yayında değilse doğru)`,
    });
  }
  return out;
}

/** "1.2.10" ile "1.10" karşılaştırması; geçersiz sürüm en büyük sayılır (kapı geçmesin). */
export function compareVersions(a, b) {
  const parse = (value) =>
    /^\d+(\.\d+){0,3}$/.test(String(value ?? "").trim()) ? String(value).trim().split(".").map(Number) : null;
  const left = parse(a);
  const right = parse(b);
  if (!left) return 1;
  if (!right) return -1;
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** Depodaki hukuki sürüm günleri (`src/lib/legal/versions.ts`). */
export function legalVersionsFromSource(source) {
  const kvkk = /export const KVKK_TEXT_DATE: string = "(\d{4}-\d{2}-\d{2})"/.exec(source)?.[1] ?? null;
  const terms = /kullanim_kosullari: "(\d{4}-\d{2}-\d{2})"/.exec(source)?.[1] ?? null;
  return { "/kvkk": kvkk, "/kullanim-kosullari": terms };
}

/**
 * Canlıdaki hukuki metin depodakiyle aynı sürümde mi: site haritası bu iki sayfanın son değişikliğini metnin sürüm
 * gününden yazar (`src/app/sitemap.ts`). Gün İstanbul öğlesi olarak yazıldığı için tarih kısmı karşılaştırılır.
 */
export function legalVersionVerdicts(sitemapXml, versions) {
  return Object.entries(versions).map(([pathname, expected]) => {
    const label = `${pathname} canlıda depodaki sürümde`;
    if (!expected) return { label, ok: null, detail: "depoda sürüm okunamadı" };
    // Adresin kökü bakılmaz (önizleme ve yerel sunucu haritayı canlı alan adıyla yazar); yol birebir.
    const escaped = pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const lastmod = new RegExp(`<loc>https?://[^/<]+${escaped}</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(sitemapXml ?? "")?.[1];
    if (!lastmod) return { label, ok: false, detail: "site haritasında yok" };
    const live = lastmod.slice(0, 10);
    return { label, ok: live === expected, detail: live === expected ? expected : `canlı ${live}, depo ${expected}` };
  });
}

/**
 * Konuşma modeli: koddaki canlı ses modeli emekli listesinde olmamalı; emekli ses modellerinin en yakın kapanışı
 * bilgi olarak yazılır. Ortamda (Vercel) kalmış emekli ayar buradan görülmez: `/admin/sistem` → Ses modeli satırı.
 */
export function speechModelVerdict(retirementSource, now = new Date()) {
  const live = /\n\s*speech: "([^"]+)"/.exec(retirementSource)?.[1] ?? null;
  const fallback = /\n\s*speechFallback: "([^"]+)"/.exec(retirementSource)?.[1] ?? null;
  const retired = [...retirementSource.matchAll(/\{ model: "([^"]+)", kind: "(speech|realtime)", shutdown: "(\d{4}-\d{2}-\d{2})"/g)].map(
    (match) => ({ model: match[1], shutdown: match[3] }),
  );
  if (!live) return { ok: null, detail: "model-retirement.ts okunamadı" };
  const dead = [live, fallback].filter((model) => model && retired.some((row) => row.model === model));
  if (dead.length) return { ok: false, detail: `emekli model kullanılıyor: ${dead.join(", ")}` };
  const next = retired
    .map((row) => ({ ...row, days: Math.ceil((Date.parse(`${row.shutdown}T00:00:00Z`) - now.getTime()) / DAY_MS) }))
    .filter((row) => row.days >= 0)
    .sort((a, b) => a.days - b.days)[0];
  return {
    ok: true,
    detail: next ? `${live}; eski ${next.model} ${next.days} gün sonra (${next.shutdown}) kapanıyor` : live,
  };
}

/** `/api/health` şema yanıtı: kritik `/admin/sistem` satırlarının (şema ↔ kod) özeti. */
export function healthVerdict(json, expectedRef) {
  if (!json || typeof json !== "object") return { ok: false, detail: "yanıt JSON değil" };
  if (json.supabaseProjectRef !== expectedRef) {
    return { ok: false, detail: `Supabase projesi ${json.supabaseProjectRef ?? "?"} (beklenen ${expectedRef})` };
  }
  if (json.schemaOk === true) return { ok: true, detail: "şema kodla uyumlu" };
  if (json.schemaOk === false) return { ok: false, detail: "şema eksik: /admin/sistem'de kırmızı satırlara bak" };
  return { ok: null, detail: "sunucu şemayı ölçemedi (servis anahtarı yok)" };
}
