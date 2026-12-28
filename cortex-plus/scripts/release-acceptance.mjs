// Karar 10.9–10.10. Onay, denenen sürümle sınırlıdır. İçerik ve ortam ayrı ayrı doğrulanır.
import { pathToFileURL } from "node:url";

const controls = [
  "gallery", "physicalAndroid", "physicalIOS", "realTutor", "payments", "privacy",
  "learning", "restore", "load", "retryReview", "database", "rollback",
];
export function accepted(approval, sha, rollout) {
  if (!/^[a-f0-9]{40}$/.test(sha) || approval?.sha !== sha || approval.ownerApproved !== true ||
      approval.critical !== 0 || approval.high !== 0 || approval.journeys !== 10 ||
      approval.light !== 150 || approval.dark !== 150 ||
      !controls.every(key => approval[key] === true)) return false;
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
