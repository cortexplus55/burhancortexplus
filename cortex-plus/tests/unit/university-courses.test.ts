import { expect, it } from "vitest";
import { curriculumPick } from "@/lib/learning/exam-catalog";
import { matchingProgramme, universityIntake } from "@/lib/curriculum/university-courses";

function pick(subject: string) {
  return [
    { role: "assistant", content: "Sınavında neler var?" },
    { role: "user", content: curriculumPick("universite", subject)!.prompt },
  ];
}

it("K036 · kurumdaki ders kodu programı belirler, yalnız başlıklar ve kaynak aktarılır", () => {
  const ordu = universityIntake(pick("Ordu Üniversitesi İKT2212013202"))!;
  const ege = universityIntake(pick("Ege 1303002512018"))!;
  expect(ordu.topics).toHaveLength(12);
  expect(ege.topics).toHaveLength(13);
  expect(ordu.topics.slice(8,10)).toEqual(["IS eğrisi", "LM eğrisi"]);
  expect(ege.topics).not.toContain("LM eğrisi");
  expect(ege.topics.at(-1)).toBe("Ödemeler dengesi ve döviz kuru");
  expect(ordu.university.url).toMatch(/^https:\/\/oidb\.odu\.edu\.tr\//);
  expect(ege.university.url).toMatch(/^https:\/\/obys\.ege\.edu\.tr\//);
  for (const course of [ordu,ege]) {
    expect(course.university).toMatchObject({ year:"2026–2027", checked:"30 Aralık 2026" });
    expect(course.university).not.toHaveProperty("textSha256");
    expect(matchingProgramme(course.examType, [...course.topics].reverse())).toEqual(course.university);
    expect(matchingProgramme(course.examType, [...course.topics.slice(1), "Başka konu"])).toBeNull();
  }
  expect(matchingProgramme(ege.examType, ordu.topics)).toBeNull();
  ordu.topics.pop();
  expect(universityIntake(pick("ORDU IKT2212013202"))!.topics).toHaveLength(12);
});

it.each(["Makro İktisat", "Ordu 1303002512018", "Ege İKT2212013202", "İKT2212013202", "Ege 13030025120180", "Ege 1303002512018 yaz okulu"])(
  "K036 · belirsiz veya farklı seçimde kuruma mal etmez · %s", subject => {
    expect(universityIntake(pick(subject))).toBeNull();
  },
);

it("K036 · öğrencinin düzenleme mesajı kurs kataloğuyla ezilmez", () => {
  expect(universityIntake([...pick("Ege 1303002512018"), {role:"user", content:"Sadece para arzı"}])).toBeNull();
});
