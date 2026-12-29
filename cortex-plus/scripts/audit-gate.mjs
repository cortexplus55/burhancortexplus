#!/usr/bin/env node
// G9: üretim ağacını denetle. Eksik tarama ya da süresi geçmiş istisna CI'ı durdurur.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

function fail(message) {
  console.error("npm audit kapısı: " + message);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const blocked = new Set(["high", "critical"]);
const rules = JSON.parse(readFileSync(new URL("./audit-allowlist.json", import.meta.url), "utf8"));
if (!Array.isArray(rules)) fail("İstisna listesi geçersiz.");
for (const rule of rules) {
  const date = new Date(rule?.until + "T00:00:00Z");
  if (![rule?.package, rule?.node, rule?.id, rule?.reason].every(v => typeof v === "string" && v.trim()) ||
      !blocked.has(rule.severity) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== rule.until) fail("İstisnanın kapsamı, gerekçesi veya tarihi geçersiz.");
  if (rule.until < today) fail(rule.package + " istisnasının süresi " + rule.until + " tarihinde doldu.");
}

// npm returns 1 both for findings and for command failures. Never print registry error bodies.
const scan = spawnSync("npm", ["audit", "--omit=dev", "--json"], {
  encoding: "utf8", shell: process.platform === "win32",
});
if (scan.error || scan.signal || ![0, 1].includes(scan.status)) fail("Tarama komutu tamamlanamadı.");
let report;
try {
  report = JSON.parse(scan.stdout);
} catch {
  fail("Tarama çıktısı boş veya geçerli JSON değil.");
}

const entries = report?.vulnerabilities;
const summary = report?.metadata?.vulnerabilities;
const deps = report?.metadata?.dependencies;
if (report?.auditReportVersion !== 2 || "error" in report || !entries || typeof entries !== "object" ||
    Array.isArray(entries) || !summary || !Number.isSafeInteger(deps?.prod) || deps.prod < 1 ||
    !Number.isSafeInteger(deps.total) || deps.total < 1) {
  fail("Geçerli üretim raporu alınamadı.");
}

const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
const knownSeverity = level => typeof level === "string" && Object.hasOwn(counts, level);
const problems = [];
let exceptions = 0;
for (const [name, entry] of Object.entries(entries)) {
  if (!name || entry?.name !== name || !knownSeverity(entry.severity) ||
      !Array.isArray(entry.via) || !entry.via.length || !Array.isArray(entry.nodes) || !entry.nodes.length ||
      entry.nodes.some(node => typeof node !== "string" || !node)) fail("Eksik paket bilgisi.");
  counts[entry.severity]++;
  let direct = false;
  for (const via of entry.via) {
    if (typeof via === "string") {
      if (!Object.hasOwn(entries, via)) fail("Dolaylı bulgu raporda eksik.");
      if (blocked.has(entry.severity)) problems.push(name + " üzerinden dolaylı bulgu: " + via);
      continue;
    }
    if (via?.name !== name || !knownSeverity(via.severity) || typeof via.url !== "string" || !via.url) {
      fail("Eksik güvenlik duyurusu.");
    }
    if (!blocked.has(via.severity)) continue;
    direct = true;
    const allowed = entry.nodes.every(node => rules.some(rule =>
      rule.package === name && rule.node === node && rule.id === via.url &&
      rule.severity === via.severity && rule.severity === entry.severity));
    if (!allowed) problems.push(via.severity + " " + name + " " + via.url + " için istisna yok.");
    else exceptions++;
  }
  if (blocked.has(entry.severity) && !direct) problems.push(name + " için doğrulanmış doğrudan istisna yok.");
}

const total = Object.keys(entries).length;
if (summary.total !== total || Object.entries(counts).some(([level, count]) => summary[level] !== count) ||
    (scan.status === 1 && total === 0)) fail("Tarama özeti, bulgular ve çıkış kodu tutarsız.");
if (problems.length) fail(problems.join("\n"));
console.log("npm audit kapısı: üretimde " + counts.high + " yüksek, " + counts.critical +
  " kritik paket. İzinli duyuru sayısı " + exceptions + ".");
