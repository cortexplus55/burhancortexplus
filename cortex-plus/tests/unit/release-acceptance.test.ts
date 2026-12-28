import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { accepted } from "../../scripts/release-acceptance.mjs";

const sha = "a".repeat(40);
const acceptedDecisions = [
  ...Array.from({length:100},(_, i) => "K" + String(i+1).padStart(3,"0")),
  ...[3,4,5,6,7,8,9,10].flatMap(section => Array.from({length:10},(_,i)=>section + "." + (i+1))),
];
const record = {
  acceptedDecisions, sameRevisionTests:true, realPdf:true, costReview:true,
  ownerLessonDesignApproved: true, invoicesVerified: true, netMarginPct: 25,
  sha, ownerApproved: true, critical: 0, high: 0, journeys: 10, light: 150, dark: 150,
  gallery: true, physicalAndroid: true, physicalIOS: true, realTutor: true, payments: true,
  privacy: true, learning: true, restore: true, load: true, retryReview: true, database: true, rollback: true,
};
const rollout = { target: "production", stages: [5,25,100].map(targetPercentage =>
  ({ targetPercentage, requireApproval: targetPercentage < 100 })) };

it("yayın kararı sürüme bağlıdır, eksik tek koşul bile otomatik ve elle yayını durdurur", () => {
  expect(accepted(record, sha, rollout)).toBe(true);
  expect(accepted(record, "b".repeat(40), rollout)).toBe(false);
  for (const key of Object.keys(record)) {
    expect(accepted({ ...record, [key]: undefined }, sha, rollout), key).toBe(false);
  }
  for (const change of [{ high:1 }, { dark:149 }, { physicalIOS:false }, { ownerApproved:false }, { retryReview:false }]) {
    expect(accepted({ ...record, ...change }, sha, rollout)).toBe(false);
  }
  expect(accepted(record, sha, null)).toBe(false);
  for (const bad of [{ targetPercentage:50 }, { requireApproval:false }, { linearShift:true }]) {
    expect(accepted(record, sha, { ...rollout, stages: rollout.stages.map((s,i) => i===1 ? {...s,...bad} : s) })).toBe(false);
  }
  const deploy = readFileSync("../.github/workflows/vercel-deploy.yml", "utf8");
  const ci = readFileSync("../.github/workflows/ci.yml", "utf8");
  expect(ci.split("  mobil-galeri:")[1]).not.toMatch(/continue-on-error: true|if: github.event_name/);
  const order = deploy.split("run: node cortex-plus/scripts/release-acceptance.mjs");
  expect(order).toHaveLength(3);
  expect(deploy.match(/actions\/workflows\/ci\.yml\/runs\?branch=main&event=push&head_sha=\$GITHUB_SHA/g)).toHaveLength(2);
  expect(deploy.match(/if \[\[ "\$passed" != "\$GITHUB_SHA" \]\]/g)).toHaveLength(2);
  expect(deploy.match(/\.conclusion=="success"/g)).toHaveLength(2);
  expect(order[1]).toContain("vercel build --prod");
  expect(order[2]).toContain("vercel deploy --prebuilt --prod");
});

it("gerçek galeri komutu temiz ölçümü geçirir, taşmayı ve yarım ölçümü durdurur", () => {
  const dir = mkdtempSync(join(tmpdir(), "cp-gallery-"));
  const file = join(dir,"__olcum","test.json");
  mkdirSync(join(dir,"__olcum"));
  try {
    for (const [metrics,expected] of [[{ overflow:0 },0], [{overflow:3},1], [null,1]] as const) {
      writeFileSync(file,JSON.stringify({ route:"/test", device:"android", status:200, errors:[],
        metrics:metrics && { ...metrics, smallCount:0, targetCount:0, safeAreaMissing:[] } }));
      const result=spawnSync(process.execPath,["scripts/visual-mobile.mjs","--rapor-yalniz","--klasor="+dir]);
      expect(result.status,result.stderr.toString()).toBe(expected);
      expect(readFileSync(join(dir,"RAPOR.md"),"utf8").includes("Açılmayan, hatalı")).toBe(expected===1);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

it("K100 · 180 farklı karar, aynı sürüm ve PDF kabulü olmadan yayın açılamaz", () => {
  const matrix = readFileSync("docs/kabul-180.md","utf8");
  const ids = Array.from(matrix.matchAll(/^\| (K\d{3}|\d+\.\d+) · /gm), match => match[1]);
  expect(ids.sort()).toEqual([...acceptedDecisions].sort());
  for (const changed of [ids.slice(1), [...ids.slice(1),ids[1]], [...ids,"ek"], ids.map(id=>id==="K051"?"K000":id)]) {
    expect(accepted({...record,acceptedDecisions:changed},sha,rollout)).toBe(false);
  }
  for (const field of ["sameRevisionTests", "realPdf", "costReview"]) {
    expect(accepted({...record,[field]:false},sha,rollout)).toBe(false);
  }
});

it("K051, 10.2 · galeri ve yayın onayı tek başına ders tasarım reddini kaldıramaz", () => {
  for (const value of [undefined, false, "true", 1]) {
    expect(accepted({ ...record, ownerLessonDesignApproved: value }, sha, rollout)).toBe(false);
  }
  expect(accepted({ ...record, ownerApproved: false }, sha, rollout)).toBe(false);
});

it("8.10 · tahmini maliyet, eksik fatura ve yüzde 25'e yuvarlanan marj kabul edilmez", () => {
  for (const value of [undefined, false, "true"]) {
    expect(accepted({ ...record, invoicesVerified: value }, sha, rollout)).toBe(false);
  }
  for (const netMarginPct of [null, undefined, -1, 0, 24.99999, "25", NaN, Infinity, 101]) {
    expect(accepted({ ...record, netMarginPct }, sha, rollout)).toBe(false);
  }
  for (const netMarginPct of [25, 25.01, 50]) {
    expect(accepted({ ...record, netMarginPct }, sha, rollout)).toBe(true);
  }
});
