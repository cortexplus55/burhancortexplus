/*
  Sohbetle kurulumda sınav türü (30 Kasım 2026, canlı doğrulama). "8. Sınıf Fen DNA ve Genetik Kod ders yolu oluştur"
  isteğiyle kurulan hazırlık "OKUL" etiketiyle kuruldu: sınav türünü kurulum sohbetindeki model seçiyor ve sınıfı
  söyleyen öğrenciye "Okul" dedi. 8. sınıf öğrencisinin sınavı LGS'dir: öğrenci "8. sınıf" (ya da "8.sınıf", "8 sınıf",
  "sekizinci sınıf") yazdıysa ve modelin seçimi genel ("Okul" ya da "Serbest") kaldıysa tür LGS olur. Öbür sınıflar ve
  modelin açık seçimi (TYT, AYT …) değişmez; öğrenci açıkça okul yazılısı dediyse ("yazılı") Okul kalır. Saf, modelsiz.
*/

const GENERIC_TYPES = new Set(["okul", "serbest"]);
const EIGHTH_GRADE = /(?:^|[^\d])8\s*\.?\s*sınıf|sekizinci\s+sınıf/u;
const SCHOOL_WRITTEN = /yazılı/u;

export function examTypeForGrade(examType: string, studentText: string): string {
  if (!GENERIC_TYPES.has(examType.trim().toLocaleLowerCase("tr"))) return examType;
  const text = studentText.toLocaleLowerCase("tr");
  if (!EIGHTH_GRADE.test(text) || SCHOOL_WRITTEN.test(text)) return examType;
  return "LGS";
}
