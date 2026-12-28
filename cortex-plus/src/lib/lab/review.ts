import { experiments, observe, type Experiment } from "./lesson-experiment";
import { period } from "./pendulum";
import { projectile } from "./projectile";

export type LabKind = Experiment | "pendulum" | "projectile";
export type LabWork =
  | { kind: Experiment; value: number; prediction: string }
  | { kind: "pendulum"; length: number; g: number; prediction: string }
  | { kind: "projectile"; angle: number; prediction?: string };

export const labQuestions = {
  force: { question: "Net kuvvet sabitken kütle üç katına çıkarsa ivme ne olur?", choices:["Üç katına çıkar","Üçte birine iner"], answer:1, clue:"Aynı kuvvet daha büyük bir kütleyi hızlandırıyor." },
  solution: { question: "12 g şekerin bulunduğu 3 L çözeltinin derişimi nedir?", choices:["4 g/L","36 g/L"], answer:0, clue:"Toplam kütleyi litre sayısına böl." },
  cell: { question: "Küp modelin kenarı üç katına çıkarsa yüzeyin hacme oranı ne olur?", choices:["Üçte birine iner","Değişmez"], answer:0, clue:"Alan dokuz, hacim yirmi yedi katına çıkar." },
  pendulum: { question: "Aynı yerde kısa bir sarkacın ipi dört katına çıkarsa küçük açıdaki periyodu ne olur?", choices:["Dört katına çıkar","İki katına çıkar"], answer:1, clue:"Periyot, uzunluğun kareköküyle orantılı." },
  projectile: { question: "Aynı düzey ve ilk hızda, hava direnci yokken hangi açı 25° ile aynı menzili verir?", choices:["65°","45°"], answer:0, clue:"İki açının toplamını 90° yap." },
} as const;

export const labKinds = Object.keys(labQuestions) as LabKind[];
export type LabRecord = { work: LabWork; review: boolean; time: number };
export const LAB_RECORD_EVENT = "cp:lab-work";
const week = 7 * 24 * 60 * 60 * 1000;

export function labScope(scope?: string, prepId?: string | null) {
  return scope && prepId ? "cp:lab:1:" + scope + ":" + prepId : "";
}

export function describeWork(work: LabWork) {
  if (work.kind === "projectile") return projectile(work.angle).summary;
  if (work.kind === "pendulum") return "Sarkaç · " + work.length + " cm, " + work.g.toLocaleString("tr") +
    " m/s² · Periyot " + period(work.length,work.g).toLocaleString("tr", {maximumFractionDigits:2}) + " sn";
  return observe(work.kind, work.value).summary;
}

// Whitelisted parameters only. A prediction is for practice, never an exam
// result, mastery score, payment or order to call a model.
function parameters(work: LabWork): LabWork | null {
  const prediction = work.prediction ?? "";
  if (!["", "up", "down", "same", "equal"].includes(prediction)) return null;
  if (work.kind === "projectile") {
    if (!Number.isInteger(work.angle) || work.angle < 5 || work.angle > 85) return null;
    return {kind:work.kind, angle:work.angle, prediction};
  }
  if (work.kind === "pendulum") {
    if (!Number.isInteger(work.length) || work.length < 25 || work.length > 200 ||
      work.length % 5 || ![9.81,1.62,3.71].includes(work.g)) return null;
    return {kind:work.kind, length:work.length, g:work.g, prediction};
  }
  if (!Object.hasOwn(experiments,work.kind) || !Number.isInteger(work.value) ||
    work.value < 1 || work.value > experiments[work.kind].max) return null;
  return {kind:work.kind, value:work.value, prediction};
}

export function readLab(scope: string, kind: LabKind): LabRecord | null {
  if (!scope) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(scope + ":" + kind) || "null");
    if (raw?.work?.kind !== kind || !Number.isSafeInteger(raw.time) || raw.time > Date.now() || Date.now()-raw.time >= week) return null;
    const work = parameters(raw.work);
    return work ? { work, time:raw.time, review:raw.review === true } : null;
  } catch { return null; }
}

export function writeLab(scope: string, work: LabWork, review: boolean) {
  if (!scope) return false;
  try {
    const clean = parameters(work);
    if (!clean) return false;
    localStorage.setItem(scope + ":" + work.kind, JSON.stringify({work:clean, time:Date.now(), review}));
    window.dispatchEvent(new Event(LAB_RECORD_EVENT));
    return true;
  } catch { return false; }
}

export function needsReview(work: LabWork, previous: boolean) {
  if (!work.prediction) return previous;
  if (work.kind === "projectile") return work.prediction !== "same";
  if (work.kind === "pendulum") return work.prediction !== "up";
  return work.prediction !== "down";
}
