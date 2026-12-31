// Build HEAD in a private temporary directory. Never reuse a running site,
// copy ignored files, load a project environment or contact a provider.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const sha = git("rev-parse", "HEAD");
const prefix = git("rev-parse", "--show-prefix");
const temp = mkdtempSync(join(tmpdir(), "cp-qa-"));
const work = join(temp, "app");
const result = { sha, synthetic: true, started: new Date().toISOString(), tests: [] };
console.log("QA", sha, temp);
const record = () => writeFileSync(join(temp, "results.json"), JSON.stringify(result, null, 2));
record();
assert.equal(process.argv.length, 2, "No URL, credentials or external fixtures accepted");
assert.equal(prefix, "cortex-plus/");
assert.ok(!process.env.VERCEL && !process.env.VERCEL_ENV);
mkdirSync(work);
const archive = join(temp, "source.tar");
git("-C", git("rev-parse", "--show-toplevel"), "archive", "--format=tar", "-o", archive, sha + ":" + prefix.slice(0, -1));
execFileSync("tar", ["xf", archive, "-C", work]);
for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  assert.ok(!existsSync(join(work, file)), file);
}
for (const dir of ["", "tests/local/qa-fonts"]) {
  const lock = join(dir, "package-lock.json");
  assert.ok(readFileSync(join(root, lock)).equals(readFileSync(join(work, lock))), "Install dependencies for HEAD first");
  const modules = join(dir, "node_modules");
  cpSync(join(root, modules), join(work, modules), { recursive: true, verbatimSymlinks: true });
}
const env = {
  PATH: process.env.PATH, HOME: temp, LANG: "C.UTF-8", NEXT_TELEMETRY_DISABLED: "1",
  ...(process.env.CHROMIUM_PATH ? { CHROMIUM_PATH: resolve(process.env.CHROMIUM_PATH) } : {}),
  PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || join(process.env.HOME, ".cache/ms-playwright"),
};
const local = join(work, "tests/local/loopback-only.mjs");
async function run(name, args, extra = {}) {
  const entry = { name, state: "running", started: new Date().toISOString() };
  result.tests.push(entry);
  record();
  console.log("QA", name);
  const proc = spawn(process.execPath, args, { cwd: work, env: { ...env, ...extra }, stdio: "inherit" });
  const [code, signal] = await once(proc, "exit");
  Object.assign(entry, { state: code === 0 ? "passed" : "failed", code, signal, ended: new Date().toISOString() });
  record();
  return code === 0;
}

const storage = createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end("[]");
});
storage.listen(3177, "127.0.0.1");
await once(storage, "listening");
try {
  assert.ok(await run("worker", ["scripts/copy-pdf-worker.mjs"]));
  assert.ok(await run("build", ["--max-old-space-size=6144", "--import", local, "node_modules/next/dist/bin/next", "build"], {
    NODE_OPTIONS: "--import=" + pathToFileURL(local).href,
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3177", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test-only",
    SUPABASE_SECRET_KEY: "local-test-only", CIRCLE_NODE_TOTAL: "2", E2E_FIXTURE: "1",
    NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(work, "tests/local/qa-fonts/google.cjs"),
  }));
} finally {
  await new Promise(done => storage.close(done));
}
await run("quiz", [
  "node_modules/vitest/vitest.mjs", "run", "--maxWorkers=1",
  "tests/unit/pdf-quiz-independent.test.ts", "tests/unit/soru-itiraz-odulu.test.ts",
], { NODE_OPTIONS: "--import=" + pathToFileURL(local).href });
await run("learning", [
  "node_modules/vitest/vitest.mjs", "run", "--maxWorkers=1",
  "tests/unit/bilge-pdf-deck.test.ts",
  "tests/unit/bilge-source-disagreement.test.ts",
  "tests/unit/bilge-wire.test.ts",
  "tests/unit/bilge-budget.test.ts",
  "tests/unit/question-report-review.test.tsx",
  "tests/unit/exam-prep-home-path.test.tsx",
  "tests/unit/document-revision.test.ts",
  "tests/unit/pdf-intro-chat.test.ts",
  "tests/unit/sesli-ogretmen-yazi-motoru-sunucu.test.ts",
  "tests/unit/bilge-podcast-command.test.ts",
  "tests/unit/official-plan-priority.test.ts",
  "tests/unit/tahta-sunucu.test.ts",
  "tests/unit/canli-ses-ogretmen-sunucu.test.ts",
  "tests/unit/document-deletion-db.test.ts",
], { NODE_OPTIONS: "--import=" + pathToFileURL(local).href });
await run("postgres", ["tests/local/practice-db.test.mjs"]);
await run("question-void", ["tests/local/question-void-db.mjs"]);
await run("wallet", ["--conditions=react-server", "--import", local, "tests/local/voice-wallet-db.mjs"]);
for (const [name, ...flags] of [
  ["photo", "--upload", "--photo-board"],
  ["pdf", "--upload", "--sample-pdfs", "--lesson-design"],
  ["student-pdf", "--upload", "--student-pdf"],
  ["resume", "--resume-pdf"],
  ["devices", "--review-devices"],
  ["cards", "--upload", "--cards"],
  ["dated", "--lesson-control"],
  ["practice-db", "--practice-db"],
]) {
  await run(name, ["tests/local/student-route.mjs", ...flags], { CP_CAPTURE: join(temp, "captures", name) });
}
result.ended = new Date().toISOString();
record();
const failed = result.tests.filter(t => t.state !== "passed").map(t => t.name);
console.log("QA", sha, join(temp, "results.json"), { failed });
if (failed.length) process.exitCode = 1;
