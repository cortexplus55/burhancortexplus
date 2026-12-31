#!/usr/bin/env bash
# Simülatör için izole Next.js. / → /kayit geçişi, yerel kapı ve bileşenler
# aynı ağaçtan. Bu işlem yalnızca test kopyasını hazırlar.
set -euo pipefail
root=$PWD
dir=${1:?}
[[ -d "$dir" && "$dir" = "${RUNNER_TEMP:?}"/welcome.* ]]
mkdir "$dir/web"
git archive HEAD -- src public mobile/www tailwind.config.ts tsconfig.json next.config.ts package.json postcss.config.mjs |
  tar -xf - -C "$dir/web"
if [[ ! -d tests/local/qa-fonts/node_modules ]]; then
  npm ci --prefix tests/local/qa-fonts --ignore-scripts --no-audit --no-fund
fi
cd "$dir/web"
ln -s "$root/node_modules" node_modules
node <<'NODE'
const fs = require("node:fs"), path = require("node:path");
for (const file of fs.readdirSync("src/app", {recursive:true})) {
  if (["page.tsx","kayit/page.tsx","api/mobile/config/route.ts"].includes(file)) continue;
  if (/^(page\.tsx|route\.ts|opengraph-image\.tsx|twitter-image\.tsx|sitemap\.ts|robots\.ts|manifest\.ts)$/.test(path.basename(file))) {
    fs.renameSync("src/app/"+file, "src/app/"+path.dirname(file)+"/unused-"+path.basename(file));
  }
}
// Bu geçici kopya sadece karşılama yolunu paketler.
const ts = JSON.parse(fs.readFileSync("tsconfig.json", "utf8"));
ts.include = ["next-env.d.ts", "src/**/*.d.ts", ".next/types/**/*.ts", "src/middleware.ts", "src/app/layout.tsx",
  "src/app/page.tsx", "src/app/kayit/page.tsx", "src/app/api/mobile/config/route.ts"];
fs.writeFileSync("tsconfig.json", JSON.stringify(ts));
const config = fs.readFileSync("next.config.ts", "utf8");
fs.writeFileSync("next.config.ts", config.replace("const nextConfig: NextConfig = {",
  "const nextConfig: NextConfig = { webpack(config){config.resolve.symlinks=false;config.cache=false;return config},")
  .replace("experimental: {","experimental: { cpus: 2,"));
NODE
exec env -i PATH="$PATH" HOME="$dir" TMPDIR="$dir" NEXT_TELEMETRY_DISABLED=1 \
  NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$root/tests/local/qa-fonts/google.cjs" \
  NEXT_PUBLIC_APP_URL=http://127.0.0.1:3177 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3177 \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-test-only SUPABASE_SECRET_KEY=local-test-only \
  NODE_OPTIONS="--import=file://$root/tests/local/loopback-only.mjs --max-old-space-size=4250" \
  node node_modules/next/dist/bin/next build
