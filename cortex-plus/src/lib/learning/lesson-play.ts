/**
 * Derste kontrol cevapları istemciye cevaptan önce gitmez.
 * Tam ders deneme yükünde kalır; oynatıcıya sızdırılmış paket gider.
 * Notlandırma sunucuda yapılır.
 */

import { ratioVerdict, type RatioIssue } from "./ratio-reasoning";
import { lessonRequest } from "./turn-intent";
import { explainEvidence, needsClarification, followUp, partialFollowUp, correctionMessage, type AnswerRubric } from "./response-evidence";
import { decimalKey, parseNumberResponse, supportedReason, unitKey } from "./number-response";
import { z } from "zod";
import type { LessonV2, SectionCheck } from "@/lib/learning/teaching-standards";
import { reviewGateQuestion } from "@/lib/learning/lesson-chrome";
import { powerValue } from "@/lib/learning/exponent-key";
import { stripEmphasis } from "@/lib/learning/lesson-board";
import { mcqAnswerMismatch } from "@/lib/learning/answer-consistency";
import type { MaterialLanguage } from "@/lib/learning/teacher-brain";

export type LessonCheckAnswer = {
  /** mcq / trueFalse / findError seçilen şık. */
  pick?: number;
  /** numerical / explain yazılı yanıt. */
  text?: string;
};

export type CheckGradeVariant = "primary" | "retry";

export type PublicSectionCheck = Omit<
  SectionCheck,
  "answerIndex" | "answer" | "expectedPoints" | "acceptedPhrasings" | "optionWhy" | "whyRight" | "whyWrong" | "explanation" | "repairExample"
> & {
  /** Açıklama cevaptan sonra sunucudan gelir; oynatmada yok. */
  explanation?: string;
  /** Hatayı bul: satırlar (hatalı satır kimliği yok). */
  lines?: string[];
};

export type PublicLessonV2 = Omit<LessonV2, "sections" | "findError" | "numericalCheck" | "infoCheck"> & {
  sections: Array<
    Omit<LessonV2["sections"][number], "check"> & {
      check?: PublicSectionCheck;
      /** @deprecated Cevap sızdırır; sealLessonForPlay artık eklemez. Eski paketler için opsiyonel. */
      retryCheck?: PublicSectionCheck;
    }
  >;
  findError?: { prompt: string; options: string[]; faultyText?: string };
  numericalCheck?: { prompt: string };
  infoCheck?: { prompt: string };
  /** Kurucu kalite raporu — yalnız isAdmin yanıtında. */
  qualityReport?: QualityReportEntry[];
};

/** İstemci oynatma şeması: cevap alanları yok; explanation isteğe bağlı. */
export const publicSectionCheckSchema = z.object({
  type: z.enum(["mcq", "trueFalse", "numerical", "explain", "findError"]),
  prompt: z.string().min(8).max(400),
  options: z.array(z.string().min(1).max(200)).min(2).max(6).optional(),
  faultyText: z.string().min(8).max(400).optional(),
  lines: z.array(z.string().min(1).max(200)).min(1).max(8).optional(),
  explanation: z.string().max(600).optional(),
  // Eski istemci / açılış yolu hâlâ dolu cevap taşıyabilir; yoksa sunucu notlar.
  answerIndex: z.number().int().min(0).max(5).optional(),
  answer: z.string().min(1).max(80).optional(),
  expectedPoints: z.array(z.string().min(2).max(200)).min(1).max(4).optional(),
  optionWhy: z.array(z.string().max(400)).max(6).optional(),
  whyRight: z.string().max(300).optional(),
  whyWrong: z.string().max(300).optional(),
  misconception: z.string().max(140).optional(),
  hint: z.string().max(200).optional(),
});

export const publicLessonV2Schema = z.object({
  title: z.string().min(2).max(160),
  overview: z.string().optional(),
  objective: z.string().optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1).max(160),
        lead: z.string().optional(),
        body: z.string().min(1),
        source: z
          .object({ file: z.string(), page: z.number().optional() })
          .optional(),
        check: publicSectionCheckSchema.optional(),
        checkFirst: z.boolean().optional(),
        retryCheck: publicSectionCheckSchema.optional(),
        note: z
          .object({
            title: z.string(),
            body: z.string(),
            tone: z.enum(["warn", "info", "unit", "general", "exam", "remember", "mnemonic"]).optional(),
          })
          .optional(),
        cards: z
          .array(z.object({ title: z.string(), body: z.string() }))
          .optional(),
        diagram: z.unknown().optional(),
        formula: z
          .object({
            title: z.string(),
            expression: z.string(),
            note: z.string().optional(),
          })
          .optional(),
        procedure: z
          .object({
            title: z.string().optional(),
            steps: z.array(z.object({ label: z.string(), detail: z.string() })),
          })
          .optional(),
        table: z
          .object({
            caption: z.string().optional(),
            columns: z.array(z.string()),
            rows: z.array(z.array(z.string())),
          })
          .optional(),
      }),
    )
    .min(1),
  example: z
    .object({
      prompt: z.string(),
      solution: z.string(),
      givens: z.array(z.string()).optional(),
      unknown: z.string().optional(),
      steps: z.array(z.string()).optional(),
      result: z.string().optional(),
    })
    .optional(),
  commonMistake: z.object({ claim: z.string(), correction: z.string() }).optional(),
  summary: z.array(z.string()).optional(),
  nextFocus: z.array(z.string()).optional(),
  findError: z
    .object({
      prompt: z.string(),
      options: z.array(z.string()),
      faultyText: z.string().optional(),
    })
    .optional(),
  numericalCheck: z.object({ prompt: z.string() }).optional(),
  infoCheck: z.object({ prompt: z.string() }).optional(),
  qualityReport: z.array(z.object({ rule: z.string(), excerpt: z.string() })).optional(),
});

export type QualityReportEntry = {
  rule: string;
  excerpt: string;
};

function asCheck(value: unknown): SectionCheck | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as SectionCheck;
  if (typeof row.prompt !== "string" || typeof row.type !== "string") return null;
  return row;
}

/** Kontrolün öğrenciye gidecek yüzü: cevap ve gerekçe yok. */
export function sealSectionCheck(check: SectionCheck): PublicSectionCheck {
  const {
    answerIndex: _a,
    answer: _b,
    expectedPoints: _c,
    optionWhy: _d,
    whyRight: _e,
    whyWrong: _f,
    misconception: _g,
    hint: _h,
    explanation: _i,
    review: _j,
    corrected: _k,
    ...visible
  } = check;
  void _a;
  void _b;
  void _c;
  void _d;
  void _e;
  void _f;
  void _g;
  void _h;
  void _i;
  void _j;
  void _k;

  const sealed: PublicSectionCheck = {
    type: visible.type,
    prompt: visible.prompt,
    ...(visible.options ? { options: visible.options } : {}),
    ...(visible.faultyText && visible.type === "findError"
      ? {
          // Satırlar öğrenciye gösterilir; hangisinin hatalı olduğu yok.
          lines: visible.faultyText
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean),
        }
      : visible.faultyText
        ? { faultyText: visible.faultyText }
        : {}),
  };
  return sealed;
}

/**
 * Tam kontrolden tekrar varyantı. Deterministik (stableShift).
 * grade-check primary yanıtında sealed olarak döner; paket önceden taşımaz.
 */
export function buildLessonRetryCheck(
  check: SectionCheck,
  language: MaterialLanguage = "tr",
  source = "",
): SectionCheck {
  return reviewGateQuestion(check, language, source);
}

/**
 * "Bu derste neler var" listesinde başlığın altındaki tek satır (kıyas ürünündeki
 * gibi). Model `lead` yazdıysa o; yazmadıysa (eski ders) bölümün kısa ilk
 * cümlesi. Uzun cümle kesilmez — satır boş kalır.
 */
export function planLine(section: { lead?: string; body: string }): string {
  const lead = section.lead ? stripEmphasis(section.lead).trim() : "";
  if (lead) return lead;
  const first = stripEmphasis(section.body).trim().match(/^[^\n]*?[.!?](?=\s|$)/)?.[0] ?? "";
  return first.length >= 12 && first.length <= 140 ? first : "";
}

/** Tam ders → oynatma paketi. Cevap ve tekrar varyantı yok (cevap sızdırmaz). */
export function sealLessonForPlay(
  lesson: LessonV2,
  _options: { language?: MaterialLanguage } = {},
): PublicLessonV2 {
  void _options;
  return {
    ...lesson,
    sections: lesson.sections.map((section) => {
      if (!section.check) {
        return { ...section, check: undefined };
      }
      return {
        ...section,
        check: sealSectionCheck(section.check),
      };
    }),
    findError: lesson.findError
      ? {
          prompt: lesson.findError.prompt,
          options: lesson.findError.options,
          faultyText: lesson.findError.faultyText,
        }
      : undefined,
    numericalCheck: lesson.numericalCheck
      ? { prompt: lesson.numericalCheck.prompt }
      : undefined,
    infoCheck: lesson.infoCheck ? { prompt: lesson.infoCheck.prompt } : undefined,
  };
}

/**
 * Notlandırılacak kontrolü seçer. retry → aynı deterministik varyant.
 * Açıklama alanı boşsa birincilden doldurulur (AÇIKLAMA kutusu boş kalmasın).
 */
export function resolveCheckForGrade(
  primary: SectionCheck,
  variant: CheckGradeVariant,
  language: MaterialLanguage = "tr",
  source = "",
): SectionCheck {
  if (variant !== "retry") return primary;
  const retry = buildLessonRetryCheck(primary, language, source);
  // Şık gerekçesi yalnız kendi şıkkının altında (20 Ekim 2026): tekrar yeni şıklar ya da başka sıra taşıyorsa
  // ana sorunun gerekçeleri başka şıkları anlatıyordu. Tekrar kendi dizisini taşır (kaydırılmış, yeniden
  // eşlenmiş) ya da hiç taşımaz; o zaman ekran açıklamaya düşer.
  const count = retry.options?.length ?? 0;
  const aligned = count > 0 && retry.optionWhy?.length === count;
  const sameShape =
    retry.prompt === primary.prompt &&
    count === (primary.options?.length ?? 0) &&
    (retry.options ?? []).every((option, index) => option === primary.options?.[index]);
  // Yazarın tam öğesi yeni şıklarla geldiyse (22 Ekim 2026 inceleme) ana sorunun whyRight / whyWrong / hint /
  // misconception metinleri ona ait değil: ana sorunun olası yanlış şıkkı için yazılmışlardı ve ekran tekrarın
  // kendi açıklaması yerine onları gösteriyordu. Şık kümesi aynıysa (aynı sıra ya da kaydırılmış) aynı olgu:
  // ana sorunun metinleri geçerli kalır.
  const fold = (option: string) => option.trim().toLocaleLowerCase("tr");
  const primarySet = new Set((primary.options ?? []).map(fold));
  const sameOptionSet = count === primarySet.size && (retry.options ?? []).every((option) => primarySet.has(fold(option)));
  const inherit = (own: string | undefined, fallback: string | undefined) => (sameOptionSet ? own?.trim() || fallback : undefined);
  // Tekrarın anahtarı da kendi açıklamasıyla hizalanır (29 Ekim 2026): kayıtlı eski derslerde de.
  return alignedCheck({
    ...retry,
    explanation: retry.explanation?.trim() || primary.explanation,
    optionWhy: aligned ? retry.optionWhy : sameShape ? primary.optionWhy : undefined,
    whyRight: inherit(retry.whyRight, primary.whyRight),
    whyWrong: inherit(retry.whyWrong, primary.whyWrong),
    misconception: inherit(retry.misconception, primary.misconception),
    hint: inherit(retry.hint, primary.hint),
  });
}

/**
 * Anahtarı açıklamasıyla hizalanmış kontrol (29 Ekim 2026, Paket H; ürün sahibinin kararı: "anahtarı açıklama ile
 * birebir hizala"). Yayım öncesi kapı (`settleCheckKeys`) yeni dersleri düzeltir; kayıtlı eski derslerde aynı
 * hizalama notlandırma anında yapılır ki açıklamasının vardığı değeri seçen öğrencisi yanlış
 * sayılmasın. Değer tam olarak bir şıkta ve o şık anahtar değilse `answerIndex` o şıkka alınır; aksi hâlde dokunulmaz.
 */
export function alignedAnswerIndex(check: SectionCheck): number | undefined {
  if (check.type !== "mcq") return check.answerIndex;
  const mismatch = mcqAnswerMismatch(check);
  return mismatch ? mismatch.expectedIndex : check.answerIndex;
}

function alignedCheck<T extends SectionCheck>(check: T): T {
  const index = alignedAnswerIndex(check);
  if (index === undefined || index === check.answerIndex) return check;
  console.info("lesson_grade_key_realigned", {
    prompt: check.prompt.slice(0, 80),
    from: check.options?.[check.answerIndex ?? -1] ?? null,
    to: check.options?.[index] ?? null,
  });
  return { ...check, answerIndex: index };
}

function fold(text: string): string {
  return text.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
}

/** Eksik birim işaretini gradeSectionCheck puansız bir tamamlama isteğine çevirir. */
export function gradeNumericalAnswer(
  given: string,
  expected: string,
): { correct: boolean; half?: boolean; message: string } {
  const want = expected.replace(/−/gu, "-").trim();
  const got = given.replace(/−/gu, "-").trim();
  if (!got) return { correct: false, message: `Doğrusu ${expected}` };

  // Üslü cevap: beklenen "8³" iken değeri hesaplayıp "512" yazan öğrenci
  // yanlış sayılıyordu (29 Eylül, canlı ders). İki taraf da hesaplanabiliyorsa
  // değer karşılaştırılır; ikisi de doğru yazımdır.
  if (/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(`${expected}${given}`)) {
    const numeric = (s: string) => /^[+-]?\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : powerValue(s);
    const wantValue = numeric(want);
    const gotValue = numeric(got);
    if (wantValue != null && gotValue != null) {
      const shown =
        /[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(expected) && Number.isInteger(wantValue) && Math.abs(wantValue) < 1e12
          ? `${expected} = ${wantValue}`
          : expected;
      const ok = Number.isFinite(wantValue) && wantValue === gotValue;
      return { correct: ok, message: ok ? `Doğru — ${shown}` : `Doğrusu ${shown}` };
    }
  }

  const wantNum = want.match(/[+-]?\d+(?:[.,]\d+)?/);
  const gotNum = got.match(/[+-]?\d+(?:[.,]\d+)?/);
  if (!wantNum || !gotNum) {
    return { correct: got === want, message: got === want ? `Doğru — ${expected}` : `Doğrusu ${expected}` };
  }
  const key = decimalKey(wantNum[0]);
  const close = key !== null && key === decimalKey(gotNum[0]);
  if (!close) return { correct: false, message: `Doğrusu ${expected}` };

  const wantUnit = unitKey(want.replace(wantNum[0], ""));
  const gotUnit = unitKey(got.replace(gotNum[0], ""));
  if (wantUnit && !gotUnit) {
    return {
      correct: false,
      half: true,
      message: "Sayı doğru, birimi yazmayı unutma.",
    };
  }
  if (wantUnit !== gotUnit) {
    return { correct: false, message: `Doğrusu ${expected}` };
  }
  return { correct: true, message: `Doğru — ${expected}` };
}

function stemTokens(text: string): string[] {
  return fold(text)
    .split(/[^a-z0-9çğıöşü]+/i)
    .filter((token) => token.length >= 3);
}

function explanationSummary(count: number, total: number): string {
  if (count !== total || !total) return `Açıkladığın noktalar (${count}/${total}).`;
  return total === 1 ? "Ana fikri doğru açıkladın." : `Tüm noktaları açıkladın (${count}/${total}).`;
}

/** Explain: beklenen noktaların kaçının karşılandığı. */
export function gradeExplainAnswer(
  given: string,
  points: string[],
): { matched: boolean[]; score: number; total: number; summary: string } {
  const { matched } = explainEvidence(given, points);
  const score = matched.filter(Boolean).length;
  return {
    matched,
    score,
    total: points.length,
    summary: explanationSummary(score, points.length),
  };
}

export type GradeCheckResult = {
  ratioIssue?: RatioIssue;
  repairExample?: { prompt: string; solution: string };
  /** Ne yanlış ne başarı. Cevabı açıklama, tekrara alma, ilerlemeye yazma. */
  unmeasured?: true;
  clarification?: "partial" | "skip";
  repairPoint?: number;
  correct: boolean;
  half?: boolean;
  message?: string;
  explanation?: string;
  optionWhy?: string[];
  whyRight?: string;
  whyWrong?: string;
  misconception?: string;
  hint?: string;
  /** Doğru/yanlışta yanlış ifadenin doğrusu. */
  corrected?: string;
  answerIndex?: number;
  answer?: string;
  expectedPoints?: string[];
  pointMatches?: boolean[];
  /**
   * Yalnızca variant=primary yanıtında: sızdırılmış tekrar sorusu.
   * Cevap açıldıktan sonra gider; ders paketinde retryCheck yok.
   */
  retryCheck?: PublicSectionCheck;
};

/** Tek kontrolü sunucuda notlar. */
export function gradeSectionCheck(
  stored: SectionCheck,
  answer: LessonCheckAnswer,
  rubric?: AnswerRubric,
): GradeCheckResult {
  // Kayıtlı dersin anahtarı açıklamasıyla çelişiyorsa açıklamanın şıkkı notlanır (ekran aynı indeksi görür).
  const check = alignedCheck(stored);
  const base = {
    explanation: check.explanation,
    optionWhy: check.optionWhy,
    whyRight: check.whyRight,
    whyWrong: check.whyWrong,
    misconception: check.misconception,
    hint: check.hint,
    corrected: check.type === "trueFalse" ? check.corrected : undefined,
    answerIndex: check.answerIndex,
    answer: check.answer,
    expectedPoints: check.expectedPoints,
  };

  const clarify = (message: string): GradeCheckResult => ({ correct: false, unmeasured: true, message });
  const text = typeof answer.text === "string" ? answer.text.trim() : "";
  if (check.type === "numerical" || check.type === "explain") {
    const request = lessonRequest(text);
    if (request === "repeat") return clarify(check.prompt);
    if (request === "pause") return clarify("Düşünebilirsin. Bu adımı puanlamadım.");
    if (request === "listen" || request === "skip") {
      return { ...clarify("Bunu puanlamadım. Hazır olduğunda kaldığın yerden devam edebilirsin."), clarification: "skip" };
    }
  }
  // Açıklamanın belirsizliği, sorunun kendi ölçütleriyle explainEvidence içinde değerlendirilir.
  if (check.type === "numerical" && needsClarification(text)) {
    return clarify("Bunu puanlamadım. " + followUp(check.prompt, check.type));
  }
  if (check.type === "numerical") {
    const expected = check.answer ?? "";
    const ratio = ratioVerdict(check.prompt, expected, text);
    if (ratio) return "unmeasured" in ratio ? ratio : { ...base, ...ratio };
    const parsed = parseNumberResponse(text, expected, check.prompt);
    if (parsed.kind === "clarify") return clarify("Sonucu tek bir değerle, varsa birimiyle yazar mısın?");
    const graded = gradeNumericalAnswer(parsed.value, expected);
    if (graded.half) return { ...clarify("Sayı doğru. Sonuca birimini de ekler misin?"), clarification: "partial" };
    if (graded.correct && parsed.reasoning &&
        !supportedReason(parsed.reasoning, check.prompt, expected, check.explanation)) {
      return clarify("Sonucu buldun. Yöntemi henüz doğrulayamadım. Hangi işlemi yaptığını gösterebilir misin?");
    }
    return { ...base, correct: graded.correct, half: graded.half, message: graded.message };
  }

  if (check.type === "explain") {
    const points = check.expectedPoints?.length ? check.expectedPoints : [check.explanation];
    // Only use alternatives from the stored question. Never trust a copy sent in the answer.
    const alternatives = check.expectedPoints && check.acceptedPhrasings?.length === points.length
      ? check.acceptedPhrasings : undefined;
    const evidence = explainEvidence(text, points, check.prompt, check.explanation, rubric ?? (alternatives ? { alternatives } : undefined));
    const count = evidence.matched.filter(Boolean).length;
    if (evidence.kind === "clarify") {
      if (needsClarification(text)) return clarify("Bunu puanlamadım. " + followUp(check.prompt, "explain"));
      if (count) return { ...clarify(partialFollowUp(check.prompt, text, points.length)), clarification: "partial" };
      return clarify("Henüz puanlamadım. " + followUp(check.prompt, "explain"));
    }
    const correct = evidence.kind === "correct";
    return {
      ...base, correct, expectedPoints: points, pointMatches: evidence.matched,
      message: correct ? explanationSummary(count, points.length) :
        "feedback" in evidence ? evidence.feedback : correctionMessage(check.explanation, check.whyWrong),
      ...(evidence.kind === "incorrect" ? { repairPoint: evidence.point } : {}),
    };
  }

  // Geçersiz veya boş seçimle açıklama ve tekrar sorusu açılmaz.
  const optionCount = check.options?.length ?? (check.type === "trueFalse" ? 2 : 0);
  if (typeof answer.pick === "number" && Number.isInteger(answer.pick) && answer.pick >= 0 && answer.pick < optionCount &&
      typeof check.answerIndex === "number" && Number.isInteger(check.answerIndex) &&
      check.answerIndex >= 0 && check.answerIndex < optionCount) {
    const correct = answer.pick === check.answerIndex;
    return { ...base, correct };
  }

  return clarify("Bir seçeneğe dokunup yeniden dener misin?");
}

/**
 * Çözülen soru 0 (1 Aralık 2026, ürün sahibi): puan ölçülmedi. `total: 0` "soru çözülmedi" demektir, asla %100
 * değildir (`measured-score.ts`). Önceden bu durumda `1/1` (eski istemci yolunda bütün sorular doğru: `N/N`)
 * yazılıyordu: zaman aşımına düşüp "Okuduklarımla bitir" diyen öğrenci sonuçta "%100" görüyordu.
 */
// Only a server-rebuilt map may accompany completed answers. A retry never changes first-pass evidence.
export function recordedGrade(check: SectionCheck, entry: LessonCheckAnswer, answers: Record<string, unknown>, index: number): GradeCheckResult {
  const grade = gradeSectionCheck(check, entry);
  if (!grade.unmeasured || grade.clarification || check.type !== "explain" || typeof entry.text !== "string" || !entry.text.trim()) return grade;
  const verified = (answers.__lessonMeaningV1 as Record<string, unknown> | undefined)?.[index];
  return typeof verified === "boolean" ? { correct: verified } : grade;
}

const UNMEASURED_LESSON = { score: 0, total: 0, retried: 0 } as const;

/**
 * Tam dersten skor. `lessonAnswers` tercih edilir; eski `lessonMisses` yedeği yalnız istemci listeyi gerçekten
 * gönderdiyse okunur. Hiç soru cevaplanmadıysa (ya da derste soru yoksa) ölçüm yok: `total: 0`.
 */
export function scoreLessonFromAnswers(
  lesson: { sections?: { check?: unknown }[] } | null | undefined,
  answers: Record<string, unknown>,
): { score: number; total: number; retried: number } {
  const sections = lesson?.sections ?? [];
  const checked = sections
    .map((section, index) => (section.check ? index : -1))
    .filter((index) => index >= 0);
  if (!checked.length) return { ...UNMEASURED_LESSON };

  const rawAnswers = answers.lessonAnswers;
  if (rawAnswers && typeof rawAnswers === "object" && !Array.isArray(rawAnswers)) {
    // Yalnız cevaplanan sorular sayılır (29 Kasım 2026, P0). Öğrenci gördüğü her soruyu cevaplamadan ilerleyemez;
    // cevapsız soru hiç gösterilmemiştir ("Okuduklarımla bitir", ya da yazım uzayınca istemcide kesilen dersin
    // sonradan kayda eklenen ekranları). Önce paydaya ve "ilk denemede yanlış"a giriyordu: 3/3 doğru cevaplanan
    // derste "DOĞRU CEVAPLAR 3/6 · %50 · 3 soru ilk denemede yanlıştı" yazıyordu.
    let score = 0;
    let answered = 0;
    for (const index of checked) {
      const check = asCheck(sections[index]?.check);
      if (!check) continue;
      const entry = (rawAnswers as Record<string, LessonCheckAnswer>)[String(index)] ??
        (rawAnswers as Record<string, LessonCheckAnswer>)[index as unknown as string];
      if (!entry) continue;
      const graded = recordedGrade(check, entry, answers, index);
      if (graded.unmeasured) continue;
      answered += 1;
      if (graded.correct || graded.half) score += graded.half ? 0.5 : 1;
    }
    // Hiç soru gösterilmeden biten ders: ölçüm yok (`total: 0`), sahte %100 yok.
    if (!answered) return { ...UNMEASURED_LESSON };
    return {
      score: Math.round(score),
      total: answered,
      retried: Math.max(0, answered - Math.floor(score)),
    };
  }

  // Eski istemci: lessonMisses listesine güvenir (geriye dönük). Liste hiç yoksa cevap da yoktur: eskiden bu dal
  // bütün soruları doğru sayıyordu (cevapsız bitiş "N/N · %100").
  const raw = answers.lessonMisses;
  if (!Array.isArray(raw)) return { ...UNMEASURED_LESSON };
  const missed = new Set<number>();
  for (const value of raw) {
    if (typeof value === "number" && Number.isInteger(value) && checked.includes(value)) {
      missed.add(value);
    }
  }
  return {
    score: checked.length - missed.size,
    total: checked.length,
    retried: missed.size,
  };
}

/**
 * Faz 4 (19 Kasım 2026): ders içi kontrollerin tek tek sonucu — kavrama kanıtı (`lesson_check`). Yalnız ilk cevap
 * (`lessonAnswers`); tekrar sorusu (`retryAnswers`) kanıt yazmaz. Yarım puan doğru sayılmaz. Cevaplanmamış kontrol
 * atlanır.
 */
export function lessonCheckResults(
  lesson: { sections?: { check?: unknown }[] } | null | undefined,
  answers: Record<string, unknown>,
): { index: number; correct: boolean; prompt: string }[] {
  const sections = lesson?.sections ?? [];
  const rawAnswers = answers.lessonAnswers;
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) return [];
  const out: { index: number; correct: boolean; prompt: string }[] = [];
  sections.forEach((section, index) => {
    const check = asCheck(section?.check);
    if (!check) return;
    const entry = (rawAnswers as Record<string, LessonCheckAnswer>)[String(index)];
    if (!entry) return;
    const graded = recordedGrade(check, entry, answers, index);
    if (graded.unmeasured) return;
    out.push({ index, correct: graded.correct === true && !graded.half, prompt: check.prompt });
  });
  return out;
}

/** optionWhy satırları birbirinden yeterince farklı mı? */
export function optionWhyUniqueIssues(check: SectionCheck): string[] {
  if (!check.optionWhy?.length || check.optionWhy.length < 2) return [];
  const issues: string[] = [];
  const folded = check.optionWhy.map((line) => fold(line));
  for (let i = 0; i < folded.length; i += 1) {
    for (let j = i + 1; j < folded.length; j += 1) {
      const a = new Set(stemTokens(folded[i]));
      const b = new Set(stemTokens(folded[j]));
      if (!a.size || !b.size) continue;
      let shared = 0;
      for (const token of a) if (b.has(token)) shared += 1;
      const union = a.size + b.size - shared;
      const jaccard = union ? shared / union : 0;
      if (jaccard >= 0.8 || folded[i] === folded[j]) {
        issues.push("optionWhy satırları birbirinin tekrarı.");
        return issues;
      }
    }
  }
  return issues;
}

/**
 * Kayıtlı dersin bir ekran sorusunu notlar; ilk cevapta mühürlü tekrar sorusunu da ekler (11 Kasım 2026).
 * Sunucu eylemi (`grade-check`) ve ana sayfada tarayıcıda çalışan tanıtım turu aynı kodu kullanır: turda görülen
 * geri bildirim, üründe görülenle aynı işlevden çıkar. Ekranın sorusu yoksa `null`.
 */
export function gradeLessonSectionCheck(
  lesson: Pick<LessonV2, "sections"> | null | undefined,
  sectionIndex: number,
  answer: LessonCheckAnswer,
  variant: CheckGradeVariant,
  language: MaterialLanguage,
): GradeCheckResult | null {
  const section = lesson?.sections?.[sectionIndex];
  const primary = section?.check;
  if (!primary) return null;
  const body = section?.body ?? "";
  const result = gradeSectionCheck(resolveCheckForGrade(primary, variant, language, body), answer);
  if (variant !== "primary" || result.unmeasured) return result;
  return { ...result, retryCheck: sealSectionCheck(buildLessonRetryCheck(primary, language, body)) };
}
