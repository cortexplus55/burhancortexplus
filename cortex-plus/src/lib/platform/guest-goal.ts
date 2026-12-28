import { DETAILS, type GoalId } from "./first-run";
import { SAMPLES, guestSubjects, type SampleId } from "./guest-lesson";

export type GuestTarget = { goal: GoalId; detail: string; sample?: SampleId };

// The unedited transcript never leaves the field. Keep only unambiguous catalog matches.
const plain = (text: string) => text.toLocaleLowerCase("tr").replace(/ı/g, "i")
  .normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

export function matchGuestSubject(input: string, subjects: SampleId[]) {
  const words = plain(input).split(" ");
  const found = subjects.filter(id => words.some(word => word.startsWith(plain(SAMPLES[id].subject))));
  return found.length === 1 ? found[0] : undefined;
}

export function parseGuestGoal(input: string): GuestTarget | null {
  const text = plain(input);
  const codes = new Set(text.split(" ").filter(word =>
    ["yks", "tyt", "ayt", "lgs"].includes(word) || DETAILS.akad.some(d => d.id === word)));
  const grade = /\b(9|10|11|12)\s*(?:inci|uncu)?\s*sinif/.exec(text)?.[1];
  const university = /\b(?:vize|final|butunleme)/.test(text);
  const school = /\byazili/.test(text) || !!grade;
  if (codes.size > 1 || (school && university)) return null;
  let goal: GoalId;
  let detail = "";
  if (codes.size) {
    const code = [...codes][0]!;
    goal = DETAILS.akad.some(d => d.id === code) ? "akad" : "yks";
    detail = code === "ayt" ? /sayisal/.test(text) ? "say" : /esit agirlik/.test(text) ? "ea" : /sozel/.test(text) ? "soz" : "" : code;
  } else if (university) {
    goal = "uni";
    detail = DETAILS.uni.find(d => text.split(" ").includes(plain(d.title)))?.id ?? "";
  } else if (school) {
    goal = "okul";
    detail = grade ? "s" + grade : "";
  } else return null;
  const sample = matchGuestSubject(input, guestSubjects({goal, detail}));
  return {goal, detail, sample};
}
