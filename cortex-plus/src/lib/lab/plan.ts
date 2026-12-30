import { markProgressStale } from "@/lib/learning/progress-freshness";
import { labScope, parameters, week, type LabWork, type PlanLab } from "./review";

export const PLAN_CHANGED = "cp:lab-plan";
type Finish = { type: "finish"; attempt: string; time: number; work: LabWork; lessonAttemptId?: string };
type Answer = { type: "answer"; attempt: string; choice: number };
type Change = Finish | Answer;

export function labPlan(owner?: string, prepId?: string | null) {
  if (process.env.NEXT_PUBLIC_BILGE_LABS !== "on" || !owner || !prepId ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(prepId)) return null;
  return {
    prepId, prefix: labScope(owner, prepId) + ":pending:",
    url: "/api/learning/exam-prep/lab?prepId=" + encodeURIComponent(prepId),
    headers: { "x-lab-owner": owner, "Content-Type": "application/json" },
  };
}
type Plan = NonNullable<ReturnType<typeof labPlan>>;
const sending = new Map<string, Promise<boolean>>();

// Save before fetch. Two keys let a quick answer wait for its observation, including after a restart.
export function submitLab(plan: Plan, change: Change): Promise<boolean> {
  const key = plan.prefix + change.attempt + ":" + change.type;
  const running = sending.get(key);
  if (running) return running;
  const value = JSON.stringify(change);
  try { localStorage.setItem(key, value); } catch { /* try direct delivery */ }
  const send = async () => {
    try {
      if (change.type === "answer") {
        const original = plan.prefix + change.attempt + ":finish";
        const pending = sending.get(original);
        if (pending && !await pending) return false;
        if (localStorage.getItem(original)) return false;
      }
      const response = await fetch(plan.url, {
        method: "POST", headers: plan.headers, body: value, keepalive: true, redirect: "error",
      });
      if (response.ok && (await response.json()).saved !== true) return false;
      if (response.ok || [400, 404, 422].includes(response.status)) {
        if (localStorage.getItem(key) === value) localStorage.removeItem(key);
      }
      if (!response.ok) return false;
      markProgressStale(plan.prepId);
      window.dispatchEvent(new Event(PLAN_CHANGED));
      return true;
    } catch { return false; }
  };
  const result = send().finally(() => sending.delete(key));
  sending.set(key, result);
  return result;
}

export async function retryLabs(plan: Plan) {
  // Never upload old local drafts, free text, or another account's pending work.
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(plan.prefix));
    // Complete a pending send first. It may have failed in the same turn that mounted the plan.
    const ordered = [...keys.filter(k => k.endsWith(":finish")), ...keys.filter(k => k.endsWith(":answer"))];
    for (const key of ordered) {
      await sending.get(key);
      let item;
      try { item = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { continue; }
      if (!item || typeof item.attempt !== "string" || plan.prefix + item.attempt + ":" + item.type !== key) continue;
      if (item.type === "finish") {
        const work = parameters(item.work);
        if (!work || !Number.isSafeInteger(item.time) || Date.now() - item.time >= week) {
          localStorage.removeItem(key);
          continue;
        }
        await submitLab(plan, { type: "finish", attempt: item.attempt, time: item.time, lessonAttemptId: item.lessonAttemptId, work });
      } else if (item.type === "answer") {
        await submitLab(plan, { type: "answer", attempt: item.attempt, choice: item.choice });
      }
    }
  } catch { /* Storage may be unavailable, still read the authenticated plan. */ }
}

export async function loadLabPlan(plan: Plan): Promise<PlanLab[]> {
  const response = await fetch(plan.url, { headers: plan.headers, cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("lab_unavailable");
  return (await response.json()).rows;
}
