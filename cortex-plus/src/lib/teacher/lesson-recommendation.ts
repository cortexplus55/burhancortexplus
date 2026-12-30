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

// Belgesiz sohbetin ilk öğrenci isteği. Dil adından öğretmen, okul sınıfından
// dil seviyesi çıkarma. Yalnız mevcut anlatım biçimleri arasında öneri yap.
export function englishOpening(message: unknown, gradeLevel?: string | null): {
  teacher: TeacherCharacterId; reason: string; example: string;
} | null {
  if (typeof message !== "string" || message.length > 400) return null;
  const text = message.normalize("NFKD").toLowerCase().replace(/ı/g, "i")
    .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gu, " ").trim();
  if (!/\bingilizce(?:yi)?\b/u.test(text) ||
      !/\b(?:(?:ogrenmek|calismak|konusmak|pratik yapmak) istiyorum|ogret|calisalim|ogrenelim)\b/u.test(text) ||
      /\b(?:istemiyorum|degil|cevir|ne demek|ne anlama gelir|dedi|diyor)\b/u.test(text)) return null;
  const travel = /\b(?:seyahat\w*|gezi|tatil\w*|havalimani\w*|havaalani\w*)\b/u.test(text);
  const interview = /\b(?:is gorusme\w*|mulakat\w*)\b/u.test(text);
  const slow = /\b(?:adim adim|yavas yavas|sabirla)\b/u.test(text);
  const brief = /\b(?:kisa ve net|kisa anlat|oz anlat|dogrudan anlat)\b/u.test(text);
  if ((travel && interview) || (slow && brief)) return null;
  const beginner = /\b(?:sifirdan|en bastan|baslangic|a1)\b/u.test(text);
  const example = travel ? "Örneği bir yolculukta bilet sorma üzerinden ver."
    : interview ? "Örneği iş görüşmesinde kendini kısaca tanıtma üzerinden ver."
    : "Örneği günlük bir selamlaşma üzerinden ver.";
  if (brief) return { teacher:"aras", reason:"istediğin gibi kısa ve net anlatabilir.", example };
  if (slow || beginner) return { teacher:"bilge", reason:"temelden başlayıp küçük adımlarla anlatabilir.", example };
  if (interview) return { teacher:"aras", reason:"iş görüşmesinden kısa ve net örneklerle anlatabilir.", example };
  if (travel) return { teacher:"duru", reason: parseInt(tutorGrade(gradeLevel) ?? "", 10) <= 8
    ? "yolculuktan basit günlük örneklerle anlatabilir." : "günlük yolculuk diyaloglarıyla anlatabilir.", example };
  return null;
}
