import "server-only";
import { examTermsHint } from "@/lib/learning/exam-terms";

// Small, pinned snapshots of weekly headings (pp. 3–5), not a university directory.
// SHA-256 of the indexed single-page PDF text lines (trim, omit URL and page breaks, join with LF, UTF-8).
// No staff details, grades, questions or course materials are distributed.
const courses = [
  {
    instructionLanguage: "Türkçe", school: "Ordu", code: "İKT2212013202", title: "Makro İktisat",
    url: "https://oidb.odu.edu.tr/ogrenci/ogr0513/default.aspx?DersID=DHzwtEEHkWFfeKrkz5FQTA%3D%3D&MufredatID=H7q9eW39fvSG+DtnJt%2FkEw%3D%3D&RaporAdi=T4ox+MwXMZRJbJMT%2FVo8f9JdIYSvlJZF1r6lbnFpVzc%3D&Yil=K7ixeY%2FHQs+z6wCIawyq5A%3D%3D",
    textSha256: "bc09a34750b4149faff185dc46e95cfdbd884a9d97df3b9004d242e5555bc6b3",
    topics: [
      "Makro iktisada giriş", "Milli gelir hesabı", "Makro iktisat ekolleri",
      "Tüketim ve yatırım kararları", "Büyüme ve kalkınma", "İstihdam", "Enflasyon",
      "Para talebi", "IS eğrisi", "LM eğrisi", "Makro denge ve politika araçları",
      "Merkez bankasının para politikası",
    ],
  },
  {
    instructionLanguage: "İngilizce", school: "Ege", code: "1303002512018", title: "Introduction to Macroeconomics",
    url: "https://obys.ege.edu.tr/ogrenci/ogr0513/default.aspx?DersID=Do3aIlMgeJR0Y+bFdMrbfg%3D%3D&MufredatID=91y6RqM6VOoQAbns8KmHVg%3D%3D&RaporAdi=T4ox+MwXMZRJbJMT%2FVo8f9JdIYSvlJZF1r6lbnFpVzc%3D&Yil=FpI%2FC6IG2pYkC+9kiLEOXA%3D%3D",
    textSha256: "58211bf4808f88ee2c7ddd2b470bc24adb72f82777873b310e8640dad2aba1c8",
    // Combine consecutive weeks covering the same aggregate demand/supply topic.
    topics: [
      "Makro iktisada giriş", "Milli gelir hesabı", "Büyüme, verimlilik, istihdam ve fiyatlar",
      "Toplam harcama ve gelir dengesi", "Kamunun maliye politikası", "Para arzı", "Para talebi",
      "Faiz dengesi ve para politikası", "Toplam arz, talep ve enflasyon",
      "İş gücü piyasası, işsizlik ve enflasyon", "Makro iktisatta yeni yaklaşımlar",
      "Açık ekonomi", "Ödemeler dengesi ve döviz kuru",
    ],
  },
];

function findCourse(subject: string) {
  const key = subject.normalize("NFC").toLocaleLowerCase("tr").replace(/ı/g, "i")
    .trim().replace(/\s+/gu, " ").replace(" üniversitesi ", " ");
  return courses.find(({ school, code }) => key === (school + " " + code).toLocaleLowerCase("tr"));
}

function source({ school, code, url, instructionLanguage }: typeof courses[number], englishTerms = false) {
  return { instructionLanguage, englishTerms, label: school + " Üniversitesi · " + code, url, year: "2026–2027", checked: "30 Aralık 2026" };
}

// A language-only follow-up changes presentation, never the official syllabus.
// Topic edits, other institutions and ambiguous requests still need a general plan.
function languageRequest(message: string, course: typeof courses[number]) {
  const cue = message.normalize("NFC").toLocaleLowerCase("tr").replace(/[.,!?…:;]+/gu," ").trim().replace(/\s+/g," ");
  const parts = /^(?:(ege|ordu) dersim (ingilizce|türkçe) )?(?:sınav )?terim(?:ler)?(?:i(?:ni)?)? (ingilizce|türkçe) (?:ve )?açıklama(?:yı|ları)? türkçe(?: ver| yap| olsun| istiyorum)?$/u.exec(cue);
  if (!parts || (parts[1] && (parts[1] !== course.school.toLocaleLowerCase("tr") ||
      parts[2] !== course.instructionLanguage.toLocaleLowerCase("tr")))) return null;
  return parts[3] === "ingilizce";
}
export function universityIntake(messages: {role: string; content: string}[]) {
  const requests = messages.filter(m => m.role === "user");
  if (!requests.length) return null;
  const subject = /^(.+) dersinin üniversite müfredatındaki konulara çalışmak istiyorum\.$/u.exec(requests[0].content)?.[1];
  const course = subject && findCourse(subject);
  if (!course) return null;
  let englishTerms = false;
  for (const request of requests.slice(1)) {
    const preference = languageRequest(request.content, course);
    if (preference === null) return null;
    englishTerms = preference;
  }
  return {
    title: course.title, examType: course.school + " " + course.code, topics: [...course.topics],
    university: source(course, englishTerms), needDate: true,
    reply: "Ders programından çıkardığım başlıkları kontrol et. Sınavın ne zaman?",
  };
}

// Re-check saved subjects AND labels. Never turn a user-supplied string into a link.
export function matchingProgramme(subject: string | null, topics: string[], preferences?: unknown) {
  const course = subject && findCourse(subject);
  return course && topics.length === course.topics.length && course.topics.every(t => topics.includes(t))
    ? source(course, !!examTermsHint(preferences)) : null;
}
export type ProgrammeSource = ReturnType<typeof source>;
