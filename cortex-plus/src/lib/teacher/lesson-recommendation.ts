import type { TeacherCharacterId } from "./characters";

// Serbest profil metnini yönergeye taşımadan yalnız tanınan sınıfı kullan.
export function tutorGrade(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLocaleLowerCase("tr-TR");
  const year = /^([1-9]|1[0-2])(?:[.]?\s*sınıf)?$/u.exec(text)?.[1];
  return year ? year + ". sınıf" : text === "üniversite" ? "üniversite" : null;
}

export function tutorGradeLine(grade: string | null) {
  return grade ? "Kayıtlı düzey " + grade + ". Düzeyi tekrar sorma. Öğrenci farklı düzey isterse anlatımını ona uyarla." : "";
}

// Yalnız seçili kaynak başlığı. Kalıcı seçim ve açık görüşme değişmez.
export function lessonRecommendation(title?: string | null, gradeLevel?: string | null): { teacher: TeacherCharacterId; reason: string } | null {
  if (!title) return null;
  const words = new Set(title.slice(0, 180).normalize("NFC").toLocaleLowerCase("tr-TR").split(/[^\p{L}]+/u));
  const has = (...terms: string[]) => terms.some(term => words.has(term));
  const calculation = has("matematik", "geometri", "denklem", "denklemler", "oran", "orantı", "türev", "integral", "kesirler", "cebir");
  const comparison = has("tarih", "coğrafya", "edebiyat", "karşılaştırma", "benzetme");
  const biology = has("biyoloji", "fotosentez", "mitoz", "mayoz");
  const grade = tutorGrade(gradeLevel);
  const basic = grade && parseInt(grade, 10) <= 8;
  const foundations = has("başlangıç", "temeller", "temelleri", "giriş");
  if ([biology, calculation, comparison].filter(Boolean).length > 1) return null;
  if (biology) return { teacher:"bilge", reason: basic ? "günlük gözlemlerle açıklayabilir." : "süreci nedenleriyle adım adım açıklayabilir." };
  if (foundations) return { teacher:"bilge", reason:"temelden başlayıp her adımı ayrı ayrı açıklayabilir." };
  if (calculation === comparison) return null;
  return calculation
    ? { teacher:"aras", reason: basic ? "kısa adımlarla ve somut nesnelerle açıklayabilir." : "kısa adımlarla açıklayabilir." }
    : { teacher:"duru", reason: grade && !basic ? "benzetmelerle ve kaynakları karşılaştırarak anlatabilir." : "benzetmelerle anlatabilir." };
}
