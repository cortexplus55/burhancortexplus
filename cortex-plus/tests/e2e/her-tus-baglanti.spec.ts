import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

/*
  Her tuş kalite kapısı, bağlantı taraması (L-9A, 11 Aralık 2026): kaynaktaki bütün iç adresler (`href`, `router.push`,
  `router.replace`, `redirect`, `permanentRedirect` içindeki sabit yollar) yerel üretim derlemesinde 404 vermez ve
  sunucu hatasıyla düşmez (2xx ya da 3xx). Oturum isteyen sayfa girişe yönlenir (3xx): bu doğru cevaptır. Değişken
  parçalı yollar (`${…}`) sabit kısmı belli olmadığı için taranmaz.
*/

const SRC = path.join(__dirname, "..", "..", "src");
const PATTERNS = [
  /href\s*[=:]\s*\{?\s*["'`](\/[^"'`\s{}]*)["'`]/g,
  /\b(?:router\.(?:push|replace|prefetch)|redirect|permanentRedirect)\(\s*["'`](\/[^"'`\s{}]*)["'`]/g,
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "e2e" && dir.endsWith(path.join("src", "app"))) continue;
      walk(full, out);
    } else if (/\.(tsx?|mdx?)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

function internalPaths(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of walk(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const pattern of PATTERNS) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text))) {
        const raw = match[1]!;
        if (raw.includes("${")) continue;
        const clean = raw.split("#")[0]!.split("?")[0]!;
        if (!clean || clean.startsWith("//")) continue;
        if (/^\/(api|_next|e2e)(\/|$)/.test(clean)) continue;
        // Yönetim yolları yönetici olmayana bilerek 404 döner (güvenlik: varlıkları ele verilmez).
        if (/^\/admin(\/|$)/.test(clean)) continue;
        if (!found.has(clean)) found.set(clean, path.relative(SRC, file));
      }
    }
  }
  return found;
}

test("kaynaktaki bütün iç adresler 404 vermez @her-tus", async ({ request }) => {
  test.setTimeout(300_000);
  const paths = internalPaths();
  expect(paths.size).toBeGreaterThan(40);
  const broken: string[] = [];
  for (const [route, file] of paths) {
    const response = await request.get(route, { maxRedirects: 0, failOnStatusCode: false, timeout: 30_000 });
    const status = response.status();
    if (status === 404 || status >= 500) broken.push(`${status} ${route} (${file})`);
  }
  expect(broken, broken.join("\n")).toEqual([]);
});
