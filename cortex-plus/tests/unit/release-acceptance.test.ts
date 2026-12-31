import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { accepted } from "../../scripts/release-acceptance.mjs";
import { STORE_CONSUMABLES, STORE_PRODUCTS } from "../../src/lib/billing/store-products";
import { PLAN_CREDIT_GRANTS, TOPUP_PACKS } from "../../src/lib/credits/config";

const sha = "a".repeat(40);
const writer = {
  sha, legacyWorkers: 0, legacySessions: 0, refreshVerified: true,
  routes: { exam: sha, podcast: sha, lesson: sha, board: sha, callback: sha, worker: sha, direct: sha, rollback: sha },
  snapshot: { guards: true, pendingLegacy: 0, unresolvedLegacy: 0, zeroCreditUnconfirmed: 0,
    unhandedLegacyExams: 0, openLegacyExams: 0, graceLegacyExams: 0, expiredLegacyExams: 0, unknownLegacyDeadlines: 0 },
};
const acceptedDecisions = [
  ...Array.from({length:100},(_, i) => "K" + String(i+1).padStart(3,"0")),
  ...[3,4,5,6,7,8,9,10].flatMap(section => Array.from({length:10},(_,i)=>section + "." + (i+1))),
];
// Only the sign leaves the private finance review. These figures are synthetic.
const web = [...PLAN_CREDIT_GRANTS, ...TOPUP_PACKS].map(item => item.slug);
const store = [...STORE_PRODUCTS, ...STORE_CONSUMABLES].map(item => item.slug);
const results = ["web", "android", "ios"].flatMap(channel =>
  (channel === "web" ? web : store).map(slug => ({ channel, slug, allCostsAllocated: true, netSign: 1,
    credits: [...PLAN_CREDIT_GRANTS, ...TOPUP_PACKS].find(item => item.slug === slug)!.credits })));
const record = {
  paidNetSalesVerified: true, afterTaxNetMarginVerified: true, providerCostsReconciled: true,
  fullUseReview: { sha, tariff: "v1", results },
  acceptedDecisions, sameRevisionTests:true, realPdf:true, costReview:true,
  ownerLessonDesignApproved: true, invoicesVerified: true, netMarginPct: 25,
  sha, ownerApproved: true, critical: 0, high: 0, journeys: 10, light: 150, dark: 150,
  gallery: true, physicalAndroid: true, physicalIOS: true, realTutor: true, payments: true,
  privacy: true, learning: true, restore: true, load: true, retryReview: true, database: true, rollback: true,
  legacyPaidWritesBlocked: true, singleWriterVerified: true, legacyWritesDrained: true,
  priorChargesReconciled: true, compatibleRollbackVerified: true, writer,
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

it("K094 · toplam marj %26 olsa bile her kanal ve pakette tam kullanım zarar etmemeli", () => {
  expect([...store].sort()).toEqual([...web].sort());
  expect(results).toHaveLength(15);
  for (const channel of ["web","ios","android"]) {
    expect(results.filter(row=>row.channel===channel).map(row=>row.credits).sort((a,b)=>a-b)).toEqual([200,350,600,600,2200]);
  }
  for (const control of ["paidNetSalesVerified","afterTaxNetMarginVerified","providerCostsReconciled"]) {
    for (const value of [null, false, "true"]) expect(accepted({ ...record, [control]: value }, sha, rollout)).toBe(false);
  }
  for (const tariff of [undefined, "v2"]) {
    expect(accepted({ ...record, fullUseReview: { ...record.fullUseReview, tariff } }, sha, rollout)).toBe(false);
  }
  const check = (rows: unknown[]) =>
    accepted({ ...record, netMarginPct: 26, fullUseReview: { sha, tariff: "v1", results: rows } }, sha, rollout);
  for (const [index, item] of results.entries()) {
    const change = (fields: object) => results.map((row, i) => i === index ? { ...row, ...fields } : row);
    expect(check(change({ netSign: Math.sign(-1) })), item.slug + "/" + item.channel).toBe(false);
    expect(check(change({ netSign: 0 }))).toBe(true);
    expect(check(change({ credits: item.credits - 1 }))).toBe(false);
    expect(check(change({ netSign: 0, allCostsAllocated: false }))).toBe(false);
    expect(check(results.filter((_, i) => i !== index))).toBe(false);
    expect(check(change(results[(index + 1) % results.length]))).toBe(false);
  }
  expect(check([...results].reverse())).toBe(true);
  expect(check([...results, results[0]])).toBe(false);
});

it("8.10 · eksik gider, eski sürüm, bilinmeyen paket veya geçersiz sonuç kabul edilmez", () => {
  const check = (fullUseReview: unknown) => accepted({ ...record, netMarginPct: 26, fullUseReview }, sha, rollout);
  for (const invalid of [null, undefined, true, { sha }, { results }, { sha: "b".repeat(40), tariff: "v1", results }]) {
    expect(check(invalid)).toBe(false);
  }
  const replace = (row: unknown) => check({ sha, tariff: "v1", results: [row, ...results.slice(1)] });
  for (const netSign of [null, undefined, -0, NaN, Infinity, -1, 2, 0.001, "0", false]) {
    expect(replace({ ...results[0], netSign })).toBe(false);
  }
  for (const allCostsAllocated of [undefined, null, false, "true"]) {
    expect(replace({ ...results[0], allCostsAllocated })).toBe(false);
  }
  for (const fields of [{ channel: "other" }, { slug: "other" }, { invoice: "test" }]) {
    expect(replace({ ...results[0], ...fields })).toBe(false);
  }
  expect(replace(null)).toBe(false);
});

it("K066 ve K069 · eski yazıcı, eksik mutabakat veya korunmasız geri dönüş varken %5 başlamaz", () => {
  for (const field of ["legacyPaidWritesBlocked", "singleWriterVerified", "legacyWritesDrained",
    "priorChargesReconciled", "compatibleRollbackVerified"]) {
    for (const value of [false, undefined, "true"]) {
      expect(accepted({ ...record, [field]: value }, sha, rollout), field).toBe(false);
    }
  }
});

it("K097 · sayımlar ve her yolun sürümü olmadan eski onaylar tek başına %5'i açmaz", () => {
  for (const field of Object.keys(writer.routes)) {
    for (const value of [undefined, "f1a626409e0f2f92fd0a25662c4064b31ceafc49"]) {
      expect(accepted({ ...record, writer: { ...writer, routes: { ...writer.routes, [field]: value } } }, sha, rollout)).toBe(false);
    }
  }
  for (const change of [{ sha: "b".repeat(40) }, { refreshVerified: false }, { legacySessions: 1 },
    { legacyWorkers: 1 }, { legacyWorkers: "0" }, { snapshot: null }]) {
    expect(accepted({ ...record, writer: { ...writer, ...change } }, sha, rollout)).toBe(false);
  }
  for (const change of [{ pendingLegacy: 1 }, { unresolvedLegacy: 1 }, { openLegacyExams: 1 },
    { openLegacyExams: undefined }, { guards: false }]) {
    expect(accepted({ ...record, writer: { ...writer, snapshot: { ...writer.snapshot, ...change } } }, sha, rollout)).toBe(false);
  }
});

it("K097 · süre dolması tek başına oturumu kapatmaz, sıfır tutar teslim yerine geçmez", () => {
  const expired = { ...writer.snapshot, unhandedLegacyExams: 11, expiredLegacyExams: 11 };
  const check = (fields: object, extra = {}) =>
    accepted({ ...record, writer: { ...writer, ...extra, snapshot: { ...expired, ...fields } } }, sha, rollout);
  expect(check({})).toBe(true);
  expect(check({}, { legacySessions: 1 })).toBe(false);
  for (const field of ["unknownLegacyDeadlines","openLegacyExams","graceLegacyExams"]) {
    expect(check({ unhandedLegacyExams: 12, [field]: 1 })).toBe(false);
  }
  for (const value of [null, undefined, "0", -1, 0.5, Infinity]) {
    expect(check({ zeroCreditUnconfirmed: value })).toBe(false);
    expect(check({ expiredLegacyExams: value, unhandedLegacyExams: value })).toBe(false);
    expect(check({ unknownLegacyDeadlines: value })).toBe(false);
    expect(check({ graceLegacyExams: value })).toBe(false);
  }
  expect(check({ unhandedLegacyExams: 12 })).toBe(false);
  const free = { zeroCreditUnconfirmed: 8 };
  const review = { sha, reviewed: 8, unknownDeliveries: 0 };
  expect(check(free)).toBe(false);
  expect(check(free, { zeroCreditReview: review })).toBe(true);
  for (const change of [{ reviewed: 7 }, { sha: "b".repeat(40) }, { unknownDeliveries: 1 }]) {
    expect(check(free, { zeroCreditReview: { ...review, ...change } })).toBe(false);
  }
  for (const unresolved of [{ unresolvedLegacy: 1 }, { unhandedLegacyExams: 12, unknownLegacyDeadlines: 1 }]) {
    expect(check({ ...free, ...unresolved }, { zeroCreditReview: review })).toBe(false);
  }
});

it("10.10 · %5'teki durdurma %25 ve %100 için geçerli, eski yazıcı ve belirsiz teslim engel", () => {
  const first = { percent: 5, sha, writer, critical: 0, high: 0, unknownDeliveries: 0, legacyWritesBlocked: true,
    singleWriterVerified: true, sessionsIntact: true, ledgerReconciled: true,
    compatibleRollbackVerified: true, manualApproval: true };
  const next = { ...first, percent: 25 };
  function check(target: number, checkpoints: unknown[], ok = false, approval: unknown = record) {
    const result = spawnSync(process.execPath, ["scripts/rollout-check.mjs"], {
      input: JSON.stringify({ approval, sha, rollout, checkpoints, target }), encoding: "utf8",
    });
    expect(result.status).toBe(ok ? 0 : 1);
    expect(result.stdout.trim()).toBe(ok ? "CHECKS_OK" : "STOP");
  }
  check(25, [first], true);
  check(100, [first, next], true);
  check(100, [next]);
  check(100, [next, first]);
  check(100, [first, { ...next, critical: 1 }]);
  const uncertain = { ...first, writer: { ...writer, snapshot: { ...writer.snapshot, unresolvedLegacy: 1 } } };
  check(25, [uncertain]);
  check(100, [uncertain, next]);
  for (const change of [{ legacySessions: 1 }, { routes: { ...writer.routes, direct: undefined } },
    { snapshot: { ...writer.snapshot, unhandedLegacyExams: 1, unknownLegacyDeadlines: 1 } },
    { snapshot: { ...writer.snapshot, zeroCreditUnconfirmed: 1 } }]) {
    const held = { ...first, writer: { ...writer, ...change } };
    check(25, [held]);
    check(100, [held, next]);
  }
  check(100, [first, { ...next, writer: { ...writer, legacyWorkers: 1 } }]);
  check(25, [first], false, { ...record, retryReview: false });
  check(25, [first], false, { ...record, gallery: false });
  for (const change of [{ critical: 1 }, { high: 1 }, { unknownDeliveries: 1 }, { manualApproval: false },
    { sessionsIntact: false }, { legacyWritesBlocked: false }, { singleWriterVerified: false },
    { sha: "b".repeat(40) }, { ledgerReconciled: undefined }, { compatibleRollbackVerified: false }]) {
    check(25, [{ ...first, ...change }]);
    check(100, [{ ...first, ...change }, next]);
  }
});
