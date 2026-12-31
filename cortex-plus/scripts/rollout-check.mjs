// Offline only. The checks apply again at each manual step and never change routing.
import { readFileSync } from "node:fs";
import { accepted, writerReady } from "./release-acceptance.mjs";

function advance({ approval, sha, rollout, target, checkpoints }) {
  const required = target === 25 ? [5] : target === 100 ? [5, 25] : null;
  if (!required || typeof sha !== "string" || !accepted(approval, sha, rollout) ||
      !Array.isArray(checkpoints) || checkpoints.length !== required.length) return false;
  return required.every((percent, i) => {
    const evidence = checkpoints[i];
    return evidence?.sha === sha && evidence.percent === percent && writerReady(evidence.writer, sha) &&
      evidence.critical === 0 && evidence.high === 0 && evidence.unknownDeliveries === 0 &&
      evidence.legacyWritesBlocked === true && evidence.singleWriterVerified === true &&
      evidence.sessionsIntact === true && evidence.ledgerReconciled === true &&
      evidence.compatibleRollbackVerified === true && evidence.manualApproval === true;
  });
}

let allowed = false;
try {
  allowed = advance(JSON.parse(readFileSync(0, "utf8")));
} catch {
  // Never print potentially sensitive source data on invalid input.
}
console.log(allowed ? "CHECKS_OK" : "STOP");
if (!allowed) process.exitCode = 1;
