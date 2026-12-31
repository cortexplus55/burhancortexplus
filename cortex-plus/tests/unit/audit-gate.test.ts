import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const id = "https://github.com/advisories/GHSA-6g55-p6wh-862q";
const node = "node_modules/next/node_modules/postcss";
const rule = { package: "postcss", node, id, severity: "high", reason: "Test için süreli örnek istisna", until: "2099-01-01" };

function report(severity?: "moderate" | "high" | "critical", name = "postcss") {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  if (severity) counts[severity] = counts.total = 1;
  const entry = { name, severity, nodes: [node], via: [{ name, severity, url: id }] };
  return { auditReportVersion: 2, vulnerabilities: severity ? { [name]: entry } : {},
    metadata: { vulnerabilities: counts, dependencies: { prod: 2, total: 2 } } };
}

// Exercise the CI entry point in a private directory. No registry or real exceptions.
function run(data: unknown, status = 1, rules: unknown[] = []) {
  const dir = mkdtempSync(join(tmpdir(), "cp-audit-"));
  try {
    copyFileSync("scripts/audit-gate.mjs", join(dir, "audit-gate.mjs"));
    writeFileSync(join(dir, "audit-allowlist.json"), JSON.stringify(rules));
    writeFileSync(join(dir, "npm"), `#!/usr/bin/env node
if (process.argv.slice(2).join(" ") !== "audit --omit=dev --json") process.exit(9);
process.stdout.write(process.env.REPORT);
process.exitCode = Number(process.env.STATUS);
`, { mode: 0o700 });
    if (process.platform === "win32") writeFileSync(join(dir, "npm.cmd"), '@node "%~dp0npm" %*');
    const result = spawnSync(process.execPath, ["audit-gate.mjs"], { cwd: dir, encoding: "utf8",
      env: { ...process.env, PATH: dir + (process.platform === "win32" ? ";" : ":") + process.env.PATH,
        REPORT: typeof data === "string" ? data : JSON.stringify(data), STATUS: String(status) } });
    expect(result.error).toBeUndefined();
    return result.status;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("yalnız üretimi tarar, temiz raporu ve eşik altındaki bulguyu geçirir", () => {
  expect(run(report(), 0)).toBe(0);
  expect(run(report("moderate"))).toBe(0);
  expect(run(report("high"))).toBe(1);
  expect(run(report("critical"))).toBe(1);
});

it.each(["", "  ", "{", {}, { error: { code: "ENETUNREACH" } }, { vulnerabilities: {} },
  { ...report(), error: {} }, { ...report(), vulnerabilities: [] },
  { ...report(), metadata: { ...report().metadata, dependencies: { prod: 2 } } },
  { ...report(), auditReportVersion: 1 }, { ...report("high"), vulnerabilities: {} },
  { ...report(), vulnerabilities: { postcss: {} } },
])("hatalı veya eksik raporu reddeder %#", data => {
  expect(run(data, 0)).toBe(1);
});

it("komut hatasını bulgu çıkış koduyla karıştırmaz", () => {
  expect(run("", 1)).toBe(1);
  expect(run({ error: "registry" }, 1)).toBe(1);
  expect(run(report(), 1)).toBe(1);
  expect(run(report("moderate"), 2)).toBe(1);
});

it("dolaylı yüksek bulgu ve bozuk risk düzeyi paket istisnasıyla atlanmaz", () => {
  const high = report("high");
  const entry = high.vulnerabilities.postcss!;
  expect(run({ ...high, vulnerabilities: { postcss: { ...entry, via: ["unknown"] } } }, 1, [rule])).toBe(1);
  expect(run({ ...high, vulnerabilities: { postcss: { ...entry, severity: ["high"] } } }, 1, [rule])).toBe(1);
});

it("izin yalnız ilgili paket, bağımlılık yolu, duyuru ve risk düzeyi için geçerlidir", () => {
  expect(run(report("high"), 1, [rule])).toBe(0);
  expect(run(report("high", "other"), 1, [rule])).toBe(1);
  expect(run(report("critical"), 1, [rule])).toBe(1);
  expect(run(report("high"), 1, [{ ...rule, id: undefined }])).toBe(1);
  const high = report("high");
  const entry = high.vulnerabilities.postcss!;
  entry.nodes.push("node_modules/postcss");
  expect(run(high, 1, [rule])).toBe(1);
  entry.nodes.pop();
  entry.via.push({ ...entry.via[0], url: id + "-other" });
  expect(run(high, 1, [rule])).toBe(1);
  entry.via = [];
  expect(run(high, 1, [rule])).toBe(1);
});

it("süresi geçmiş, tarihi geçersiz veya gerekçesiz istisnayı reddeder", () => {
  const expired = { ...rule, until: "2001-01-01" };
  expect(run(report("high"), 1, [expired])).toBe(1);
  expect(run(report(), 0, [expired])).toBe(1);
  expect(run(report("high"), 1, [{ ...rule, until: "2099-02-30" }])).toBe(1);
  expect(run(report("high"), 1, [{ ...rule, reason: "" }])).toBe(1);
});
