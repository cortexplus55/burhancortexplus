import { z } from "zod";
import { getCreditState, getInsufficientState, subscribeCredits, subscribeInsufficient } from "@/lib/credits/wallet-store";

// Yalnız sunucunun bu öğrenciye yeniden açtığı deneme ve ders sürümü için tek yer imi.
// Tam yanıtlar, soru, kaynak ve açıklama sekmede kalır. Şema bunları diske yazmadan ayıklar.
const KEY = "cp:lesson:interrupted:v1";
const DAY = 86_400_000;
const pick = z.number().int().min(0).max(31);
const answers = z.record(z.string().regex(/^\d{1,4}$/), z.object({ pick }));
const bookmark = z.object({
  key: z.string().regex(/^cp:lesson:v1:[\w-]{1,100}:[\w-]{1,100}$/),
  savedAt: z.number().int(),
  position: z.object({
    index: z.number().int().min(0).max(9999),
    preface: z.boolean(), readingOpener: z.boolean(), picked: pick.nullable(),
    lessonAnswers: answers, retryAnswers: answers,
    missed: z.array(z.number().int().min(0).max(9999)).max(500),
    gradeResult: z.object({ correct: z.boolean(), half: z.boolean().optional() }).nullable(),
  }),
});

function saved() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const result = bookmark.safeParse(JSON.parse(raw));
    if (result.success) {
      const age = Date.now() - result.data.savedAt;
      if (age >= 0 && age < DAY) return result.data;
    }
    localStorage.removeItem(KEY);
  } catch { /* Depolama kapalı veya okunamıyor. */ }
  return null;
}

export function interruptedLesson(key: string) {
  const item = saved();
  if (item?.key !== key) return null;
  const { picked, gradeResult } = item.position;
  // Doğru yanıtın işaretini öğrencinin kendi seçiminden kur. Cevap anahtarını saklama.
  return {
    ...item.position, written: "", solutionShown: false, serverRetries: {},
    gradeResult: gradeResult?.correct && picked !== null ? { ...gradeResult, answerIndex: picked } : gradeResult,
  };
}

export function forgetInterruptedLesson(key: string) {
  try {
    if (saved()?.key === key) localStorage.removeItem(KEY);
  } catch { /* Depolama kapalı. */ }
}

export function watchLessonCredits(key: string, position: unknown) {
  const save = () => {
    const wallet = getCreditState().summary;
    if (!getInsufficientState().open && (wallet?.totalCredits !== 0 || wallet.unlimited)) return;
    const result = bookmark.safeParse({ key, savedAt: Date.now(), position });
    // Önceki soruların yazılı cevapları diske kaydedilmez. Eksik kayıtla ders bitirtme.
    if (!result.success) return forgetInterruptedLesson(key);
    try { localStorage.setItem(KEY, JSON.stringify(result.data)); }
    catch { /* Sekmedeki tam taslak çalışmaya devam eder. */ }
  };
  save();
  const stopWallet = subscribeCredits(save);
  const stopGate = subscribeInsufficient(save);
  return () => { stopWallet(); stopGate(); };
}
