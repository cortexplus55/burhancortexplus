#!/usr/bin/env node
/*
  CI güvenlik kapısı: npm audit (G9, 17 Aralık 2026). Üretim bağımlılıklarında (devDependencies hariç) yüksek ya da
  kritik açık varsa düşer. Bilinen ve hemen kapatılamayan açıklar `audit-allowlist.json`'da gerekçe ve son tarihle durur;
  son tarihi geçen istisna da düşürür (unutulmasın).
*/
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const allow = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "audit-allowlist.json"), "utf8"));
let raw = "";
try {
  raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", shell: process.platform === "win32" });
} catch (error) {
  raw = error.stdout ?? "";
}
const report = JSON.parse(raw || "{}");
const today = new Date().toISOString().slice(0, 10);
const problems = [];
for (const [name, entry] of Object.entries(report.vulnerabilities ?? {})) {
  if (!["high", "critical"].includes(entry.severity)) continue;
  const advisories = (entry.via ?? []).filter((via) => typeof via === "object").map((via) => via.url);
  const ids = advisories.length ? advisories : [name];
  for (const id of ids) {
    const rule = allow.find((item) => item.id === id || item.package === name);
    if (!rule) problems.push(`${entry.severity} ${name} ${id}: istisna yok`);
    else if (rule.until < today) problems.push(`${entry.severity} ${name} ${id}: istisnanın süresi ${rule.until} doldu`);
  }
}
if (problems.length) {
  console.error("npm audit kapısı:\n" + problems.join("\n"));
  process.exit(1);
}
console.log("npm audit kapısı: yüksek/kritik açık yok (istisnalar dahil).");
