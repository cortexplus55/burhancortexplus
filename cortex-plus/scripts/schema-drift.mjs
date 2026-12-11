#!/usr/bin/env node
/**
 * Göç dosyaları ile canlı şema arasındaki farkı raporlar (12 Aralık 2026, Hazırlık Motoru Aşama 0). YALNIZ OKUR.
 *
 * Çalıştırma (cortex-plus'tan): `node scripts/schema-drift.mjs` · `--json` makine okunur çıktı · `--strict` fark
 * varsa çıkış kodu 1.
 *
 * Nasıl: `supabase/migrations/*.sql` dosyaları sırayla okunur; `public` şemasında oluşturulan tablo, eklenen sütun ve
 * tanımlanan işlev (sonradan silinenler düşülür) beklenen şema olur. Canlı şema PostgREST'in OpenAPI açıklamasından
 * (`GET /rest/v1/`, servis anahtarıyla) okunur: tablo ve görünümler sütunlarıyla, işlevler `/rpc/<ad>` yollarıyla.
 * Hiçbir satır, kullanıcı kaydı ya da dosya okunmaz; hiçbir şey yazılmaz.
 *
 * Sınırlar: PostgREST'in görmediği nesneler (istemciye kapalı şema, servis rolünün yürütemediği işlev, tetikleyici
 * işlevleri) "canlıda yok" görünebilir; rapor bunları "muhtemel" diye ayırır. Dizin, politika ve kısıt denetlenmez
 * (`verify-schema.mjs` fazların kanıt nesnelerini ayrıca arar). Göç kayıt tablosu (`schema_migrations`) PostgREST'te
 * açık değildir; sürüm listesi için Supabase panelini ya da `list_migrations`'ı kullan.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const EXPECTED_URL = "https://dgjfyewgrukglsehyntc.supabase.co";

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"(.*)"$/, "$1");
    }
  }
}

const IDENT = String.raw`(?:"([^"]+)"|([a-z_][a-z0-9_]*))`;
const QUAL = String.raw`(?:(?:public|"public")\.)?${IDENT}`;
const name = (m, i) => (m[i] ?? m[i + 1] ?? "").toLowerCase();

/** Göç metninden public şemasının beklenen hâli (sırayla uygulanır). */
export function expectedSchema(files) {
  const tables = new Map(); // ad → Set(sütun)
  const functions = new Set();
  for (const { sql } of files) {
    const text = sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const statements = text.split(/;\s*(?:\n|$)/);
    for (const raw of statements) {
      const stmt = raw.trim();
      if (!stmt) continue;
      // Başka şema (auth., storage., supabase_migrations.) atlanır.
      let m = stmt.match(new RegExp(String.raw`^create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?${QUAL}\s*\(([\s\S]*)\)`, "i"));
      if (m && !/^create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?:auth|storage|extensions|supabase_\w+)\./i.test(stmt)) {
        const table = name(m, 1);
        const cols = tables.get(table) ?? new Set();
        for (const part of splitTopLevel(m[3])) {
          const col = part.trim().match(/^(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s+/i);
          if (!col) continue;
          const colName = (col[1] ?? col[2]).toLowerCase();
          if (/^(constraint|primary|unique|foreign|check|exclude|like)$/i.test(colName)) continue;
          cols.add(colName);
        }
        tables.set(table, cols);
        continue;
      }
      m = stmt.match(new RegExp(String.raw`^drop\s+table\s+(?:if\s+exists\s+)?${QUAL}`, "i"));
      if (m) {
        tables.delete(name(m, 1));
        continue;
      }
      m = stmt.match(new RegExp(String.raw`^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${QUAL}\s+([\s\S]+)$`, "i"));
      if (m) {
        const table = name(m, 1);
        const body = m[3];
        const rename = body.match(new RegExp(String.raw`^rename\s+to\s+${IDENT}`, "i"));
        if (rename) {
          const cols = tables.get(table);
          tables.delete(table);
          if (cols) tables.set(name(rename, 1), cols);
          continue;
        }
        const cols = tables.get(table);
        if (!cols) continue;
        for (const action of splitTopLevel(body)) {
          const add = action.trim().match(new RegExp(String.raw`^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?${IDENT}\s+`, "i"));
          if (add && !/^add\s+(constraint|primary|unique|foreign|check)/i.test(action.trim())) cols.add(name(add, 1));
          const drop = action.trim().match(new RegExp(String.raw`^drop\s+column\s+(?:if\s+exists\s+)?${IDENT}`, "i"));
          if (drop) cols.delete(name(drop, 1));
          const ren = action.trim().match(new RegExp(String.raw`^rename\s+column\s+${IDENT}\s+to\s+${IDENT}`, "i"));
          if (ren) {
            cols.delete(name(ren, 1));
            cols.add(name(ren, 3));
          }
        }
        continue;
      }
      m = stmt.match(new RegExp(String.raw`^create\s+(?:or\s+replace\s+)?function\s+${QUAL}\s*\(`, "i"));
      if (m && !/^create\s+(?:or\s+replace\s+)?function\s+(?:auth|storage|extensions)\./i.test(stmt)) {
        functions.add(name(m, 1));
        continue;
      }
      m = stmt.match(new RegExp(String.raw`^drop\s+function\s+(?:if\s+exists\s+)?${QUAL}`, "i"));
      if (m) functions.delete(name(m, 1));
    }
  }
  return { tables, functions };
}

/** Virgülle böl, parantez ve tırnak içini bölmeden. */
function splitTopLevel(text) {
  const out = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "," && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out;
}

async function liveSchema(url, key) {
  const response = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/openapi+json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`OpenAPI okunamadı: ${response.status}`);
  const spec = await response.json();
  const tables = new Map();
  for (const [table, def] of Object.entries(spec.definitions ?? {})) {
    tables.set(table.toLowerCase(), new Set(Object.keys(def.properties ?? {}).map((c) => c.toLowerCase())));
  }
  const functions = new Set(
    Object.keys(spec.paths ?? {})
      .filter((p) => p.startsWith("/rpc/"))
      .map((p) => p.slice(5).toLowerCase()),
  );
  return { tables, functions };
}

async function main() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url !== EXPECTED_URL) throw new Error("Beklenen Supabase projesi değil; istek gönderilmedi.");
  if (!key) throw new Error("SUPABASE_SECRET_KEY gerekli (rapora yazılmaz).");

  const dir = path.join(ROOT, "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ file: f, sql: fs.readFileSync(path.join(dir, f), "utf8") }));
  const expected = expectedSchema(files);
  const live = await liveSchema(url, key);

  const missingTables = [...expected.tables.keys()].filter((t) => !live.tables.has(t)).sort();
  const missingColumns = [];
  for (const [table, cols] of expected.tables) {
    const liveCols = live.tables.get(table);
    if (!liveCols) continue;
    for (const col of cols) if (!liveCols.has(col)) missingColumns.push(`${table}.${col}`);
  }
  const missingFunctions = [...expected.functions].filter((f) => !live.functions.has(f)).sort();
  const extraTables = [...live.tables.keys()].filter((t) => !expected.tables.has(t)).sort();

  const report = {
    migrations: files.length,
    lastMigration: files.at(-1)?.file ?? null,
    expected: { tables: expected.tables.size, functions: expected.functions.size },
    live: { tables: live.tables.size, functions: live.functions.size },
    missingTables,
    missingColumns: missingColumns.sort(),
    missingFunctions,
    extraTables,
  };
  if (args.has("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Göç dosyası: ${report.migrations} (son: ${report.lastMigration})`);
    console.log(`Beklenen: ${report.expected.tables} tablo, ${report.expected.functions} işlev · Canlı (PostgREST): ${report.live.tables} tablo/görünüm, ${report.live.functions} işlev`);
    const list = (title, items, note = "") => {
      console.log(`\n${title}: ${items.length}${note}`);
      for (const item of items.slice(0, 80)) console.log(`  - ${item}`);
      if (items.length > 80) console.log(`  … ${items.length - 80} tane daha (--json ile tamamı)`);
    };
    list("Göçte var, canlıda YOK — tablo", missingTables);
    list("Göçte var, canlıda YOK — sütun", report.missingColumns);
    list("Göçte var, canlıda görünmüyor — işlev", missingFunctions, " (muhtemel: istemciye kapalı ya da tetikleyici işlevi olabilir)");
    list("Canlıda var, göçte yok — tablo/görünüm", extraTables, " (görünümler ve elle oluşturulanlar)");
  }
  const drift = missingTables.length + report.missingColumns.length;
  if (args.has("--strict") && drift) process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(2);
  });
}
