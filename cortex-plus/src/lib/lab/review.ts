import { experiments, observe, type Experiment } from "./lesson-experiment";
import { period } from "./pendulum";
import { projectile } from "./projectile";

export type LabKind = Experiment | "pendulum" | "projectile" | "heart" | "sky";
export type LabWork =
  | { kind: "heart"; prediction:string }
  | { kind: "sky"; prediction:string }
  | { kind: Experiment; value: number; prediction: string }
  | { kind: "pendulum"; length: number; g: number; prediction: string }
  | { kind: "projectile"; angle: number; prediction?: string };

export const labQuestions = {
  heart: { question:"Akciğer atardamarına kanı hangi odacık pompalar?", choices:["Sağ karıncık","Sol karıncık"], answer:0, clue:"Vücuttan dönen kan önce kalbin sağ tarafına gelir." },
  sky: { question:"Eksen eğikliği sıfırsa 40° kuzeyde aralık ve haziran gündüzleri nasıl değişir?", choices:["Haziran daha uzun","İki süre eşit"], answer:1, clue:"Işınların yıl içindeki geliş açısını düşün." },
  interest: { question: "1.000 TL borcun yıllık basit faizi %6 ise bir yıllık faiz kaç TL?", choices:["60 TL","1.060 TL"], answer:0, clue:"Ana parayı geri ödemekle yalnız faiz tutarını ayır." },
  quadratic: { question: "f(x) = x² ise f(3) kaçtır?", choices:["6","9"], answer:1, clue:"3 sayısını kendisiyle çarp." },
  light: { question: "Dik gelen ışıkta noktasal kaynağa uzaklık üç katına çıkarsa aydınlanma ne olur?", choices:["Üçte birine iner","Dokuzda birine iner"], answer:1, clue:"Uzaklığın karesi paydada." },
  circuit: { question: "12 V gerilim altında 3 Ω dirençten geçen akım kaç amper?", choices:["4","36"], answer:0, clue:"Gerilimi dirence böl." },
  force: { question: "Net kuvvet sabitken kütle üç katına çıkarsa ivme ne olur?", choices:["Üç katına çıkar","Üçte birine iner"], answer:1, clue:"Aynı kuvvet daha büyük bir kütleyi hızlandırıyor." },
  solution: { question: "12 g şekerin bulunduğu 3 L çözeltinin derişimi nedir?", choices:["4 g/L","36 g/L"], answer:0, clue:"Toplam kütleyi litre sayısına böl." },
  cell: { question: "Küp modelin kenarı üç katına çıkarsa yüzeyin hacme oranı ne olur?", choices:["Üçte birine iner","Değişmez"], answer:0, clue:"Alan dokuz, hacim yirmi yedi katına çıkar." },
  pendulum: { question: "Aynı yerde kısa bir sarkacın ipi dört katına çıkarsa küçük açıdaki periyodu ne olur?", choices:["Dört katına çıkar","İki katına çıkar"], answer:1, clue:"Periyot, uzunluğun kareköküyle orantılı." },
  projectile: { question: "Aynı düzey ve ilk hızda, hava direnci yokken hangi açı 25° ile aynı menzili verir?", choices:["65°","45°"], answer:0, clue:"İki açının toplamını 90° yap." },
} as const;

export const labKinds = Object.keys(labQuestions) as LabKind[];
export type LabRecord = { work: LabWork; review: boolean; time: number; attempt?: string };
export type PlanLab = LabRecord & { attempt: string; topicId: string; label: string; lessonAttemptId?: string };
export const LAB_RECORD_EVENT = "cp:lab-work";
export const week = 7 * 24 * 60 * 60 * 1000;

export function labScope(scope?: string, prepId?: string | null) {
  return scope && prepId ? "cp:lab:1:" + scope + ":" + prepId : "";
}

export function describeWork(work: LabWork) {
  if (work.kind === "heart") return "Kalp · Sol karıncık, kanı aort üzerinden vücuda pompalar.";
  if (work.kind === "sky") return "Öğretim modeli · Eğim 0° iken 40° kuzeyde gündüz 12 saat.";
  if (work.kind === "projectile") return projectile(work.angle).summary;
  if (work.kind === "pendulum") return "Sarkaç · " + work.length + " cm, " + work.g.toLocaleString("tr") +
    " m/s² · Periyot " + period(work.length,work.g).toLocaleString("tr", {maximumFractionDigits:2}) + " sn";
  return observe(work.kind, work.value).summary;
}

// Whitelisted parameters only. A prediction is for practice, never an exam
// result, mastery score, payment or order to call a model.
export function parameters(input: unknown): LabWork | null {
  if (!input || typeof input !== "object" || !("kind" in input) ||
      typeof input.kind !== "string" || !Object.hasOwn(labQuestions, input.kind)) return null;
  const work = input as LabWork;
  const prediction = work.prediction ?? "";
  if (work.kind==="heart") return ["aorta","pulmonary"].includes(prediction) ? {kind:work.kind,prediction} : null;
  if (work.kind==="sky") return ["12","16"].includes(prediction) ? {kind:work.kind,prediction} : null;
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
    return work ? { work, time:raw.time, review:raw.review === true, ...(typeof raw.attempt === "string" && {attempt:raw.attempt}) } : null;
  } catch { return null; }
}

export function writeLab(scope: string, work: LabWork, review: boolean, attempt?: string, time = Date.now()) {
  if (!scope) return false;
  try {
    const clean = parameters(work);
    if (!clean) return false;
    localStorage.setItem(scope + ":" + work.kind, JSON.stringify({work:clean, time, review, attempt}));
    window.dispatchEvent(new Event(LAB_RECORD_EVENT));
    return true;
  } catch { return false; }
}

export function needsReview(work: LabWork, previous: boolean) {
  if (!work.prediction) return previous;
  if (work.kind==="heart") return work.prediction!=="aorta";
  if (work.kind==="sky") return work.prediction!=="12";
  if (work.kind === "projectile") return work.prediction !== "same";
  if (work.kind === "pendulum" || work.kind === "quadratic" || work.kind === "interest") return work.prediction !== "up";
  return work.prediction !== "down";
}

export function measuredChange(work:LabWork) {
  if (work.kind==="heart" || work.kind==="sky") return null;
  if (work.kind==="projectile") return {name:"Menzil",unit:"m",from:projectile(30).distance,to:projectile(work.angle).distance};
  if (work.kind==="pendulum") return {name:"Periyot",unit:"sn",from:period(50,9.81),to:period(work.length,work.g)};
  const output = observe(work.kind,work.value);
  const spec = experiments[work.kind];
  return {name:spec.result,unit:spec.unitOut,from:output.before,to:output.result};
}
