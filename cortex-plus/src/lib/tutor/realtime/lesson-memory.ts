export const MEMORY_FIELD = "voice_lesson_preference_v1";
export const MEMORY_ENDPOINT = "/api/teacher/lesson-memory";
export const STYLES = ["auto", "visual", "short", "steps", "example"] as const;
export type LessonStyle = typeof STYLES[number];
export type LessonMemory = { style: LessonStyle; resume: boolean };

export const STYLE_NAMES: Record<LessonStyle, string> = {
  auto: "Son derse göre", visual: "Çizerek anlat", short: "Kısa cevaplar", steps: "Adım adım", example: "Örnekle başla",
};

const preferences: Record<LessonStyle, string> = {
  auto: "",
  visual: "Öğrenci şekillere öncelik veriyor. Uygunsa çizime elverişli bir tahta kartı kullan.",
  short: "Öğrenci önce kısa bir cevap istiyor. Derinleşmek isterse örnek ekle.",
  steps: "Öğrenci işlemlerin nedenini adım adım takip etmek istiyor.",
  example: "Öğrenci önce somut bir örnek, sonra kuralı görmeyi tercih ediyor.",
};

export function readLessonMemory(metadata?: Record<string, unknown>): LessonMemory | null {
  const item = metadata?.[MEMORY_FIELD] as Partial<LessonMemory> | null;
  if (!item?.style || !STYLES.includes(item.style) || typeof item.resume !== "boolean") return null;
  return { style: item.style, resume: item.resume };
}

// undefined: bu turda biçim belirtilmedi. "auto": öğrenci bir biçimi
// reddetti. Bu durumda eski bir isteği veya kayıtlı notu geri getirmeyiz.
const styleRequests: [LessonStyle, RegExp][] = [
  ["visual", /\b(?:(?:cizerek|sekille|gorselle|resimle) (?:anlat|goster)|seklini ciz)(?:ir|er|ar|[ae]bilir)?\b/gu],
  ["short", /\b(?:kisa(?:ca)? (?:anlat|acikla|tut|cevap|ozetle)|uzatma|ozet gec|ozetle)(?:r|ir|er|ar|y?[ae]bilir)?\b/gu],
  ["steps", /\b(?:adim adim|anlamadim|daha basit)\b/gu],
  ["example", /\bornek(?:le anlat| ver| goster)(?:ir|er|ar|[ae]bilir)?\b/gu],
  ["auto", /\b(?:ornek(?:le)?|kisa(?:ca)?(?: cevap)?|adim adim|daha basit|cizerek|sekille|gorselle|resimle|seklini|ozet)(?: (?:anlat|goster|ver|ciz|tut|acikla|gec)(?:mam?|men[ie]?|mani|me)?| olmadan)? (?:degil|istemiyorum|istemedim|olmasin)\b/gu],
  ["auto", /\b(?:(?:ornek(?:le)?|kisa(?:ca)?(?: cevap)?|adim adim|daha basit|cizerek|sekille|gorselle|resimle|seklini|ozet) (?:anlat|goster|ver|ciz|tut|acikla|gec)|ozetle)(?:me|ma)(?:dan|den|yin|yiniz)?\b/gu],
];

export function requestedLessonStyle(request: string): LessonStyle | undefined {
  const text = request.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/ı/g, "i").replace(/[^a-z0-9]+/gu, " ");
  let style: LessonStyle | undefined;
  let last = -1;
  for (const [candidate, pattern] of styleRequests) {
    for (const match of text.matchAll(pattern)) {
      // “Adım adım değil, örnek ver” için en son istek geçerli.
      // Aynı başlangıçta olumsuz kalıp daha uzun ve öncelikli.
      if (match.index >= last) {
        last = match.index;
        style = candidate;
      }
    }
  }
  return style;
}

export function styleHint(memory: LessonMemory | null | undefined, requests: string[]) {
  if (!memory) return "";
  if (memory.style !== "auto") return preferences[memory.style];
  for (const request of requests.slice().reverse()) {
    const style = requestedLessonStyle(request);
    if (style !== undefined) return preferences[style];
  }
  return "";
}
