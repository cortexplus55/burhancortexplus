// Karar 10.9–10.10. Onay, denenen sürümle sınırlıdır. İçerik ve ortam ayrı ayrı doğrulanır.
import { pathToFileURL } from "node:url";
// Production runs Node 24 before installing dependencies. This catalogue has only type imports.
import { PLAN_CREDIT_GRANTS, TOPUP_PACKS } from "../src/lib/credits/config.ts";

const controls = [
  "gallery", "physicalAndroid", "physicalIOS", "realTutor", "payments", "privacy",
  "learning", "restore", "load", "retryReview", "database", "rollback",
  "realPdf", "sameRevisionTests", "costReview", "invoicesVerified", "ownerLessonDesignApproved",
  // Client percentages do not isolate payment callbacks, workers or old SDKs.
  "paidNetSalesVerified", "afterTaxNetMarginVerified", "providerCostsReconciled",
  "legacyPaidWritesBlocked", "singleWriterVerified", "legacyWritesDrained",
  "priorChargesReconciled", "compatibleRollbackVerified",
];
// A sample passing, a partial decision, or a duplicate ID is not acceptance.
// This list belongs to the owner's SHA-bound record, never to the CI test totals.
const decisionIds = [
  ...Array.from({ length: 100 }, (_, i) => "K" + String(i + 1).padStart(3, "0")),
  ...Array.from({ length: 80 }, (_, i) => (3 + Math.floor(i / 10)) + "." + (i % 10 + 1)),
];

// Finance attests to the worst permitted use of each paid offer after taxes
// and cost allocation. CI gets only the sign, never invoice lines or amounts.
const grants = [...PLAN_CREDIT_GRANTS, ...TOPUP_PACKS];
const offers = ["web", "android", "ios"].flatMap(channel =>
  grants.map(({ slug }) => channel + "/" + slug));

function fullUseAccepted(review, sha) {
  if (review?.sha !== sha || review.tariff !== "v1" || !Array.isArray(review.results) || Object.keys(review).length !== 3) return false;
  const missing = new Set(offers);
  if (!missing.size || missing.size !== offers.length || review.results.length !== missing.size) return false;
  for (const row of review.results) {
    if (typeof row?.channel !== "string" || typeof row.slug !== "string" ||
        Object.keys(row).length !== 5 || row.allCostsAllocated !== true ||
        !grants.some(item => item.slug === row.slug && item.credits === row.credits) ||
        !(row.netSign === 1 || Object.is(row.netSign, 0)) ||
        !missing.delete(row.channel + "/" + row.slug)) return false;
  }
  return missing.size === 0;
}

// The UI may roll back. The API, workers and callback must stay on the
// same protected, tested writer. Recheck the counts at every manual step.
export function writerReady(writer, sha) {
  const db = writer?.snapshot;
  const review = writer?.zeroCreditReview;
  // No debit can mean no financial exposure, never proof of a delivered episode.
  // Keep independent delivery review outside the financial ledger and CI logs.
  if (!Number.isSafeInteger(db?.zeroCreditUnconfirmed) || db.zeroCreditUnconfirmed < 0) return false;
  if ((db.zeroCreditUnconfirmed > 0 || review !== undefined) && (review?.sha !== sha ||
      review?.reviewed !== db.zeroCreditUnconfirmed || review?.unknownDeliveries !== 0)) return false;
  // Only entirely expired, accounted-for drafts may remain. An old tab is
  // independently counted by the routing/drain observation, even after expiry.
  if (!Number.isSafeInteger(db.expiredLegacyExams) || db.expiredLegacyExams < 0 ||
      db.unhandedLegacyExams !== db.expiredLegacyExams ||
      db.unknownLegacyDeadlines !== 0 || db.graceLegacyExams !== 0) return false;
  return typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha) && writer?.sha === sha &&
    writer.legacySessions === 0 && writer.legacyWorkers === 0 && writer.refreshVerified === true &&
    db?.guards === true && db.pendingLegacy === 0 && db.unresolvedLegacy === 0 && db.openLegacyExams === 0 &&
    ["lesson", "exam", "podcast", "board", "worker", "callback", "direct", "rollback"]
      .every(route => writer.routes?.[route] === sha);
}

export function accepted(approval, sha, rollout) {
  const ids = approval?.acceptedDecisions;
  if (!Array.isArray(ids) || ids.length !== decisionIds.length) return false;
  const confirmed = new Set(ids);
  if (!decisionIds.every(id => confirmed.has(id))) return false;
  if (!/^[a-f0-9]{40}$/.test(sha) || approval?.sha !== sha || approval.ownerApproved !== true ||
      approval.critical !== 0 || approval.high !== 0 || approval.journeys !== 10 ||
      approval.light !== 150 || approval.dark !== 150 ||
      !controls.every(key => approval[key] === true)) return false;
  // The same-SHA review attests to actual invoices. Never infer the margin
  // from a displayed, rounded percentage or expose invoice data in a CI variable.
  if (!Number.isFinite(approval.netMarginPct) || approval.netMarginPct < 25 || approval.netMarginPct > 100) return false;
  if (!fullUseAccepted(approval.fullUseReview, sha) || !writerReady(approval.writer, sha)) return false;
  const stages = rollout?.stages;
  return rollout?.target === "production" && Array.isArray(stages) && stages.length === 3 &&
    [5, 25, 100].every((n, i) => stages[i]?.targetPercentage === n &&
      !stages[i].linearShift && (i === 2 || stages[i].requireApproval === true));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { CP_RELEASE_ACCEPTANCE, GITHUB_SHA, VERCEL_PROJECT_ID, VERCEL_ORG_ID, VERCEL_TOKEN } = process.env;
  const approval = JSON.parse(CP_RELEASE_ACCEPTANCE || "null");
  if (!approval || approval.sha !== GITHUB_SHA || !VERCEL_TOKEN ||
      VERCEL_PROJECT_ID !== "prj_fBxyWhMERs4pZUq9sJMaVa9Gt29A" || VERCEL_ORG_ID !== "team_7fZJmWjbQtKXSDwCZCA4s7Ym") {
    throw Error("Bu sürüme ait yayın kaydı veya hedef doğrulanamadı.");
  }
  const config = await fetch("https://api.vercel.com/v1/projects/" + VERCEL_PROJECT_ID +
    "/rolling-release/config?teamId=" + VERCEL_ORG_ID, {
    redirect: "error", signal: AbortSignal.timeout(15000), headers: { Authorization: "Bearer " + VERCEL_TOKEN },
  });
  if (!config.ok || !accepted(approval, GITHUB_SHA, (await config.json()).rollingRelease)) {
    throw Error("Yayın koşulları veya kademeli geçiş ayarları eksik. Dağıtım durduruldu.");
  }
}
