import { readGuest, rememberGuest, resumeGuest, SAMPLES, type GuestDraft } from "./guest-lesson";
import { bindPreview } from "./sample-continuity";
import { DETAILS } from "./first-run";

export const PLAN_TRANSFER_PATH = "/deneme-sinavlari/planimi-kaydet";
export const SAVED_PLAN_PATH = "/deneme-sinavlari/hazirliklarim";
const INTENT = "cp.guest.plan.transfer.1";
const MAX_AGE = 30 * 60 * 1000;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

type Intent = { id: string; draft: GuestDraft; at: number; owner?: string };
const same = (a: GuestDraft | null, b: GuestDraft) => a?.goal === b.goal && a.detail === b.detail && a.sample === b.sample;

/** Kaydet düğmesi bu sekme için yetki verir. Yalnız cihazda kayıt olması giriş sonrası yeterli değildir. */
export function approvePlanTransfer(draft: GuestDraft) {
  try {
    if (!same(resumeGuest(), draft)) return false;
    const intent: Intent = { id: crypto.randomUUID(), draft, at: Date.now() };
    sessionStorage.setItem(INTENT, JSON.stringify(intent));
    return true;
  } catch { return false; }
}

export function planTransfer(owner?: string): Intent | null {
  try {
    const raw = sessionStorage.getItem(INTENT);
    if (!raw || raw.length > 800) return null;
    const pending = JSON.parse(raw) as Intent;
    if (!Number.isSafeInteger(pending.at) || pending.at > Date.now() || Date.now() - pending.at >= MAX_AGE ||
        !UUID.test(pending.id) || !pending.draft || !same(resumeGuest(), pending.draft) ||
        (pending.owner && pending.owner !== owner)) return null;
    if (owner && !pending.owner) {
      pending.owner = owner;
      sessionStorage.setItem(INTENT, JSON.stringify(pending));
    }
    return pending;
  } catch { return null; }
}

export function finishPlanTransfer(id?: string, owner?: string) {
  try {
    if (id) {
      const approved = planTransfer(owner);
      if (!approved || approved.id !== id || !owner) return;
      bindPreview(approved.draft, owner);
      rememberGuest(null);
    }
    sessionStorage.removeItem(INTENT);
  } catch { /* Yalnız bu sekme etkilenir. */ }
}

export function planDestination(path: string) {
  // Davet, dosya, onay ve diğer özel hedefler korunur.
  return path === "/ogretmen" && planTransfer() ? PLAN_TRANSFER_PATH : path;
}

export function draftExam(draft: GuestDraft): string | null {
  if (draft.goal === "yks") return draft.detail === "lgs" ? "lgs" : "yks";
  if (draft.goal === "akad") return draft.detail;
  if (draft.goal === "okul") return draft.detail;
  return null;
}

export function examFamily(type: string, prefs: unknown): string | null {
  const values = prefs as { examTrack?: string; officialPlan?: {exam?: string}; curriculum?: {programId?: string} } | null;
  const track = values?.officialPlan?.exam ?? values?.examTrack ?? type;
  if (typeof track !== "string") return null;
  const label = track.toLowerCase().trim();
  if (/^(ayt|tyt|yks)\b/.test(label)) return "yks";
  if (/^(lgs|kpss|tus|dus|yds|ales|dgs)\b/.test(label)) return label.split(/\b/)[0]!;
  const grade = /^(9|10|11|12)\.?\s*sınıf/.exec(label)?.[1];
  return grade ? `s${grade}` : null;
}

export type UnfinishedPlan = { id: string; title: string; exam: string | null; done: number; total: number };
export function matchingPlan(draft: GuestDraft, existing: UnfinishedPlan[]) {
  const family = draftExam(draft);
  if (!family) return null;
  return existing.find(p => p.exam === family && p.done > 0 && p.done < p.total) ?? null;
}

export function samplePlan(draft: GuestDraft) {
  const sample = SAMPLES[draft.sample];
  const detail = draft.goal && DETAILS[draft.goal].find(d => d.id === draft.detail);
  const label = detail ? detail.title : "Kendi hızımda";
  return {
    title: `${label} · ${sample.subject}`,
    tasks: [sample.topic, ...sample.follow],
    status: `sample-v1:${draft.goal}:${draft.detail}:${draft.sample}`,
  };
}

export function parseSampleStatus(status: string) {
  const [prefix, goal, detail, sample] = status.split(":");
  if (prefix !== "sample-v1") return null;
  return readGuest(JSON.stringify({goal, detail, sample, at: 0}), 0);
}
