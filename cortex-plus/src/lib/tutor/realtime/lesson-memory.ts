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

export function styleHint(memory: LessonMemory | null | undefined, requests: string[]) {
  if (!memory) return "";
  let style = memory.style;
  if (style === "auto") {
    for (const request of requests.slice().reverse()) {
      const text = request.toLocaleLowerCase("tr");
      if (/(?:çizerek|şekille|görselle|resimle) (?:anlat|göster)|şeklini çiz/u.test(text)) style = "visual";
      else if (/kısa (?:anlat|tut|cevap)|uzatma|özet geç/u.test(text)) style = "short";
      else if (/adım adım|anlamadım|daha basit/u.test(text)) style = "steps";
      else if (/örnek(?:le anlat| ver| göster)/u.test(text)) style = "example";
      if (style !== "auto") break;
    }
  }
  return preferences[style];
}
