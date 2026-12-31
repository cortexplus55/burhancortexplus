import { DETAILS, type GoalId } from "./first-run";
import { allowedSample, SAMPLES, guestSubjects, type SampleId } from "./guest-lesson";

export type GuestTarget = { goal: GoalId; detail: string; sample?: SampleId };

// The unedited transcript never leaves the field. Keep only unambiguous catalog matches.
const plain = (text: string) => text.toLocaleLowerCase("tr").replace(/ı/g, "i")
  .normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

// A subject on its own can use the default lesson. An explicit topic must
// match in full, so “matematikte türev” never silently becomes percentages.
const topics: [SampleId, RegExp][] = [
  ["math", /^(?:yuzde(?:ler|leri)?|yuzde hesabi(?:ni)?|yuzde hesaplama)$/],
  ["fraction", /^(?:kesir|kesri|kesrin|kesirler|kesirleri|kesirlerde|coklugun kesrini bulma)$/],
  ["ratio", /^(?:dogru oranti|oran (?:ve )?oranti)(?:yi|da)?$/],
  ["rank", /^(?:matris(?:in)? ranki(?:ni)?|matrisin rutbesi(?:ni)?)$/],
  ["physics", /^kutle ve agirlik(?: iliskisi)?$/],
  ["english", /^(?:gecmis zamani?|simple past(?: tense)?|past simple)$/],
  ["future", /^(?:gelecek zamani?|simple future|future simple)$/],
  ["stats", /^(?:medyan|ortanca deger)$/],
  ["anatomy", /^anatomik yonler$/],
];

export function matchGuestSubject(input: string, subjects: SampleId[], general = false): SampleId | undefined {
  const words = plain(input)
    .replace(/\b(?:sinavim yok|sinav yok|sinav hedefim yok|sinav olmadan|sinava hazirlanmiyorum|sinav icin degil|on birinci|on ikinci|esit agirlik)\b/g, " ")
    .replace(/\b(?:[5-9]|1[0-2])\s*(?:inci|uncu)?\s*sinif\w*\b/g, " ")
    .replace(/\b(?:sinavsiz|sinif\w*|besinci|altinci|yedinci|sekizinci|dokuzuncu|onuncu|yazili\w*|vize\w*|final\w*|butunleme\w*|yks|tyt|ayt|lgs|sayisal|sozel|sinav\w*)\b/g, " ")
    .replace(/\b(?:pdf|imle|notlarimi|yukleyecegim|ders\w*|icin|konusu\w*|konu|ben|bana|bir|ornek|anlat|anlatir|misin|ogrenmek|istiyorum|calisiyorum|calisacagim|calismak|hazirlaniyorum|zorlaniyorum)\b/g, " ")
    .split(" ").filter(word => word && !DETAILS.akad.some(item => item.id === word));
  const found = new Set<SampleId>();
  const rest = words.filter(word => {
    const subject = subjects.find(id => {
      const name = plain(SAMPLES[id].subject);
      return word.startsWith(name) && /^(?:te|ta|de|da|ten|tan|den|dan|i|yi|im|e|ye)?$/.test(word.slice(name.length));
    });
    if (subject) found.add(subject);
    return !subject;
  }).join(" ").replace(/^(?:ve|veya)(?: |$)/, "");
  if (found.size > 1) return;
  const [subject] = found;
  if (!rest) return subject ?? (subjects.length === 1 ? subjects[0] : undefined);
  const topic = topics.find(([, pattern]) => pattern.test(rest))?.[0];
  if (!topic || !allowedSample(subjects, topic, general)) return;
  if (!subject && (topic === "future" || topic === "english") && /zamani?$/.test(rest)) return;
  if (!subject || SAMPLES[subject].subject === SAMPLES[topic].subject) return topic;
}

const grades = new Map([
  ["besinci","5"], ["altinci","6"], ["yedinci","7"], ["sekizinci","8"],
  ["dokuzuncu","9"], ["onuncu","10"], ["on birinci","11"], ["on ikinci","12"],
]);

export function parseGuestGoal(input: string): GuestTarget | null {
  const text = plain(input);
  // Olumsuz hedef, cümlede sınıf veya sınav adı geçse bile tarihli plan açmaz.
  if (/\b(?:sinavsiz|sinavim yok|sinav yok|sinav hedefim yok|sinav olmadan|sinava hazirlanmiyorum|sinav icin degil)\b/.test(text)) {
    return {goal:"genel", detail:"", sample:matchGuestSubject(input, guestSubjects({goal:"genel",detail:""}), true)};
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
