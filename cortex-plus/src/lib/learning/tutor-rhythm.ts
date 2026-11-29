import { isPromptEcho } from "@/lib/learning/oral-review";
import type { LessonV3 } from "@/lib/learning/lesson-v3";

/**
 * Özel ders ritmi ölçüsü (29 Kasım 2026, Özel Ders Hocası Yükseltmesi). Yazar dersin içine dört vuruşu yerleştirir
 * (`TUTOR_RHYTHM_RULE`, `WRONG_OPTION_COACHING_RULE`): sezgisel çapa, tahtada çözümlü örnek (her adımda "neden"),
 * hocanın fısıldadığı sınav tuzağı, yanlış şıkta koçluk. Bu modül model çağırmaz ve metne dokunmaz: yalnız ölçer
 * (`teacher_lesson_teaching_flags` günlüğü, bekçi testler). Ders adı, konu terimi ya da sayı yok.
 */

/**
 * Ders kitabı / rapor kalıbı: "-mektedir / -maktadır" ekleri ve soğuk edilgen yüklemler ("gözlenir",
 * "değerlendirilir", "belirtilir", "ifade edilir", "söz konusudur", "dikkat edilmelidir"). Tanım kalıbı ("X'e Y
 * denir") bilerek sayılmaz.
 */
const COLD_REGISTER =
  /\p{L}+(?:mekte|makta)d[ıi]r(?:lar|ler)?\b|\b(?:gözlen(?:ir|mektedir)|değerlendiril(?:ir|mektedir)|belirtil(?:ir|mektedir)|ifade\s+edil(?:ir|mektedir)|söz\s+konusudur|dikkat\s+edilmelidir)\b/iu;

/** Yapmacık genç dili ve kalıp övgü: hoca sesinde yeri yok. */
const FORCED_SLANG = /\b(?:kanka|kankam|abicim|şampiyon(?:um)?|hadi\s+bakalım|efsane(?:sin)?|harika\s+bir\s+soru)\b/iu;

function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/** Metnin soğuk kalıplı cümleleri (ders kitabı dili). */
export function coldRegisterSentences(text: string): string[] {
  return sentences(text).filter((sentence) => COLD_REGISTER.test(sentence));
}

/** Metnin yapmacık argo ya da kalıp övgü taşıyan cümleleri. */
export function forcedSlangSentences(text: string): string[] {
  return sentences(text).filter((sentence) => FORCED_SLANG.test(sentence));
}

/** "Şöyle düşün:" ile açılan sezgisel çapa (Türkçe büyük/küçük harf duyarsız). */
export function opensWithAnchor(text: string): boolean {
  return /^\s*şöyle\s+düşün\b/iu.test(text.toLocaleLowerCase("tr"));
}

type ExampleLike = { prompt: string; steps?: readonly string[]; reasons?: readonly string[] };

/**
 * Çözümlü örneğin satırları: adım ve aynı sıradaki gerekçesi. Soruyu yineleyen adım düşer; gerekçe süzmeden önce
 * eşlenir (sıra kaymaz). Gerekçe dizisi kısa ya da yoksa satır gerekçesiz kalır.
 */
export function exampleStepRows(example: ExampleLike): { text: string; reason: string | null }[] {
  const steps = example.steps ?? [];
  const reasons = example.reasons ?? [];
  return steps
    .map((text, index) => ({ text, reason: reasons[index]?.trim() || null }))
    .filter((row) => !isPromptEcho(row.text, example.prompt));
}

export type LessonRhythm = {
  /** En az bir anlatım metni "Şöyle düşün:" ile açılıyor ya da bir benzetme çivisi var. */
  anchor: boolean;
  /** En az bir çözümlü örnekte iki ya da daha çok adım var. */
  boardExample: boolean;
  /** Adımlı her çözümlü örneğin her adımının gerekçesi var. */
  reasonedSteps: boolean;
  /** En az bir sınav tuzağı kartı. */
  trap: boolean;
  /** Çoktan seçmeli her ders içi sorunun bütün şıklarının gerekçesi var (yanlış şıkta koçluk gösterilebilir). */
  coaching: boolean;
  /** Soğuk kalıplı cümle sayısı (metin blokları). */
  cold: number;
  /** Yapmacık argo ya da kalıp övgü taşıyan cümle sayısı. */
  slang: number;
};

/** Dersin özel ders ritmi: hangi vuruşlar var, kaç cümle soğuk. */
export function lessonRhythm(lesson: Pick<LessonV3, "screens">): LessonRhythm {
  let anchor = false;
  let boardExample = false;
  let reasonedSteps = true;
  let trap = false;
  let coaching = true;
  let cold = 0;
  let slang = 0;
  for (const screen of lesson.screens) {
    for (const block of screen.blocks) {
      if (block.type === "text") {
        if (opensWithAnchor(block.text)) anchor = true;
        cold += coldRegisterSentences(block.text).length;
        slang += forcedSlangSentences(block.text).length;
      } else if (block.type === "memory_hook_card" && block.hook.kind === "analogy") {
        anchor = true;
      } else if (block.type === "example") {
        const steps = block.example.steps ?? [];
        if (steps.length >= 2) {
          boardExample = true;
          const reasons = block.example.reasons ?? [];
          if (steps.some((_, index) => !reasons[index]?.trim())) reasonedSteps = false;
        }
      } else if (block.type === "exam_trap_card") {
        trap = true;
      } else if (block.type === "check" && block.check.type === "mcq") {
        const why = block.check.optionWhy ?? [];
        if (why.length !== (block.check.options?.length ?? 0) || why.some((line) => !line?.trim())) coaching = false;
      }
    }
  }
  return { anchor, boardExample, reasonedSteps: boardExample && reasonedSteps, trap, coaching, cold, slang };
}

export type WrongPickCoaching = { letter: string; option: string; why: string };

/**
 * Yanlış seçilen şıkların koçluk satırları (sorudaki sırayla): ekran bunları açıklamanın en başında, "Senin seçimin"
 * diye gösterir. Doğru seçilen şık, gerekçesi olmayan şık ve gerekçe dizisi şıklarla hizalı değilse hiçbir şey dönmez
 * (yanlış şıkka yanlış gerekçe göstermektense göstermemek).
 */
export function wrongPickCoaching(
  options: readonly string[],
  optionWhy: readonly string[] | undefined,
  selected: readonly string[],
  correct: readonly string[],
): WrongPickCoaching[] {
  if (!optionWhy || optionWhy.length !== options.length) return [];
  const out: WrongPickCoaching[] = [];
  options.forEach((option, index) => {
    if (!selected.includes(option) || correct.includes(option)) return;
    const why = optionWhy[index]?.trim();
    if (why) out.push({ letter: String.fromCharCode(65 + index), option, why });
  });
  return out;
}
