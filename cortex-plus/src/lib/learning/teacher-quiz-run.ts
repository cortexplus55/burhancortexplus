import "server-only";
import { logTopic } from "@/lib/curriculum/topic-map";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openaiClient } from "@/lib/ai/openai-client";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { env, type ActionCode } from "@/lib/env";
import { contentModel } from "@/lib/ai/model-router";
import { withGenerationSlot } from "@/lib/ai/generation-slots";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import {
  DEFAULT_OPTION_COUNT,
  studentOptionCount,
  studentPedagogyBlock,
  withStudentProfile,
} from "@/lib/learning/student-pedagogy";
import { commitCredits, creditShortfallExtras, recordUsage, refundCredits, refusalCode, reserveCredits, type CreditShortfall } from "@/lib/credits/service";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { billedModel, fastTier } from "@/lib/learning/teacher-tier";
import { dropNearDuplicates } from "@/lib/learning/item-dedup";
import { dropTemplateClones } from "@/lib/learning/anti-clone";
import { runTopicTestShards } from "@/lib/learning/quiz-shards";
import { alignToPublished, playableQuestions, type QuizStageMs } from "@/lib/learning/quiz-delivery";
import { examReviewDigest, reviewExamChoices } from "@/lib/learning/mock-exam/independent-review";
import { polishMockCopy } from "@/lib/learning/mock-exam/labels";
import { QUIZ_SANITY_TIMEOUT_MS, runQuizSanity } from "@/lib/learning/quiz-sanity";
import {
  QUIZ_OPTION_CHECK_FLAG,
  QUIZ_OPTION_ENFORCE_FLAG,
  separabilityKinds,
} from "@/lib/learning/option-separability";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { balanceQuizQuestions } from "@/lib/learning/option-balance";
import { repairBudget } from "@/lib/learning/repair-budget";
import {
  appendWithoutConflicts,
  FORCE_FIX_CODES,
  parseTeacherQuiz,
  quizSetIssues,
  salvageRejected,
  quizStructureIssues,
  quizSystem,
  quizUserPrompt,
  shuffleOptions,
  SOFT_CODES,
  tableLookupLike,
  topicTestCore,
  topicTestPoints,
  topicTestSubheadings,
  type QuizIssue,
  type TeacherQuizInput,
} from "@/lib/learning/teacher-quiz";
import { capSameTable, coreFirst, questionTableOf } from "@/lib/learning/topic-test-shape";
import { enforceSingleChoice, repairSingleChoice } from "@/lib/learning/single-choice-guard";
import { quizKeyRepeatsSourceError, sourceCorrectionPromptBlock } from "@/lib/learning/source-correction";

/** `role`: taslak ve düzeltme düşük düşünmeyle, denetim varsayılanla (19 Ekim 2026). */
export type AskJson = (system: string, user: string, role?: "draft" | "verify" | "fix") => Promise<unknown | null>;

/** Taslakta öğrenciye gidecek sayının üstüne yedek soru: elenen yerine geçer. */
const SPARE = 2;
/** Konu testinde pedagojik kurallar da eler (20 Ekim 2026): bir yedek fazla, düzeltme turu daha seyrek. */
const SPARE_TOPIC_TEST = 3;

/**
 * Yedek sayısı istenen sayıyla orantılı (24 Ekim 2026 lansman testi): Araçlar'da belgeden 10 soru istendi,
 * 11 taslaktan 2'si elendi, öğrenciye 9 soru gitti (en az sayı 8 olduğu için ikinci geçiş açılmadı). Elenme payı
 * ~%20; dörtte bir yedekle istenen sayı çoğu zaman ilk geçişte dolar.
 */
export function quizSpareCount(count: number, topicTest: boolean): number {
  const proportional = Math.ceil(count / 4);
  return topicTest ? Math.max(SPARE_TOPIC_TEST, proportional + 1) : Math.max(SPARE, proportional);
}
/** Dinleme kontrolü saatini buna göre kurar. Soru düzeltme turu yok. */
export const QUIZ_FIX_DEADLINE_MS = 200_000;

export function minimumQuestions(count: number): number {
  return Math.max(3, count - 2);
}

/** İkinci taslak ancak bu süreden önce başlar (rota tavanı 300 sn). */
const SECOND_PASS_DEADLINE_MS = 150_000;
/** Eski kısa yayın eşiği. Yayımlama bunu kullanmaz; söz verilen sayı tutulur. */
export const MIN_DELIVERABLE_QUESTIONS = 2;

type Reviewed = { question: QuizQuestion; problems: string[] };

/** soft: pedagojik (konu testinde H-K ve kodun kapsam denetimi); forceFix: kapsam eksiği, düzeltme turu açar. */
type Problem = { text: string; soft: boolean; forceFix: boolean };
/** index: taslaktaki yeri. Düzeltilen soru aynı yere döner (20 Ekim 2026'ya kadar sona ekleniyordu, kesilebiliyordu). */
type Slot = { index: number; question: QuizQuestion };
type Pending = Slot & { problems: Problem[] };

export type TeacherQuizLoopResult = {
  questions: QuizQuestion[];
  rejected: Reviewed[];
  rounds: number;
  /** Konu testi: düzelmeyen ama yalnız pedagojik sorunu olan, sayıyı tamamlamak için geri konan soru. */
  softKept: number;
  /** Bu soruların ilk sorunu (yönetim "Ders hataları"). */
  salvaged: string[];
  /** Kapsam eksiği (J) yüzünden düzeltme turu açıldı mı. */
  forced: boolean;
  /** Denetçi ve kod sorunlarının harf sayımı (yalnız konu testi). */
  codes: Record<string, number>;
  /** Taslak, ilk denetim ve onarım süreleri. Yönetim günlüğüne yazılır. */
  stages: QuizStageMs;
  /** H2: şık ayrılabilirliğine takılan aday soru sayısı (gölge modda elenmez, yalnız sayılır). */
  optionFlagged?: number;
  /** H2 gölge sayımı: denetlenen aday ve kurala göre takılan. */
  optionChecked?: number;
  optionKinds?: { reordered: number; neitherNor: number };
};

export type TeacherQuizLoopHooks = {
  /** Denetimden geçmiş sorular. Çağıran pencereyi keser; turlar sürer. */
  onPlayable?: (questions: QuizQuestion[]) => void;
};

const byIndex = (left: Slot, right: Slot) => left.index - right.index;
const allSoft = (row: Pending) => row.problems.every((problem) => problem.soft);

// Yerel üretim döngüsünde işlem kodu bulunmayabilir. Gerçek denemede kaynak
// serbestliği ayarı değişse de bağımsız denetim ve kurtarma yasağı korunur.
const requiresExamReview = (input: TeacherQuizInput & { actionCode?: ActionCode }) =>
  input.actionCode === "PRACTICE_EXAM_GENERATE" || input.rephrase === true;

/**
 * Taslak → yapı + bağımsız çözüm denetimi → sorunlu sorular modelin
 * düzeltmesine. Krediye dokunmaz; `runTeacherQuiz` krediyi sarar, yerel
 * ölçüm betiği doğrudan çağırır.
 *
 * Konu testinde (`scope: "topic_test"`, 20 Ekim 2026) denetim bütün teste de bakar: kök kalıbı,
 * madde kapsamı, dersle tekrar (kod + denetçinin H-K'si). Bu sorunlar yumuşak: soru düzeltilir ya
 * da yedekle değişir; pedagojik sorun için en çok bir tur; düzelmeyen soru sayıyı tamamlamak için geri
 * konur ("İçerik üretilemedi demez": öğrenciye giden soru sayısı bugünkünden düşmez). Doğruluk ve
 * yapı sorunu olan soru hiçbir zaman geri konmaz.
 */
export async function teacherQuizLoop(
  ask: AskJson,
  input: TeacherQuizInput & { actionCode?: ActionCode },
  started = Date.now(),
  hooks?: TeacherQuizLoopHooks,
): Promise<TeacherQuizLoopResult> {
  const mode = input.mode ?? "document";
  const exam = requiresExamReview(input);
  const scope = input.scope;
  const scoped = scope === "topic_test";
  const count = input.count;
  const multi = Boolean(input.multi);
  const optionCount = input.optionCount ?? DEFAULT_OPTION_COUNT;
  // İkinci geçişte birinci geçişin soruları testin başı sayılır.
  const prior = scoped ? (input.avoid ?? []) : [];
  const pointsAvailable = scoped ? topicTestPoints(input).length : 0;
  const subheadings = scoped ? topicTestSubheadings(input) : [];
  const codes: Record<string, number> = {};
  /** H2 sayacı: şık ayrılabilirliğinden elenen aday soru (bayrak açıkken). */
  let optionFlagged = 0;
  let optionChecked = 0;
  const optionKinds = { reordered: 0, neitherNor: 0 };
  const slots: (QuizQuestion | null)[] = [];
  const accepted = (): Slot[] => slots.flatMap((question, index) => (question ? [{ index, question }] : []));

  const fromIssue = (issue: QuizIssue): Problem => {
    const soft = scoped && Boolean(issue.code && SOFT_CODES.has(issue.code));
    if (scoped && issue.code) codes[issue.code] = (codes[issue.code] ?? 0) + 1;
    return {
      text: `${scoped && issue.code ? `[${issue.code}] ` : ""}${issue.problem}${issue.fix ? ` → ${issue.fix}` : ""}`,
      soft,
      forceFix: soft && FORCE_FIX_CODES.has(issue.code!),
    };
  };

  // Çeldirici türü kaynağın tanım cümlesinden okunur (30 Ekim 2026); belgesiz testte kaynak yok.
  const context = mode === "topic" ? "" : input.sourceBlock?.trim() || input.pages.map((page) => page.text).join("\n");
  const review = async (candidates: Slot[]): Promise<Pending[]> => {
    const kept = accepted();
    // H2 (Burhan kararı 2): gölge modda kapı değişmez; eleme yalnız iki bayrak birlikte açıkken.
    const enforce = Boolean(input.optionCheck && input.optionCheckEnforce);
    const structural = candidates.map((slot) =>
      quizStructureIssues(slot.question, {
        multi: input.multi,
        optionCount,
        context,
        optionCheck: enforce,
        sourceCorrection: input.sourceCorrection,
      }),
    );
    if (input.optionCheck) {
      for (const slot of candidates) {
        if (slot.question.multi) continue;
        optionChecked += 1;
        const kinds = separabilityKinds(slot.question.options);
        if (kinds.reordered) optionKinds.reordered += 1;
        if (kinds.neitherNor) optionKinds.neitherNor += 1;
        if (kinds.reordered || kinds.neitherNor) optionFlagged += 1;
      }
    }
    // Deneme, hafif düzenleme çağrısını aynı bütçeyle bağımsız çözüme ayırır.
    // İsteme anahtar, yazarın açıklaması ve şık gerekçeleri konmaz.
    const factual = exam
      ? await reviewExamChoices((system, user) => ask(system, user, "verify"), {
          topic: input.topicLabel,
          source: [sourceCorrectionPromptBlock(input.sourceCorrection), context].filter(Boolean).join("\n\n"),
          questions: candidates.map(({ question }) => question),
        })
      : [];
    const rows: Pending[] = candidates.map((slot, position) => ({
      ...slot,
      problems: [
        ...structural[position].map((text) => ({ text, soft: false, forceFix: false })),
        ...factual.filter((issue) => issue.question === position && issue.severity === "high").map(fromIssue),
      ],
    }));
    /*
      Bütün test: önceki geçiş + kabul edilenler + engellenmeyen adaylar, testteki sırayla. 30 Ekim 2026'ya kadar
      yalnız konu testinde bakılıyordu; Araçlar testinde S5'in cevabı S2/S4'ün doğru şıkkında yazdı, S1 ile S3 aynı
      kalıpla aynı şeyi sordu. Konu testinde sorun yumuşak (yumuşak kurtarma geri koyabilir); öbür testlerde soru
      elenir, yerine yedek ya da ikinci geçiş gelir.
    */
    const merged: { question: QuizQuestion; row: Pending | null }[] = [
      ...prior.map((question) => ({ question, row: null })),
      ...[
        ...kept.map((slot) => ({ ...slot, row: null })),
        ...rows.filter(allSoft).map((row) => ({ index: row.index, question: row.question, row })),
      ]
        .sort(byIndex)
        .map(({ question, row }) => ({ question, row })),
    ];
    for (const issue of quizSetIssues(
      merged.map((item) => item.question),
      { pointsAvailable, lessonChecks: scoped ? input.lesson?.checks : undefined, subheadings },
    )) {
      const row = merged[issue.index]?.row;
      if (!row) continue;
      codes[`set_${issue.code}`] = (codes[`set_${issue.code}`] ?? 0) + 1;
      row.problems.push({ text: `[${issue.code}] ${issue.problem}`, soft: scoped, forceFix: scoped && issue.forceFix });
    }
    return rows;
  };

  const emitPlayable = () => {
    const kept = accepted().map((slot) => slot.question);
    if (kept.length) hooks?.onPlayable?.(kept);
  };

  const draftCount = count + quizSpareCount(count, scoped);
  const draftStarted = Date.now();
  const writer = quizSystem(mode, input.focus, multi, scope, input.rephrase, optionCount);
  let draft = parseTeacherQuiz(await ask(writer, quizUserPrompt(input, draftCount), "draft"));
  if (!draft) {
    draft = parseTeacherQuiz(await ask(writer, quizUserPrompt(input, draftCount), "draft"));
  }
  const draftMs = Date.now() - draftStarted;
  if (!draft) {
    return { questions: [], rejected: [], rounds: 0, softKept: 0, salvaged: [], forced: false, codes, stages: { draftMs, reviewMs: 0, repairMs: 0 } };
  }

  // Hafif doğrulayıcı (30 Ekim 2026): tek hızlı çağrı; uydurma terim, türü uymayan şık, anahtar. Soru silmez; süre
  // aşılırsa taslak aynen kalır. Kod denetimleri ve öğrenciye gösterim bundan SONRA (`quiz-sanity.ts`).
  if (exam) {
    // Öğrenciye gidecek son kök denetlenir. Denetim sonrasında yeniden yazılmaz.
    draft = draft.map((question) => ({
      ...question,
      text: polishMockCopy(question.text),
      explanation: polishMockCopy(question.explanation ?? ""),
    }));
  } else if (input.sanity !== false) {
    const sanity = await runQuizSanity((system, user) => ask(system, user, "fix"), {
      mode: mode === "topic" ? "topic" : "document",
      topicLabel: input.topicLabel,
      // Kaynak düzeltmesi (Faz 1-A §2.1) kaynaktan önce: doğrulayıcı anahtarı kaynağın yanlışına geri çevirmesin.
      source: [
        sourceCorrectionPromptBlock(input.sourceCorrection),
        input.sourceBlock?.trim() || input.pages.map((page) => page.text).join("\n"),
      ]
        .filter(Boolean)
        .join("\n\n"),
      questions: draft,
      // "Yeni Sorularla Üret" (kural D): doğrulayıcı yazarın okuduğu önceki setleri ve kuralı aynen okur.
      ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
    });
    draft = sanity.questions;
    console.info("quiz_sanity", {
      topic: logTopic(input.topicLabel),
      questions: draft.length,
      patched: sanity.patched,
      keyChanged: sanity.keyChanged,
      rejected: sanity.rejected,
      timedOut: sanity.timedOut,
      ms: sanity.ms,
      reasons: sanity.reasons.slice(0, 4),
    });
  }

  // Tek doğru şık onarımı (Faz 1-A §3.1): çok cevaplı soru istenmiyorsa kodun güvenle onarabildiği anahtar hatası
  // (yinelenen anahtar, tek doğruyken çok cevaplı bayrağı, şık metninden yazım farkı) burada düzelir; birden fazla farklı
  // doğru işaretli soru yapı kapısında elenir ve yerine yenisi yazılır (sınırlı geçiş).
  if (!multi) draft = draft.map((question) => repairSingleChoice(question) ?? question);
  slots.push(...draft.map(() => null));
  let bad: Pending[] = [];
  const settle = (rows: Pending[]) => {
    for (const row of rows) {
      if (row.problems.length) bad.push(row);
      else slots[row.index] = exam
        ? { ...row.question, examReview: examReviewDigest(row.question, row.question.correct[0]) }
        : row.question;
    }
    bad.sort(byIndex);
  };
  const reviewStarted = Date.now();
  settle(await review(draft.map((question, index) => ({ index, question }))));
  const reviewMs = Date.now() - reviewStarted;
  emitPlayable();

  // Konu testinde "yeterli" öğrenciye gidecek sayıdır (tek çok cevaplı soru sayılır); öbür yüzeylerde bugünkü gibi.
  const have = () => {
    const kept = slots.filter((question): question is QuizQuestion => question !== null);
    return scoped ? withOneMultiLast(kept, count).length : kept.length;
  };
  const rounds = 0;
  const forced = false;
  const repairStarted = Date.now();
  // Tek geçiş: yapı kapısı bozuk satırı tutmaz. Eksik sayı dışarıda tek tamamlama çağrısıyla dolar.

  // Yumuşak kurtarma: sayı eksikse yalnız pedagojik sorunu kalan sorular, testteki sırayla geri konur.
  let softKept = 0;
  const salvaged: string[] = [];
  if (scoped) {
    for (const row of [...bad]) {
      if (have() >= count) break;
      if (!allSoft(row)) continue;
      const before = have();
      slots[row.index] = row.question;
      // İkinci çok cevaplı soru sayıyı artırmaz, öbürünün yerine geçmesin.
      if (have() <= before) {
        slots[row.index] = null;
        continue;
      }
      softKept += 1;
      salvaged.push(row.problems[0]?.text.slice(0, 200) ?? "sorun");
      bad = bad.filter((item) => item !== row);
    }
  }
  const repairMs = Date.now() - repairStarted;
  emitPlayable();
  const questions = withOneMultiLast(
    slots.filter((question): question is QuizQuestion => question !== null),
    count,
  ).map((question) => shuffleOptions(question));
  return {
    questions,
    rejected: bad.map((row) => ({ question: row.question, problems: row.problems.map((problem) => problem.text) })),
    rounds,
    softKept,
    salvaged,
    forced,
    codes,
    stages: { draftMs, reviewMs, repairMs },
    optionFlagged,
    optionChecked,
    optionKinds,
  };
}

/**
 * Testte en çok bir çok cevaplı soru ve o sonda (kıyas ürününde 7 sorudan sonuncusu). Yedekler
 * kesilirken çok cevaplı soru düşmesin; fazlası atılır.
 */
export function withOneMultiLast(questions: QuizQuestion[], count: number): QuizQuestion[] {
  const multi = questions.find((question) => question.multi);
  const single = questions.filter((question) => !question.multi);
  if (!multi) return single.slice(0, count);
  return [...single.slice(0, Math.max(0, count - 1)), multi];
}

/**
 * Parçanın hedefi (30 Ekim 2026, kıyas ürünüyle yan yana tur): parçalar birbirinin sorusunu görmüyor; yalnız "ayrı bir noktayı
 * sor" diyen satırla beş parçadan dördü konunun en göze batan noktasını sordu (aynı tanım, dört kez).
 * Her parçaya ayrı bir "Sınavda sorulur" maddesi verilir; madde yoksa dersin ayrı bir terimi. Madde parçadan azsa aynı
 * maddeyi alan parça onun başka bir yönünü sorar.
 */
export function shardTargets(
  input: Pick<TeacherQuizInput, "examPoints" | "lesson" | "scope"> &
    Partial<Pick<TeacherQuizInput, "pages" | "topicLabel" | "mode" | "runningHeaders">>,
  shards: number,
): string[] {
  const points = topicTestPoints(input);
  // Alt başlıklar (6 Kasım 2026, Paket 2): madde yoksa parçalar konunun ayrı alt başlıklarını alır, terimden önce.
  const headings = input.pages ? topicTestSubheadings({ ...input, pages: input.pages }) : [];
  const pool =
    points.length >= 2
      ? points
      : headings.length >= 2
        ? headings
        : (input.lesson?.terms ?? []).map((term) => term.trim()).filter(Boolean);
  // İlk parça konunun çekirdek kuralını yoklar (testin 1. sorusu); öbür parçalar havuzun kalanını sırayla alır.
  const core = input.pages ? topicTestCore({ ...input, pages: input.pages }) : null;
  if (core) {
    // Havuz boşsa öbür parçalar hedefsiz ("ayrı bir nokta"): hepsi çekirdeği sormasın.
    const rest = pool.filter((item) => item.replace(/\s*\(derste işlendi\)\s*$/u, "").trim() !== core);
    return Array.from({ length: shards }, (_, index) => (index === 0 ? core : rest.length ? rest[(index - 1) % rest.length]! : ""));
  }
  if (pool.length < 2) return [];
  return Array.from({ length: shards }, (_, index) => pool[index % pool.length]!);
}

export function shardBrief(brief: string | undefined, index: number, shards: number, targets: readonly string[] = []): string {
  const target = targets[index];
  const repeat = target ? targets.slice(0, index).filter((other) => other === target).length : 0;
  // Hedef kesin bir yasak değil, öncelik: "YALNIZ şunu sor" (30 Ekim, ilk sürüm) ikinci konu testinde önceki testin
  // kökleri ve kapsam bloğuyla çakıştı, beş parçanın beşi de boş döndü (ilk soru 10 sn yerine 30 sn'de geldi).
  const line = !target
    ? `Bu üretim ${index + 1}/${shards}. Aynı konunun ayrı bir noktasını sor.`
    : `Bu üretim ${index + 1}/${shards}. Testin öbür soruları başka üretimlerde yazılıyor; bu üretimin odağı: «${target}».` +
      (repeat ? " Aynı noktayı başka bir üretim de soruyor: onun tanımını değil, başka bir yönünü (uygulama, karşılaştırma, sonuç) sor." : "") +
      " Bu nokta kurallarla çelişiyorsa (daha önce sorulduysa ya da testin kapsamında değilse) konunun sorulmamış başka bir noktasını sor; boş liste döndürme.";
  return brief ? `${brief}\n${line}` : line;
}

/** Konu testinde kaynak tablosu okuyucusu (aynı tablodan en çok iki soru); öbür testlerde ve belgesiz testte null. */
function topicTableOf(input: TeacherQuizInput) {
  return input.scope === "topic_test" && input.mode !== "topic" ? questionTableOf(input.pages) : null;
}

/** Öğrenci beklerken konu testi parçaları aynı anda yazılır. Duvar saati bir parçanın süresi. */
async function runShardedTopicQuiz(
  ask: AskJson,
  input: TeacherQuizInput,
  started: number,
  hooks?: TeacherQuizLoopHooks,
): Promise<TeacherQuizLoopResult> {
  const parts: TeacherQuizLoopResult[] = [];
  let targets: string[] | null = null;
  const sharded = await runTopicTestShards({
    count: input.count,
    runShard: async (count, index, shards) => {
      targets ??= shardTargets(input, shards);
      const loop = await teacherQuizLoop(
        ask,
        {
          ...input,
          count,
          multi: Boolean(input.multi) && index === shards - 1,
          brief: shardBrief(input.brief, index, shards, targets),
        },
        started,
        hooks,
      );
      parts[index] = loop;
      return loop.questions;
    },
  });
  const codes: Record<string, number> = {};
  let softKept = 0;
  let forced = false;
  let rounds = 0;
  let optionFlagged = 0;
  let optionChecked = 0;
  const optionKinds = { reordered: 0, neitherNor: 0 };
  const rejected: Reviewed[] = [];
  const salvaged: string[] = [];
  const stages = { draftMs: 0, reviewMs: 0, repairMs: 0 };
  for (const part of parts) {
    if (!part) continue;
    softKept += part.softKept;
    forced = forced || part.forced;
    rounds = Math.max(rounds, part.rounds);
    rejected.push(...part.rejected);
    salvaged.push(...part.salvaged);
    stages.draftMs = Math.max(stages.draftMs, part.stages.draftMs);
    stages.reviewMs = Math.max(stages.reviewMs, part.stages.reviewMs);
    stages.repairMs = Math.max(stages.repairMs, part.stages.repairMs);
    for (const [code, count] of Object.entries(part.codes)) codes[code] = (codes[code] ?? 0) + count;
    optionFlagged += part.optionFlagged ?? 0;
    optionChecked += part.optionChecked ?? 0;
    optionKinds.reordered += part.optionKinds?.reordered ?? 0;
    optionKinds.neitherNor += part.optionKinds?.neitherNor ?? 0;
  }
  return {
    // Parçalar arası çakışma (aynı bilgi, aynı cevap en çok iki): her parçanın kendi denetimi tek soruya bakıyordu.
    // Elenen yerine çağıranın ikinci geçişi öbür soruları görerek (`avoid`) yazar.
    questions: withOneMultiLast(appendWithoutConflicts([], sharded.questions, { tableOf: topicTableOf(input) }), input.count),
    rejected,
    rounds,
    softKept,
    salvaged,
    forced,
    codes,
    stages,
    optionFlagged,
    optionChecked,
    optionKinds,
  };
}

export type TeacherQuizOutcome =
  | {
      ok: true;
      questions: QuizQuestion[];
      calls: number;
      ms: number;
      reservationId?: string;
      /** Konu testi: pedagojik sorunu düzelmeden geri konan soru sayısı ve sorunları (20 Ekim 2026). */
      softKept?: number;
      salvaged?: string[];
      stages: QuizStageMs;
    }
  | { ok: false; status: number; error: string; reasons: string[]; credit?: Partial<CreditShortfall> };

/** Kredi bir kez ayrılır; yeterli soru çıkarsa kesinleşir, çıkmazsa iade. */
async function runTeacherQuizInner(
  service: SupabaseClient,
  input: TeacherQuizInput & {
    userId: string;
    actionCode: ActionCode;
    idempotencyKey: string;
    startedAt?: number;
    /**
     * Ücreti çağıran kessin (düello: soru kümesi kullanılamazsa iade).
     * true iken dönen reservationId bekleyen durumdadır.
     */
    deferCommit?: boolean;
    /**
     * Krediyi çağıran zaten ayırdı (yazılı deneme: konu başına bir üretim, deneme
     * başına tek ücret). Verilirse burada ayırma, kesinleştirme ve iade yok; kullanım
     * bu ayrılışa yazılır. Aynı anahtarla her konu kendi ayırsaydı yalnız ilki geçerdi.
     */
    heldReservationId?: string;
    /** Eski çağıranlar geçirir. Yayın eşiği söz verilen `count`'tur. */
    minimum?: number;
    /** Sessiz yedek. Yoksa içerik modeli. */
    model?: string;
    /** false: önceden yazım (18 Ekim 2026); kredi ayrılmaz, öğrenci açınca düşer. */
    charge?: boolean;
    /** Denetimden geçmiş ilk pencere. Turlar sürer; çağıran keser. */
    onPlayable?: (questions: QuizQuestion[]) => void;
  },
): Promise<TeacherQuizOutcome> {
  if (!env.OPENAI_API_KEY) return { ok: false, status: 503, error: "generation_failed", reasons: ["no_api_key"] };
  if (!input.pages.length && !input.sourceBlock?.trim() && input.mode !== "topic") {
    return { ok: false, status: 503, error: "source_unavailable", reasons: ["no_pages"] };
  }
  const held = input.heldReservationId;
  const free = input.charge === false;
  const reservation = held
    ? ({ ok: true, reservationId: held } as const)
    : free
      ? ({ ok: true, reservationId: null } as const)
      : await reserveCredits(service, input.userId, input.actionCode, input.idempotencyKey);
  if (!reservation.ok) {
    return {
      ok: false,
      status: reservation.reason === "insufficient_credits" ? 402 : 409,
      error: refusalCode(reservation),
      reasons: [],
      credit: creditShortfallExtras(reservation),
    };
  }
  const refund = () =>
    held || !reservation.reservationId ? Promise.resolve() : refundCredits(service, reservation.reservationId).catch(() => undefined);
  const started = input.startedAt ?? Date.now();
  const model = input.model ?? contentModel();
  const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 120_000, maxRetries: 1 });
  let calls = 0;
  // Öğrenci bekliyor: hızlı işlem. Önceden yazım ve tek ücretli çok parçalı iş (yazılı deneme) normal.
  // Hızlı işlem yalnız Plus/Sigma ve kurucuya (19 Ekim 2026, `fast-access.ts`).
  const profileLoad = studentPedagogyBlock(service, input.userId, "quiz", { prepTitle: input.prepTitle ?? null, subject: [input.prepTitle, input.topicLabel].filter(Boolean).join(" ") || null });
  const optionCountLoad = input.optionCount
    ? Promise.resolve(input.optionCount)
    : studentOptionCount(service, input.userId, input.prepTitle);
  const tier = fastTier(!free && !held && (await fastAllowedFor(service, input.userId)));
  // H2 (15 Kasım 2026): şık ayrılabilirliği yalnız bayrak açıkken; okuma düşerse kapalı (bugünkü kapı).
  const [optionCheck, optionCheckEnforce] = await Promise.all([
    isFeatureEnabled(service, QUIZ_OPTION_CHECK_FLAG, input.userId).catch(() => false),
    isFeatureEnabled(service, QUIZ_OPTION_ENFORCE_FLAG, input.userId).catch(() => false),
  ]);
  const profile = await profileLoad;
  input = {
    ...input,
    optionCount: await optionCountLoad,
    ...(optionCheck ? { optionCheck: true } : {}),
    ...(optionCheck && optionCheckEnforce ? { optionCheckEnforce: true } : {}),
  };
  const exam = requiresExamReview(input);
  const ask: AskJson = async (system, user, role) => {
    calls += 1;
    const blind = exam && role === "verify";
    const response = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      ...tier,
      // Deneme denetimi önceki hafif düzenleme çağrısının modeli ve bütçesiyle sınırlı.
      ...(role === "verify" && !blind ? {} : reasoningEffortFor(model, "low")),
      messages: [
        { role: "system", content: blind ? system : withStudentProfile(system, profile) },
        { role: "user", content: user },
      ],
    }, blind ? { timeout: QUIZ_SANITY_TIMEOUT_MS, maxRetries: 0 } : undefined);
    await recordUsage(service, {
      userId: input.userId,
      actionCode: free ? "CONTENT_PREFETCH" : input.actionCode,
      model: billedModel(model, response.service_tier),
      tokensIn: response.usage?.prompt_tokens ?? 0,
      tokensOut: response.usage?.completion_tokens ?? 0,
      reservationId: reservation.reservationId,
    }).catch(() => undefined);
    return parseModelJson(response.choices[0]?.message?.content ?? "");
  };

  try {
    // "Yeni Sorularla Üret" (3 Aralık 2026, kural D): eski setlerin kökleri tekrar süzgecine de girer; yalnız rakamı,
    // özel adı ya da şık sırası değişmiş kalıp kopyası ayrıca düşer (`dropTemplateClones`). Liste yoksa davranış aynı.
    const previousQuestions = input.previousQuestions ?? [];
    const previousStems = [...(input.previousStems ?? []), ...previousQuestions];
    const notClone = (list: readonly QuizQuestion[]) => dropTemplateClones(list, (question) => question.text, previousQuestions);
    // Konu testinin biçimi (6 Kasım 2026, Paket 2): aynı kaynak tablosundan en çok iki soru (kapı), çekirdek kural başta.
    const tableOf = topicTableOf(input);
    const core = topicTestCore(input);
    const shown = new Map<string, QuizQuestion>();
    /** Öğrenciye giden sorular, ilk gönderildikleri sırayla ve gönderildikleri hâliyle (`alignToPublished`). */
    const published: QuizQuestion[] = [];
    const publishedKeys = new Set<string>();
    let opened = false;
    const publish = input.onPlayable
      ? (raw: QuizQuestion[]) => {
          for (const question of raw) {
            const key = question.text.trim();
            if (!key || shown.has(key)) continue;
            shown.set(key, shuffleOptions(question));
          }
          // Parçalı testte sorular ayrı ayrı akar: gösterilmeden önce testin bütününe bakılır (gösterilen soru elenmez).
          const deduped = appendWithoutConflicts([], notClone(dropNearDuplicates([...shown.values()], (question) => question.text, previousStems)), {
            tableOf,
          });
          // Test çekirdek kuralı yoklayan soruyla açılır; açıldıktan sonra gösterilenler başta kalır.
          const all = opened
            ? [...deduped.filter((question) => publishedKeys.has(question.text.trim())), ...deduped.filter((question) => !publishedKeys.has(question.text.trim()))]
            : coreFirst(deduped, core);
          const preview = playableQuestions(all, previousStems);
          if (!preview.length && !all.length) return;
          const window = all.slice(0, opened ? input.count : 1);
          if (!window.length) return;
          opened = true;
          for (const question of window) {
            const key = question.text.trim();
            if (publishedKeys.has(key)) continue;
            publishedKeys.add(key);
            // Şık harfi gösterilmiş soruların harflerine göre dengelenir (6 Kasım 2026, Paket 2); gösterilen soru değişmez.
            published.push(balanceQuizQuestions([...published, question], published.length).at(-1)!);
          }
          const sentByKey = new Map(published.map((question) => [question.text.trim(), question]));
          input.onPlayable!(window.map((question) => sentByKey.get(question.text.trim()) ?? question));
        }
      : undefined;
    const hooks = publish ? { onPlayable: publish } : undefined;
    const loop =
      input.urgent && input.scope === "topic_test" && input.count > 1
        ? await runShardedTopicQuiz(ask, input, started, hooks)
        : await teacherQuizLoop(ask, input, started, hooks);
    let stages: QuizStageMs = { ...loop.stages };
    const unique = notClone(dropNearDuplicates(loop.questions, (question) => question.text, previousStems));
    let questions = capSameTable(unique, tableOf);
    const tableCapped = unique.filter((question) => !questions.includes(question));
    const repeated = loop.questions.length - unique.length;
    let passes = 1;
    let softKept = loop.softKept;
    const salvaged = [...loop.salvaged];
    const rejected = [...loop.rejected];
    const secondPassDeadline = input.urgent ? repairBudget(true).secondPassDeadlineMs : SECOND_PASS_DEADLINE_MS;
    // Söz verilen sayı dolana kadar yeni taslak eklenir. Kısa liste yayımlanmaz.
    while (questions.length < input.count && passes < 2 && Date.now() - started < secondPassDeadline) {
      passes += 1;
      const again = await teacherQuizLoop(
        ask,
        {
          ...input,
          count: Math.max(1, input.count - questions.length),
          // Konu testi: sonraki taslak ilk geçişin sorularını görür, kalıplarını ve maddelerini tekrar etmez (20 Ekim 2026).
          ...(input.scope === "topic_test" ? { avoid: questions } : {}),
          // Önceki setler ayrı blokta (`previousQuestions`); tekrar listesinde ikinci kez yazılmaz.
          previousStems: [...(input.previousStems ?? []), ...questions.map((question) => question.text)],
        },
        started,
        hooks,
      );
      stages = {
        draftMs: stages.draftMs + again.stages.draftMs,
        reviewMs: stages.reviewMs + again.stages.reviewMs,
        repairMs: stages.repairMs + again.stages.repairMs,
      };
      const fresh = notClone(
        dropNearDuplicates(again.questions, (question) => question.text, [
          ...previousStems,
          ...questions.map((question) => question.text),
        ]),
      );
      // İkinci geçişin sorusu ilk geçişin sorularıyla aynı cevaba çıkıyor ya da birinin cevabını taşıyorsa alınmaz.
      questions = withOneMultiLast(appendWithoutConflicts(questions, fresh, { tableOf }), input.count);
      softKept += again.softKept;
      salvaged.push(...again.salvaged);
      rejected.push(...again.rejected);
      for (const [code, n] of Object.entries(again.codes)) loop.codes[code] = (loop.codes[code] ?? 0) + n;
    }
    if (!exam && questions.length < input.count) {
      /*
        Sayı eksikse elenen sorular geri konur (26 Ekim 2026, "soru silinmez"). 30 Ekim 2026 canlı turda kökü cevabı
        veren yazılı deneme sorusu ("tarımsal verimsizlik sürerken" → "Tarımsal verimsizliğin … sürmesi") yapı kapısına
        takılmış, buradan geri konup öğrenciye gitmişti: eskiden yalnız iki doğru şıklı soru geri konmuyordu. Artık
        cevabı kökte, anahtarı yanlış ya da iki cevaplı soru da geri konmaz (`UNSALVAGEABLE_PROBLEM`) ve geri konan soru
        testteki sorularla çakışmaz.
      */
      questions = withOneMultiLast(
        notClone(salvageRejected(rejected, questions, { optionCount: input.optionCount, previousStems, tableOf })),
        input.count,
      );
    }
    let lastResort = 0;
    if (!exam && questions.length < input.count) {
      // Son çare (istek düşmez, 19 Ekim 2026): kökü doğru şıkkın ifadesini kuran soru, testi hiç vermemekten iyidir.
      const before = questions.length;
      questions = withOneMultiLast(
        notClone(salvageRejected(rejected, questions, { optionCount: input.optionCount, previousStems, lastResort: true, tableOf })),
        input.count,
      );
      lastResort = questions.length - before;
    }
    let tableOverflow = 0;
    if (questions.length < input.count && tableCapped.length) {
      // İstek düşmez (19 Ekim 2026): ikinci geçiş ve kurtarma sayıyı dolduramadıysa tablo sınırıyla çıkan sorular en son
      // çare olarak döner; test hiç verilmemekten iyidir. Günlükte `tableOverflow`.
      const before = questions.length;
      questions = withOneMultiLast(appendWithoutConflicts(questions, tableCapped), input.count);
      tableOverflow = questions.length - before;
    }
    // Akan testte son liste öğrencinin gördüğü sırayla başlar; cevaplar soru numarasıyla notlanıyor (30 Ekim 2026).
    if (published.length) questions = alignToPublished(questions, published, input.count);
    else questions = coreFirst(questions, core);
    // Sınav düzeyinde şık dengesi (6 Kasım 2026, Paket 2): soru başına karıştırma (`shuffleOptions`) testin bütününe
    // bakmıyordu. Gösterilen sorular olduğu gibi kalır, harfleri geçmiş olur.
    questions = balanceQuizQuestions(questions, Math.min(published.length, questions.length));
    console.info("teacher_quiz", {
      topic: logTopic(input.topicLabel),
      mode: input.mode ?? "document",
      kept: questions.length,
      rejected: loop.rejected.length,
      rounds: loop.rounds,
      passes,
      repeated,
      lastResort,
      ...(tableOf ? { tableCapped: tableCapped.length, tableOverflow } : {}),
      urgent: Boolean(input.urgent),
      ...(input.optionCheck
        ? {
            optionCheck: {
              mode: input.optionCheckEnforce ? "enforce" : "shadow",
              checked: loop.optionChecked,
              flagged: loop.optionFlagged,
              kinds: loop.optionKinds,
            },
          }
        : {}),
      calls,
      ms: Date.now() - started,
      draftMs: stages.draftMs,
      reviewMs: stages.reviewMs,
      repairMs: stages.repairMs,
      // Konu testi kuralları (20 Ekim 2026): etkisi ölçülmeden kural değişmesin.
      ...(input.scope === "topic_test"
        ? {
            scope: input.scope,
            softKept,
            forced: loop.forced,
            codes: loop.codes,
            lessonAware: Boolean(input.lesson),
            lookupLike: tableLookupLike(questions, input.pages),
          }
        : {}),
    });
    // Kayıt öncesi son kapı (Faz 1-A §3.1–3.2): tek doğru şık ve cevap sızıntısı. Yapı kapısı aynı ölçüyü taslakta
    // uyguladığı için burada elenen soru beklenmez; elenirse sayı eksilir ve iade kuralı aşağıda işler.
    if (!input.multi) {
      const gate = enforceSingleChoice(questions);
      if (gate.rejected.length || gate.repaired) {
        console.warn("teacher_quiz_single_choice_gate", {
          topic: logTopic(input.topicLabel),
          rejected: gate.rejected.length,
          repaired: gate.repaired,
          reasons: gate.rejected.flatMap((row) => row.issues).slice(0, 4),
        });
      }
      questions = gate.kept;
    }
    // Kaynak düzeltmesi (Faz 1-A §2.1): anahtarı kaynağın yanlışını taşıyan soru kayda geçmez.
    if (input.sourceCorrection) {
      const before = questions.length;
      questions = questions.filter((question) => !quizKeyRepeatsSourceError(question, input.sourceCorrection));
      if (questions.length < before) {
        console.warn("teacher_quiz_source_correction_gate", { topic: logTopic(input.topicLabel), rejected: before - questions.length });
      }
    }
    if (questions.length < input.count) {
      await refund();
      return {
        ok: false,
        status: 503,
        error: "generation_failed",
        reasons: rejected.slice(0, 4).map((item) => item.problems[0]?.slice(0, 200) ?? "sorun"),
      };
    }
    const kept = softKept ? { softKept, salvaged: salvaged.slice(0, 6) } : {};
    if (input.deferCommit || held || !reservation.reservationId) {
      return { ok: true, questions, calls, ms: Date.now() - started, reservationId: reservation.reservationId ?? undefined, stages, ...kept };
    }
    await commitCredits(service, reservation.reservationId);
    return { ok: true, questions, calls, ms: Date.now() - started, reservationId: reservation.reservationId, stages, ...kept };
  } catch (error) {
    await refund();
    console.error("teacher_quiz_failed", {
      topic: logTopic(input.topicLabel),
      calls,
      cause: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
    return { ok: false, status: 503, error: "generation_failed", reasons: ["model_error"] };
  }
}

/** Üretim yuvasıyla (19 Ekim 2026, Faz 3.2); bkz. `withGenerationSlot`. */
export async function runTeacherQuiz(...args: Parameters<typeof runTeacherQuizInner>): Promise<TeacherQuizOutcome> {
  return withGenerationSlot(
    args[1].charge === false ? "prefetch" : "student",
    () => runTeacherQuizInner(...args),
    () => ({ ok: false, status: 503, error: "generation_busy", reasons: [] }),
  );
}
