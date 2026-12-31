#!/usr/bin/env node
/*
  Mobil ekran görüntüsü seti (12 Aralık 2026, denetim planı P0): `npm run visual:mobile`.
  `tests/e2e/mobil-galeri-yakalama.spec.ts`'i `E2E_FIXTURE=1` ve `GALERI_YAKALAMA=1` ile çalıştırır; görüntüleri
  `tests/e2e/__galeri__/<cihaz>/` altına (gitignore), ölçümleri `__olcum/` altına yazar ve `RAPOR.md` özetini çıkarır.
  Görsel farklar bilgi amaçlıdır. Açılmayan ekran veya yarım ölçüm işi başarısız kılar.

  Seçenekler: `--ekran=/e2e/mobil` (yalnız bu önekle başlayan adresler), `--klasor=<yol>`, `--rapor-yalniz` (çalıştırmadan
  var olan ölçümlerden rapor).
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, "").split("=");
    return [key, rest.length ? rest.join("=") : "1"];
  }),
);
const outDir = path.resolve(root, args.klasor || path.join("tests", "e2e", "__galeri__"));

let playwrightStatus = 0;
if (!args["rapor-yalniz"]) {
  fs.rmSync(outDir, { recursive: true, force: true });
  // Fotosentez yalnız next dev ile sunuluyor. Canlı sayfa ve ses kapılarına dokunmadan
  // onu ayrı bir yerel süreçte ölç. Dosyaları iki koşu arasında temizleme.
  const devPage = "/e2e/fotosentez";
  const prefix = args.ekran || process.env.GALERI_EKRAN?.trim() || "";
  const split = process.env.CI && !process.env.E2E_BASE_URL?.trim() && devPage.startsWith(prefix);
  const runs = split ? (prefix === devPage ? ["dev"] : ["build", "dev"]) : ["default"];
  for (const run of runs) {
    const filter = run === "build" ? ["--grep-invert", "/e2e/fotosentez$"] : [];
    const result = spawnSync(
      process.execPath,
      [path.join(root, "node_modules", "@playwright", "test", "cli.js"), "test", "mobil-galeri-yakalama", "--project=chromium", "--reporter=dot", ...filter, ...(args.workers ? [`--workers=${args.workers}`] : [])],
      {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, E2E_FIXTURE: "1", GALERI_YAKALAMA: "1", GALERI_KLASOR: outDir, GALERI_EKRAN: run === "dev" ? devPage : prefix },
      },
    );
    if (result.status !== 0) playwrightStatus = result.status ?? 1;
  }
}

const measureDir = path.join(outDir, "__olcum");
const rows = fs.existsSync(measureDir)
  ? fs.readdirSync(measureDir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(measureDir, f), "utf8")))
  : [];
rows.sort((a, b) => a.route.localeCompare(b.route) || a.device.localeCompare(b.device));

const devices = [...new Set(rows.map((r) => r.device))].sort();
const lines = [];
lines.push("# Mobil ekran görüntüsü seti — ölçüm raporu", "");
lines.push(`Tarih: ${new Date().toISOString()} · Ekran: ${new Set(rows.map((r) => r.route)).size} · Cihaz: ${devices.join(", ")} · Görüntü: ${rows.length * 2}`, "");
lines.push("Açılmayan sayfa, eksik ölçüm veya yatay taşma dağıtımı durdurur. Sütunlar: yana taşma (px), 11 px altı yazı sayısı, 44 px altı dokunma hedefi sayısı, alttaki sabit öğede güvenli alan eksikliği, sayfa hatası.", "");

const failed = rows.filter((r) => r.status !== 200 || r.errors.length || !Number.isFinite(r.metrics?.overflow) || r.metrics.overflow > 0);
if (failed.length) {
  lines.push("## Açılmayan, hatalı veya yatay taşan ekranlar", "");
  for (const r of failed) lines.push(`- \`${r.device}\` ${r.route} — durum ${r.status || "yok"} · taşma ${r.metrics?.overflow ?? "ölçülemedi"}${r.errors.length ? `: ${r.errors[0]}` : ""}`);
  lines.push("");
}
const notNative = rows.filter((r) => r.status && r.status < 400 && !r.native);
if (notNative.length) {
  lines.push("## Uygulama kimliği uygulanmayan ekranlar (`html.cx-native` yok)", "");
  for (const r of notNative) lines.push(`- \`${r.device}\` ${r.route}`);
  lines.push("");
}

lines.push("## Ekran başına", "", `| Ekran | ${devices.map((d) => `${d} taşma/yazı/hedef/güvenli alan`).join(" | ")} |`, `|---|${devices.map(() => "---").join("|")}|`);
const byRoute = new Map();
for (const r of rows) {
  if (!byRoute.has(r.route)) byRoute.set(r.route, {});
  byRoute.get(r.route)[r.device] = r;
}
for (const [route, perDevice] of byRoute) {
  const cells = devices.map((d) => {
    const m = perDevice[d]?.metrics;
    if (!m) return "—";
    return `${m.overflow}/${m.smallCount}/${m.targetCount}/${m.safeAreaMissing.length}`;
  });
  lines.push(`| ${route} | ${cells.join(" | ")} |`);
}
lines.push("");

const safe = new Map();
for (const r of rows) for (const item of r.metrics?.safeAreaMissing ?? []) {
  const key = `${item.tag}.${item.cls.split(/\s+/)[0] || "(sınıfsız)"}`;
  safe.set(key, (safe.get(key) ?? new Set()).add(r.route));
}
if (safe.size) {
  lines.push("## Güvenli alan eksik olabilecek alttaki sabit öğeler", "");
  for (const [key, routes] of safe) lines.push(`- \`${key}\` — ${routes.size} ekranda (ör. ${[...routes].slice(0, 3).join(", ")})`);
  lines.push("");
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "RAPOR.md"), lines.join("\n"));
console.log(`\nRapor: ${path.join(outDir, "RAPOR.md")} (${rows.length} ölçüm, ${failed.length} hatalı)`);
process.exit(playwrightStatus || (!rows.length || failed.length ? 1 : 0));
