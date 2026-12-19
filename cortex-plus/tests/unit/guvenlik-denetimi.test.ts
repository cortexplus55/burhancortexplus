import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csrfDecision } from "@/lib/security/csrf";
import { contentMatchesMime, resolveUploadMime } from "@/lib/documents/store-upload";
import { cspDirectives, cspHeaderName, cspHeaderValue } from "@/lib/security/csp";
import { serverCookieSecure, supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { safePath, sanitizeMeta } from "@/lib/security/security-event";
import { cronAuthorized } from "@/lib/notifications/cron-auth";

/*
  Güvenlik denetimi (4 Aralık 2026): saf kurallar ve kaynak taramaları. Rota işleyicilerini gerçek koduyla çalıştıran
  testler `guvenlik-denetimi-uclar.test.ts` dosyasında.
*/

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n");
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(8)]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64)]);
const HTML = Buffer.from("<!doctype html><script>alert(1)</script>");
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');

describe("CSRF: başka siteden gelen yazma isteği reddedilir", () => {
  const base = { requestOrigin: "https://cortexplus.app", appUrl: "https://cortexplus.app" };

  it("başka kökenden POST, PATCH ve DELETE reddedilir", () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      expect(csrfDecision({ ...base, method, pathname: "/api/ai/chat", origin: "https://evil.example" }).ok).toBe(false);
    }
    // Alan adı benzetmesi de geçmez.
    expect(csrfDecision({ ...base, method: "POST", pathname: "/api/profile/me", origin: "https://cortexplus.app.evil.example" }).ok).toBe(false);
    expect(csrfDecision({ ...base, method: "POST", pathname: "/api/profile/me", origin: "http://cortexplus.app" }).ok).toBe(false);
  });

  it("kendi kökeni, www, Capacitor ve önizleme kökeni geçer", () => {
    for (const origin of ["https://cortexplus.app", "https://www.cortexplus.app", "capacitor://localhost", "https://localhost"]) {
      expect(csrfDecision({ ...base, method: "POST", pathname: "/api/ai/chat", origin }).ok).toBe(true);
    }
    expect(
      csrfDecision({ method: "POST", pathname: "/api/ai/chat", origin: "https://burhancortexplus-abc.vercel.app", requestOrigin: "https://burhancortexplus-abc.vercel.app" }).ok,
    ).toBe(true);
    // Yerel sunucu: localhost ile 127.0.0.1 aynı bağlantı noktasında aynı köken.
    expect(csrfDecision({ method: "POST", pathname: "/api/x", origin: "http://localhost:3005", requestOrigin: "http://127.0.0.1:3005" }).ok).toBe(true);
    expect(csrfDecision({ method: "POST", pathname: "/api/x", origin: "http://localhost:4000", requestOrigin: "http://127.0.0.1:3005" }).ok).toBe(false);
  });

  it("okuma istekleri, kökensiz istek ve imzalı sunucu uçları muaf", () => {
    expect(csrfDecision({ ...base, method: "GET", pathname: "/api/ai/chat", origin: "https://evil.example" }).ok).toBe(true);
    expect(csrfDecision({ ...base, method: "POST", pathname: "/api/ai/chat", origin: null }).ok).toBe(true);
    expect(csrfDecision({ ...base, method: "POST", pathname: "/api/ai/chat", origin: "null" }).ok).toBe(true);
    for (const pathname of ["/api/webhooks/revenuecat", "/api/payments/paytr/callback", "/api/cron/study-reminders", "/api/email/abonelik", "/api/bildirim-tercihleri/abonelik"]) {
      expect(csrfDecision({ ...base, method: "POST", pathname, origin: "https://mail.example" }).ok).toBe(true);
    }
  });
});

describe("Dosya yükleme: tür içerikten doğrulanır", () => {
  it("izinli türlerin gerçek imzası geçer", () => {
    expect(contentMatchesMime("application/pdf", PDF)).toBe(true);
    expect(contentMatchesMime("image/jpeg", JPEG)).toBe(true);
    expect(contentMatchesMime("image/png", PNG)).toBe(true);
    expect(contentMatchesMime("image/webp", WEBP)).toBe(true);
    expect(contentMatchesMime("image/heic", HEIC)).toBe(true);
    expect(contentMatchesMime("application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP)).toBe(true);
    expect(contentMatchesMime("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP)).toBe(true);
    expect(contentMatchesMime("text/plain", Buffer.from("Hücre zarı seçici geçirgendir."))).toBe(true);
    // UTF-16 metin (BOM) NUL taşır ama metindir.
    expect(contentMatchesMime("text/plain", Buffer.from([0xff, 0xfe, 0x48, 0x00]))).toBe(true);
  });

  it("adı .pdf olan program, HTML ve SVG reddedilir; sahte görsel reddedilir", () => {
    expect(contentMatchesMime("application/pdf", EXE)).toBe(false);
    expect(contentMatchesMime("application/pdf", HTML)).toBe(false);
    expect(contentMatchesMime("image/png", SVG)).toBe(false);
    expect(contentMatchesMime("image/jpeg", HTML)).toBe(false);
    expect(contentMatchesMime("application/vnd.openxmlformats-officedocument.presentationml.presentation", EXE)).toBe(false);
    expect(contentMatchesMime("text/plain", Buffer.concat([Buffer.from("abc"), Buffer.from([0]), Buffer.from("def")]))).toBe(false);
    expect(contentMatchesMime("text/html", HTML)).toBe(false);
    expect(contentMatchesMime("image/svg+xml", SVG)).toBe(false);
  });

  it(".exe, .html, .svg ve .js türü hiç seçilmez", () => {
    expect(resolveUploadMime({ type: "application/x-msdownload", name: "kurulum.exe" }, EXE)).toBeNull();
    expect(resolveUploadMime({ type: "text/html", name: "sayfa.html" }, HTML)).toBeNull();
    expect(resolveUploadMime({ type: "image/svg+xml", name: "resim.svg" }, SVG)).toBeNull();
    expect(resolveUploadMime({ type: "text/javascript", name: "betik.js" }, Buffer.from("alert(1)"))).toBeNull();
  });

  it("işleme hattı içeriği okuduğu yerde türüyle karşılaştırır (imzalı yükleme baytları sunucudan geçirmez)", () => {
    expect(read("src/lib/rag/pipeline.ts")).toMatch(/contentMatchesMime\(String\(doc\.mime_type[^)]*\), buffer\)\) return failAndRelease\("unsupported_type"\)/);
    expect(read("src/lib/documents/pdf-ingestion.ts")).toMatch(/contentMatchesMime\("application\/pdf", buffer\)\) throw new Error\("unsupported_type"\)/);
    expect(read("src/lib/documents/store-upload.ts")).toMatch(/if \(!contentMatchesMime\(mimeType, buffer\)\) return \{ ok: false as const, error: "invalid_file" as const \}/);
  });
});

describe("Güvenlik başlıkları", () => {
  it("next.config: HSTS (alt alan adları dahil), nosniff, Referrer, Permissions, çerçeve yasağı ve zorunlu CSP", async () => {
    const config = (await import("../../next.config")).default as { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    const rules = await config.headers();
    const all = rules.find((rule) => rule.source === "/(.*)")!.headers;
    const header = (key: string) => all.find((item) => item.key.toLowerCase() === key.toLowerCase())?.value;
    expect(header("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Permissions-Policy")).toBe("camera=(), microphone=(self), geolocation=()");
    const csp = header("Content-Security-Policy");
    expect(csp, "CSP zorunlu kipte").toBeTruthy();
    expect(header("Content-Security-Policy-Report-Only")).toBeUndefined();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("report-uri /api/csp-report");
  });

  it("CSP ödeme, giriş, ses ve ölçümle uyumlu; üretimde vercel.live ve eval yok", () => {
    const d = cspDirectives({ reportUri: "/api/csp-report" });
    expect(d["frame-src"]).toContain("https://www.paytr.com");
    expect(d["form-action"]).toContain("https://www.paytr.com");
    expect(d["connect-src"]).toEqual(expect.arrayContaining(["https://*.supabase.co", "wss://*.supabase.co"]));
    expect(d["media-src"]).toEqual(expect.arrayContaining(["blob:", "https://*.supabase.co"]));
    expect(d["worker-src"]).toEqual(expect.arrayContaining(["'self'", "blob:"]));
    expect(d["font-src"]).toEqual(expect.arrayContaining(["'self'", "data:"]));
    expect(d["script-src"]).not.toContain("'unsafe-eval'");
    expect(cspHeaderValue({})).not.toContain("vercel.live");
    expect(cspHeaderValue({ vercelPreviewTools: true })).toContain("https://vercel.live");
    expect(cspHeaderName(false)).toBe("Content-Security-Policy");
  });

  it("hiçbir API ucu kontrolsüz `Access-Control-Allow-Origin: *` göndermez", () => {
    const offenders = walk("src").filter((file) => /\.(ts|tsx)$/.test(file) && /Access-Control-Allow-Origin/i.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

describe("Oturum çerezleri", () => {
  it("HTTPS'te Secure, her zaman SameSite=Lax ve Path=/", () => {
    expect(supabaseCookieOptions(true)).toEqual({ path: "/", sameSite: "lax", secure: true });
    expect(supabaseCookieOptions(false).secure).toBe(false);
    expect(serverCookieSecure({ VERCEL: "1" })).toBe(true);
    expect(serverCookieSecure({})).toBe(false);
  });

  it("üç Supabase istemcisi de çerez seçeneğini kullanır; güvenlik çerezleri HttpOnly", () => {
    expect(read("src/lib/supabase/server.ts")).toContain("cookieOptions: supabaseCookieOptions(serverCookieSecure())");
    expect(read("src/lib/supabase/middleware.ts")).toContain('cookieOptions: supabaseCookieOptions(request.nextUrl.protocol === "https:")');
    expect(read("src/lib/supabase/client.ts")).toContain("cookieOptions: supabaseCookieOptions(secure)");
    const gate = read("src/lib/auth/admin-gate.ts");
    expect(gate).toMatch(/httpOnly: true,\s*secure: true,\s*sameSite: "strict"/);
    expect(read("src/lib/auth/device-sessions.ts")).toMatch(/httpOnly: true,\s*sameSite: "lax"/);
  });
});

describe("Sır karşılaştırmaları sabit sürede", () => {
  it("hiçbir uç `Bearer` anahtarını `===` ile karşılaştırmaz", () => {
    const offenders = walk("src").filter(
      (file) => /\.(ts|tsx)$/.test(file) && /[!=]==\s*`Bearer \$\{/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("ortak cron denetimi doğru anahtarı kabul eder, yanlışı ve boşu reddeder; anahtar yoksa kapalı", () => {
    const req = (auth?: string) => new Request("https://cortexplus.app/api/cron/x", { headers: auth ? { authorization: auth } : {} });
    const env = { CRON_SECRET: "c".repeat(32) };
    expect(cronAuthorized(req(`Bearer ${"c".repeat(32)}`), env)).toBe(true);
    expect(cronAuthorized(req(`Bearer ${"c".repeat(31)}d`), env)).toBe(false);
    expect(cronAuthorized(req(), env)).toBe(false);
    expect(cronAuthorized(req(`Bearer ${"c".repeat(32)}`), {})).toBe(false);
  });

  it("bütün cron ve iş uçları ortak denetimi kullanır", () => {
    const routes = walk("src/app/api/cron").concat(walk("src/app/api/jobs")).filter((file) => file.endsWith("route.ts"));
    for (const file of routes) expect(read(file), file).toMatch(/cronAuthorized\(request\)/);
    expect(read("src/lib/content-pool/fill-auth.ts")).toContain('export { cronAuthorized } from "@/lib/notifications/cron-auth"');
  });
});

describe("Güvenlik olayı kaydı sır yazmaz", () => {
  it("anahtar, belirteç ve imza alanları düşer; yol sorgu dizesiz", () => {
    expect(sanitizeMeta({ status: "success", token: "x", secretKey: "y", signature: "z", authorization: "w", count: 2 })).toEqual({ status: "success", count: 2 });
    expect(sanitizeMeta({ note: "a".repeat(200) }).note).toHaveLength(80);
    expect(safePath(new Request("https://cortexplus.app/odeme/veli/abc.def?token=gizli"))).toBe("/odeme/veli/abc.def");
  });
});

describe("Kimlik: her API ucu sunucuda doğrulanmış oturuma, imzaya ya da açık bir gerekçeye dayanır", () => {
  /*
    Oturum gerektirmeyen uçlar ve gerekçeleri. Listede olmayan her `route.ts` kimlik denetimlerinden birini
    çağırmalı (`withUser`, `getUser()` …). Yeni herkese açık uç buraya gerekçesiyle eklenir.
  */
  const PUBLIC_ROUTES: Record<string, string> = {
    "src/app/api/app/version/route.ts": "uygulama sürüm politikası, herkese açık",
    "src/app/api/app/device/route.ts": "K0: uygulamanın cihaz kimliği özeti çereze yazılır; kayıttan önce de çalışır, dakikada 20",
    "src/app/api/app/first-run-metric/route.ts": "ilk açılış hunisi, kimliksiz toplu sayaç (L-1); yalnız gün, platform, adım",
    "src/app/api/mobile/config/route.ts": "mobil yapılandırma, sır taşımaz",
    "src/app/api/apple-app-site-association/route.ts": "Apple evrensel bağlantı dosyası",
    "src/app/api/assetlinks/route.ts": "Android uygulama bağlantı dosyası",
    "src/app/api/health/route.ts": "sağlık denetimi, ayrıntı vermez",
    "src/app/api/csp-report/route.ts": "tarayıcının CSP ihlal raporu",
    "src/app/api/curriculum/route.ts": "herkese açık müfredat",
    "src/app/api/curriculum/[programId]/route.ts": "herkese açık müfredat",
    "src/app/api/curriculum/setup/route.ts": "herkese açık müfredat",
    "src/app/api/auth/signup/route.ts": "kayıt: hız sınırlı, sunucu doğrulamalı",
    "src/app/api/auth/sifre-sifirla/route.ts": "şifre sıfırlama: hız sınırlı, her zaman aynı cevap",
    "src/app/api/auth/giris-ipucu/route.ts": "giriş ipucu: hız sınırlı",
    "src/app/api/auth/eposta-dogrula/route.ts": "imzalı doğrulama bağlantısı",
    "src/app/api/auth/hesap-guvenligi/route.ts": "'Bu ben değilim': imzalı 7 günlük bağlantı, hız sınırlı",
    "src/app/api/hesap-silme/talep/route.ts": "giriş yapmadan silme talebi: hız sınırlı",
    "src/app/api/telif-bildirimi/route.ts": "telif bildirimi hak sahibinden (öğrenci değil): hız sınırlı, bayrak kapalıyken 404",
    "src/app/api/hesap-silme/onay/route.ts": "imzalı silme bağlantısı",
    "src/app/api/email/abonelik/route.ts": "imzalı abonelikten çıkma",
    "src/app/api/bildirim-tercihleri/route.ts": "belirteçli tercih sayfası",
    "src/app/api/bildirim-tercihleri/abonelik/route.ts": "belirteçli tek tık abonelikten çıkma",
    "src/app/api/billing/parent-link/status/route.ts": "imzalı veli bağlantısı",
    "src/app/api/payments/parent-link/route.ts": "imzalı veli bağlantısı (oturum içeride)",
    "src/app/api/payments/parent-link/checkout/route.ts": "imzalı veli bağlantısı",
    "src/app/api/payments/paytr/callback/route.ts": "PayTR imzası (HMAC, sabit sürede)",
    "src/app/api/webhooks/revenuecat/route.ts": "RevenueCat anahtarı (sabit sürede)",
    "src/app/api/webhooks/apple-signin/route.ts": "Apple'ın imzalı bildirimi (JWS, Apple'ın açık anahtarlarıyla; G-3)",
    "src/app/api/uploads/phone/[token]/route.ts": "telefon yükleme kodu",
    "src/app/api/uploads/phone/[token]/prepare/route.ts": "telefon yükleme kodu",
    "src/app/api/uploads/phone/[token]/complete/route.ts": "telefon yükleme kodu",
    "src/app/api/learning/exam-prep/lesson-podcast/route.ts": "kimlik denetimli podcast ucuna iletir",
    "src/app/api/e2e/fotosentez/route.ts": "yalnız geliştirmede ve E2E fikstüründe sabit örnek ses, üretimde 404",
    "src/app/api/e2e/realtime-session/[access]/route.ts": "yalnız E2E fikstüründe, üretimde 404",
    "src/app/api/e2e/realtime-session/[access]/connected/route.ts": "yalnız E2E fikstüründe, üretimde 404",
    "src/app/api/e2e/realtime-session/[access]/tick/route.ts": "yalnız E2E fikstüründe, üretimde 404",
    "src/app/api/e2e/realtime-session/[access]/end/route.ts": "yalnız E2E fikstüründe, üretimde 404",
    "src/app/api/e2e/realtime-session/[access]/turn/route.ts": "yalnız E2E fikstüründe, üretimde 404",
  };
  const AUTH = /withUser\(|requireUser|getUser\(|withAdaptiveUser|realtimeGuard|founderApiGuard|cronAuthorized|adminUserId\(|verifyLevelToken|duelLimit/;

  it("listede olmayan her uç kimlik denetimi çağırır", () => {
    const routes = walk("src/app/api").filter((file) => file.endsWith("route.ts")).map((file) => file.split(path.sep).join("/"));
    const missing = routes.filter((file) => !PUBLIC_ROUTES[file] && !AUTH.test(read(file)));
    expect(missing).toEqual([]);
  });

  it("herkese açık listedeki uçlar hâlâ var (bayat istisna kalmaz)", () => {
    for (const file of Object.keys(PUBLIC_ROUTES)) expect(statSync(path.join(ROOT, file)).isFile(), file).toBe(true);
  });

  it("E2E fikstür uçları üretimde kapalı", () => {
    expect(read("src/lib/tutor/realtime/fixture.ts")).toMatch(/env\.E2E_FIXTURE === "1" && env\.NODE_ENV !== "production" && env\.VERCEL_ENV !== "production"/);
  });

  it("sunucu oturumu `getSession()` ile değil `getUser()` ile doğrulanır", () => {
    const offenders = walk("src/app/api").filter((file) => file.endsWith(".ts") && /auth\.getSession\(\)/.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

describe("Yönetim yolları sunucuda korunur", () => {
  it("her yönetim sayfası koruma çağırır, her yönetim API ucu kurucu kapısından geçer", () => {
    const pages = walk("src/app/admin").filter((file) => file.endsWith("page.tsx"));
    for (const file of pages) expect(read(file), file).toMatch(/requireAdminPage|requireFounderPage/);
    const apis = walk("src/app/api/admin").filter((file) => file.endsWith("route.ts"));
    expect(apis.length).toBeGreaterThan(0);
    for (const file of apis) expect(read(file), file).toContain("founderApiGuard()");
  });

  it("her sunucu eylemi yönetici ya da kurucu denetimiyle başlar; PIN kapısı eylemlerde de istenir", () => {
    const actions = walk("src/app/admin").filter((file) => /actions\.ts$/.test(file));
    for (const file of actions) {
      const src = read(file);
      const exported = src.match(/^export async function \w+/gm) ?? [];
      const guards = src.match(/requireAdminActor\(|requireFounderActor\(|checkFounderActor\(|currentAdminActor\(|currentAdminActorForGate\(|deletionGuard\(/g) ?? [];
      expect(guards.length, file).toBeGreaterThanOrEqual(exported.length);
    }
    const actor = read("src/lib/auth/admin-actor.ts");
    expect(actor).toMatch(/export async function currentAdminActor\(\)[\s\S]*?readAdminGate\(actor\.userId\)[\s\S]*?gate\.passed \? actor : null/);
    // Kapısız rol denetimi yalnız kapı sayfasının kendi eylemlerinde.
    const forGate = walk("src").filter((file) => /\.(ts|tsx)$/.test(file) && read(file).includes("currentAdminActorForGate()"));
    expect(forGate.map((file) => file.split(path.sep).join("/")).sort()).toEqual(["src/app/admin/kapi/actions.ts", "src/lib/auth/admin-actor.ts"]);
  });
});

describe("Gizli anahtarlar istemciye sızmaz", () => {
  it("sır taşıyan hiçbir değişken NEXT_PUBLIC_ önekiyle okunmaz", () => {
    const names = new Set<string>();
    for (const file of walk("src").concat(["next.config.ts", ".env.example"])) {
      if (!/\.(ts|tsx|example)$/.test(file)) continue;
      for (const m of read(file).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) names.add(m[0]);
    }
    const secretish = [...names].filter((name) => /SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|_PASS\b|TOKEN|MERCHANT|SALT|OPENAI|RESEND|WEBHOOK/.test(name));
    expect(secretish).toEqual([]);
  });

  it("sunucu sırlarını okuyan env modülü `server-only`", () => {
    expect(read("src/lib/env.ts").startsWith('import "server-only";')).toBe(true);
    expect(read("src/lib/security/security-event.ts").startsWith('import "server-only";')).toBe(true);
  });

  it(".env.example yalnız boş ya da örnek değer taşır; .env dosyaları git dışında", () => {
    for (const line of read(".env.example").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!m) continue;
      if (/SECRET|KEY$|_KEY_|PASS|TOKEN|SALT|PRIVATE/.test(m[1]) && !/^(NEXT_PUBLIC_|APNS_KEY_ID)/.test(m[1])) expect(m[2], m[1]).toBe("");
    }
    expect(read(".gitignore")).toMatch(/^\.env\*/m);
    const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n");
    const leaks = tracked.filter((file) => /(^|\/)\.env(?!\.example$)|\.(pem|p8|p12|key|keystore|jks|bak|log)$|\.sql\.bak$/.test(file));
    expect(leaks).toEqual([]);
  });
});

describe("Veritabanı: SECURITY DEFINER işlevleri", () => {
  const migrations = readdirSync(path.join(ROOT, "supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
  const audit = read("supabase/migrations/20261204120000_guvenlik_denetimi.sql");

  it("son tanımında search_path sabitlenmemiş SECURITY DEFINER işlevi kalmaz (göçle birlikte)", () => {
    const state = new Map<string, { secdef: boolean; path: boolean }>();
    for (const file of migrations) {
      const sql = read(`supabase/migrations/${file}`);
      const re = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?([a-z0-9_]+)"?\s*\(/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sql))) {
        const start = m.index;
        const open = sql.slice(start).search(/\$([a-z_]*)\$/i);
        if (open < 0) continue;
        const tag = sql.slice(start + open).match(/^\$([a-z_]*)\$/i)![0];
        const close = sql.indexOf(tag, start + open + tag.length);
        const semi = sql.indexOf(";", close + tag.length);
        const header = sql.slice(start, start + open) + " " + sql.slice(close + tag.length, semi);
        state.set(m[1].toLowerCase(), { secdef: /SECURITY\s+DEFINER/i.test(header), path: /SET\s+search_path/i.test(header) });
        re.lastIndex = semi > 0 ? semi : close;
      }
      for (const alter of sql.matchAll(/ALTER\s+FUNCTION\s+(?:public\.)?"?([a-z0-9_]+)"?[^;]*SET\s+search_path/gi)) {
        const entry = state.get(alter[1].toLowerCase());
        if (entry) entry.path = true;
      }
    }
    const fixedByAudit = new Set(["referral_multiplier", "referral_summary", "puzzle_submit", "puzzle_leaderboard", "puzzle_my_day", "increment_user_app_view", "user_app_feed"]);
    const open = [...state].filter(([name, s]) => s.secdef && !s.path && !fixedByAudit.has(name)).map(([name]) => name);
    expect(open).toEqual([]);
    for (const name of fixedByAudit) expect(audit).toContain(`'${name}'`);
    expect(audit).toContain("ALTER FUNCTION %s SET search_path = public, pg_temp");
  });

  it("başka kullanıcının kimliğini alan işlevler istemciye kapalı, öğrencinin kendi işlevleri anon'a kapalı", () => {
    for (const name of ["account_verified", "referral_counted", "referral_multiplier", "increment_prep_view"]) {
      expect(audit).toContain(`'${name}'`);
    }
    expect(audit).toContain("REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated");
    expect(audit).toContain("REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon'");
    expect(audit).toMatch(/'school_feed', 'school_summary', 'referral_summary'/);
    // Göç yalnız yetki ve ayar değiştirir: tablo, veri, işlev gövdesi yok.
    const code = audit.split(/\r?\n/).filter((line) => !line.trimStart().startsWith("--")).join("\n");
    expect(code).not.toMatch(/\b(DROP|DELETE|TRUNCATE|UPDATE|INSERT|CREATE\s+(OR\s+REPLACE\s+)?FUNCTION)\b/i);
  });

  it("kısıtlanan işlevleri çağıran SQL işlevlerinin hepsi SECURITY DEFINER; politika kullanmıyor", () => {
    const all = migrations.map((file) => read(`supabase/migrations/${file}`)).join("\n");
    for (const name of ["account_verified", "referral_counted", "referral_multiplier"]) {
      const policies = [...all.matchAll(/CREATE POLICY[^;]*;/gi)].filter((p) => p[0].includes(`${name}(`));
      expect(policies, name).toEqual([]);
    }
  });
});

describe("Ödemede fiyat sunucudan", () => {
  it("PayTR ve veli bağlantısı fiyatı plan satırından okur; istemci gövdesinde tutar alanı yok", () => {
    const token = read("src/app/api/payments/paytr/create-token/route.ts");
    const schema = token.slice(token.indexOf("const bodySchema"), token.indexOf("export async function POST"));
    expect(schema).not.toMatch(/amount|price|credit/i);
    expect(token).toMatch(/\.from\("plans"\)[\s\S]*price_try/);
    const parent = read("src/app/api/payments/parent-link/checkout/route.ts");
    expect(parent).toMatch(/service\.from\("plans"\)\.select\("id, name, price_try"\)/);
    expect(read("src/lib/payments/paytr.ts")).toMatch(/return crypto\.timingSafeEqual\(expectedBuffer, providedBuffer\)/);
  });
});
