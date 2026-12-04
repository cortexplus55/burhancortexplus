#!/usr/bin/env node
/**
 * Paket ölçümü (4 Aralık 2026): `next build`den sonra her sayfanın ilk açılışta indirdiği CSS ve JavaScript.
 * Kök düzen (`/layout`) her sayfaya eklenir. Sayılar sıkıştırılmamış dosya boyutu ve gzip tahmini (Node zlib).
 *
 *   node scripts/paket-olcumu.mjs                 # öntanımlı sayfalar
 *   node scripts/paket-olcumu.mjs /ogretmen/page  # yalnız verilen sayfalar
 *   node scripts/paket-olcumu.mjs --json          # makine okur
 */
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const json = args.includes("--json");
const routes = args.filter((arg) => !arg.startsWith("--"));
const DEFAULT_ROUTES = [
  "/ogretmen/page",
  "/deneme-sinavlari/page",
  "/deneme-sinavlari/[prepId]/page",
  "/araclar/page",
  "/profil/page",
  "/page",
];

if (!existsSync(".next/app-build-manifest.json")) {
  console.error("Önce `next build` (.next/app-build-manifest.json yok).");
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(".next/app-build-manifest.json", "utf8")).pages;
const sizes = new Map();
function size(file) {
  if (!sizes.has(file)) {
    const body = readFileSync(`.next/${file}`);
    sizes.set(file, { raw: body.length, gzip: gzipSync(body).length });
  }
  return sizes.get(file);
}

const rows = (routes.length ? routes : DEFAULT_ROUTES).map((route) => {
  const files = [...new Set([...(manifest["/layout"] ?? []), ...(manifest[route] ?? [])])];
  const sum = (ext) => {
    const list = files.filter((file) => file.endsWith(ext));
    return list.reduce(
      (acc, file) => {
        const s = size(file);
        return { count: acc.count + 1, raw: acc.raw + s.raw, gzip: acc.gzip + s.gzip };
      },
      { count: 0, raw: 0, gzip: 0 },
    );
  };
  return { route, known: Boolean(manifest[route]), css: sum(".css"), js: sum(".js") };
});

if (json) {
  console.log(JSON.stringify(rows, null, 1));
} else {
  const kb = (n) => `${Math.round(n / 1024)} KB`;
  for (const row of rows) {
    if (!row.known) {
      console.log(`${row.route}: derlemede yok`);
      continue;
    }
    console.log(
      `${row.route}\n  CSS ${row.css.count} dosya · ${kb(row.css.raw)} (gzip ~${kb(row.css.gzip)})\n  JS  ${row.js.count} dosya · ${kb(row.js.raw)} (gzip ~${kb(row.js.gzip)})`,
    );
  }
}
