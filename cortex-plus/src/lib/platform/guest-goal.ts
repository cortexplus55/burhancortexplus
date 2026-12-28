import { DETAILS, type GoalId } from "./first-run";
import { SAMPLES, guestSubjects, type SampleId } from "./guest-lesson";

export type GuestTarget = { goal: GoalId; detail: string; sample?: SampleId };

// The unedited transcript never leaves the field. Keep only unambiguous catalog matches.
const plain = (text: string) => text.toLocaleLowerCase("tr").replace(/ı/g, "i")
  .normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

export function matchGuestSubject(input: string, subjects: SampleId[]) {
  const words = plain(input).split(" ");
  const found = subjects.filter(id => words.some(word => word.startsWith(plain(SAMPLES[id].subject))));
  // Yalnız açık bir konu ve uygun hedef varsa hazır ders dışına çık.
  if (subjects.includes("math")) {
    const text = words.join(" ");
    const fraction = /\b(?:kesir|kesri|kesrin|kesirler|kesirleri|kesirlerde)\b/.test(text);
    const ratio = /\b(?:dogru oranti|oran (?:ve )?oranti)(?:yi|da)?\b/.test(text);
    if (fraction || ratio) {
      if (found.some(id => id !== "math") || (fraction && ratio) || /\b(?:degil|istemiyorum|ters|yuzde|ondalik|toplama|carpma|bolme|cikarma)\b/.test(text)) return undefined;
      return fraction ? "fraction" : "ratio";
    }
  }
  return found.length === 1 ? found[0] : undefined;
}

const grades = new Map([
  ["besinci","5"], ["altinci","6"], ["yedinci","7"], ["sekizinci","8"],
  ["dokuzuncu","9"], ["onuncu","10"], ["on birinci","11"], ["on ikinci","12"],
]);

export function parseGuestGoal(input: string): GuestTarget | null {
  const text = plain(input);
  // Olumsuz hedef, cümlede sınıf veya sınav adı geçse bile tarihli plan açmaz.
  if (/\b(?:sinavsiz|sinavim yok|sinav yok|sinav hedefim yok|sinav olmadan|sinava hazirlanmiyorum|sinav icin degil)\b/.test(text)) {
    return {goal:"genel", detail:"", sample:matchGuestSubject(input, guestSubjects({goal:"genel",detail:""}))};
  }
  const codes = new Set(text.split(" ").filter(word =>
    ["yks", "tyt", "ayt", "lgs"].includes(word) || DETAILS.akad.some(d => d.id === word)));
  if (codes.has("tyt") || codes.has("ayt")) codes.delete("yks");
  const mentioned = new Set([...text.matchAll(/\b([5-9]|1[0-2])\s*(?:inci|uncu)?\s*sinif/g)].map(m => m[1]!));
  for (const [name,number] of grades) if (new RegExp(`\\b${name} sinif`).test(text)) mentioned.add(number);
  const grade = mentioned.size === 1 ? [...mentioned][0] : null;
  const university = /\b(?:vize|final|butunleme)/.test(text);
  const school = /\byazili(?:si|sina|sinda|sindan|m|ma|mda|mdan)?\b/.test(text) || mentioned.size > 0;
  if (codes.size === 2 && codes.has("tyt") && codes.has("ayt") && !university) {
    return { goal:"yks", detail:"yks", sample:matchGuestSubject(input, guestSubjects({goal:"yks",detail:"yks"})) };
  }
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
