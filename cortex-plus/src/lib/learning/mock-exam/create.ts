import {
  PAST_MIN_QUESTIONS,
  TWIN_EXAM_QUESTION_COUNT,
  TWIN_EXAM_SHORT_LABEL,
  detectPastQuestions,
  pastSamplesFor,
  pastStyleBrief,
  pastTopicWeights,
  type PastQuestion,
} from "@/lib/learning/mock-exam/past-questions";
import type { CurriculumRef } from "@/lib/curriculum/types";
import { topicMapForRef } from "@/lib/curriculum/registry";
import { quotaForLabel } from "@/lib/curriculum/topic-map";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  commitCredits,
  creditShortfallExtras,
  refundCredits,
  refusalCode,
  reserveCredits,
  type CreditShortfall,
} from "@/lib/credits/service";
import { generateExamQuiz } from "@/lib/learning/exam-quiz-generate";
import { balanceExamDrafts } from "@/lib/learning/option-balance";
import { loadMergedTopicContext, loadTopicSpanContext } from "@/lib/learning/source-context";
import { assignExamCoverage, coverageAsk, topicCoveragePoints } from "@/lib/learning/mock-exam/fact-coverage";
import {
  slotFromTopicRow,
  buildBlueprint,
  parseExamFormatFromText,
  polishMockCopy,
  TOPIC_GENERATE_CONCURRENCY,
  type MockExamBlueprint,
  type MockExamQuestionDraft,
  type MockLengthPreset,
  type MockQuestionType,
  type MockTopicSlot,
} from "@/lib/learning/mock-exam";
import { mockProgressCounter, type MockExamProgress } from "@/lib/learning/mock-exam/progress";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";
import { teacherOralLoop } from "@/lib/learning/teacher-practice";
import { assertDeliverable, type DeliveryItem, type DeliverySlot } from "@/lib/learning/deliverable";
import {
  MOCK_EXAM_BUDGET_MS,
  MOCK_EXAM_WAVE_CAP,
  acceptedItems,
  publishReady,
  spreadSlotTypes,
  topicCountsMatch,
} from "@/lib/learning/exam-assembly";
import { fillUntilDelivered } from "@/lib/learning/fill-until-delivered";
import { avoidListBlock } from "@/lib/learning/item-dedup";
import { logMockExamWave } from "@/lib/learning/mock-exam/topup";
import { modelForAttempt } from "@/lib/learning/model-ladder";
import { sourceHasMeasurableQuantities } from "@/lib/learning/source-quantities";
import { studentOptionCount, type OptionCount } from "@/lib/learning/student-pedagogy";
import { topicWeightsFromText } from "@/lib/learning/mock-exam/weights-from-text";
import { exclusionPhrases } from "@/lib/learning/cross-material-topics";
import { parseTopicSourceRefs } from "@/lib/learning/topic-source-refs";
import { examPointsForTopic } from "@/lib/learning/teacher-brain";
import { examPointsBlock, examPointsInSource } from "@/lib/learning/exam-points";
import { loadPrepDocumentIds, loadTeacherAnalysis } from "@/lib/documents/teacher-analysis-run";
import { keepAnswerKeyed } from "@/lib/learning/answer-key";
import { originalForPlan, pastStemKey } from "./source-originality";
import { mockDraftHasAnswerKey } from "./publication-key";
import { singleChoiceSlots } from "./blueprint";
import { narrowPagesToTopic, otherTopics } from "@/lib/learning/topic-section";
import { loadPreviousMockQuestions } from "@/lib/learning/regeneration-items";

export type CreateMockExamInput = {
  service: SupabaseClient;
  userId: string;
  isPremium: boolean;
  prepId: string;
  preset?: MockLengthPreset;
  scope?: "all" | "topics";
  topicIds?: string[];
  /** Stüdyo / tek konu. */
  topicLabel?: string;
  questionCount?: number;
  /** "🎯 Çıkmış Sorulara Göre İkiz Sınav" (Paket J3 #11): belgedeki çıkmış soruların dağılımı ve tarzı. */
  twin?: boolean;
  /** Öğrencinin seçtiği süre; 0 süresiz. Yoksa uzunluk seçeneğinin süresi. */
  durationMinutes?: number;
  /** Her konunun üretimi bitince (25 Ekim 2026): ekran gerçek sayıyı gösterir, sahte sayaç yok. */
  onProgress?: (progress: MockExamProgress) => void;
};

export type CreateMockExamResult =
  | {
      ok: true;
      examId: string;
      blueprint: MockExamBlueprint;
      planned: number;
      ready: number;
      note: string | null;
    }
  | { ok: false; status: number; error: string; credit?: Partial<CreditShortfall> };

type TopicRow = {
  id: string;
  label: string;
  status: string | null;
  source_refs: unknown;
};

export type MockExamPlan = {
  prepTitle: string;
  documentId: string | null;
  topics: TopicRow[];
  blueprint: MockExamBlueprint;
  blocks: Map<string, string>;
};

export async function createMockExam(input: CreateMockExamInput): Promise<CreateMockExamResult> {
  const planned = await planMockExam(input);
  if (!planned.ok) return planned;
  const { service, userId, prepId } = input;
  const { plan } = planned;

  // Deneme başına tek ücret: kredi burada bir kez ayrılır, konu üretimleri bu ayrılışı
  // kullanır. 17 Ekim 2026'ya kadar her konu aynı anahtarla kendi ayırmaya çalışıyordu;
  // yalnız ilk konu geçiyor, ötekiler "işlem sürüyor/bitti" ile boş dönüyordu (canlıda
  // 10 sorudan 1'i).
  const chargeKey = `practice-exam:${prepId}:${userId}:${Date.now()}`;
  const charge = await reserveCredits(service, userId, "PRACTICE_EXAM_GENERATE", chargeKey);
  if (!charge.ok) {
    // Merkezi Kredi (3 Aralık 2026): yazılı deneme her pakette 12 Kredi (notlandırma dahil); yetmezse 402.
    return {
      ok: false,
      status: charge.reason === "insufficient_credits" ? 402 : 409,
      error: refusalCode(charge),
      credit: creditShortfallExtras(charge),
    };
  }
  const reservationId = charge.reservationId;
  const refund = () => refundCredits(service, reservationId).catch(() => undefined);

  try {
    // Yeni kâğıt eski kâğıtları silmez ve onların kalıbını tekrar etmez (3 Aralık 2026, kural D).
    const previousQuestions = await loadPreviousMockQuestions(service, { userId, prepId });
    const assembled = await assembleMockExamQuestions({
      service,
      userId,
      isPremium: input.isPremium,
      prepTitle: plan.prepTitle,
      documentId: plan.documentId,
      topics: plan.topics,
      blueprint: plan.blueprint,
      reservationId,
      chargeKey,
      onProgress: input.onProgress,
      blocks: plan.blocks,
      ...(previousQuestions.length ? { previousQuestions } : {}),
    });
    if (!assembled.ok) {
      await refund();
      return { ok: false, status: 500, error: "generation_failed" };
    }
    const saved = await persistMockExam({
      service, reservationId,
      userId,
      prepId,
      prepTitle: plan.prepTitle,
      blueprint: plan.blueprint,
      questions: assembled.questions,
      slots: assembled.slots,
      scope: input.scope,
      topicIds: input.topicIds,
    });
    if (!saved.ok) {
      await refund();
      return { ok: false, status: 500, error: "generation_failed" };
    }
    await commitCredits(service, reservationId);
    return {
      ok: true,
      examId: saved.examId,
      blueprint: plan.blueprint,
      planned: assembled.planned,
      ready: assembled.planned,
      note: null,
    };
  } catch (error) {
    await refund();
    throw error;
  }
}

export async function planMockExam(
  input: CreateMockExamInput,
): Promise<{ ok: true; plan: MockExamPlan } | { ok: false; status: number; error: string }> {
  const { service, userId, prepId } = input;

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title, exam_type, user_id, document_id")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!prep) return { ok: false, status: 404, error: "not_found" };

  const { data: topicRows } = await service
    .from("exam_prep_topics")
    .select("id, label, status, source_refs")
    .eq("exam_prep_id", prepId)
    .order("sort_order");

  let topics = (topicRows ?? []) as TopicRow[];
  if (input.scope === "topics" && input.topicIds?.length) {
    const allowed = new Set(input.topicIds);
    topics = topics.filter((t) => allowed.has(t.id));
  }
  if (input.topicLabel?.trim()) {
    topics = topics.filter(
      (t) => fold(t.label) === fold(input.topicLabel!) || fold(t.label).includes(fold(input.topicLabel!)),
    );
    if (!topics.length) {
      topics = [
        {
          id: "studio",
          label: input.topicLabel.trim(),
          status: "ready",
          source_refs: [],
        },
      ];
    }
  }

  if (!topics.length) return { ok: false, status: 400, error: "no_topics" };

  const { slots, syllabus, syllabusText, official } = await loadMockExamSetup(service, userId, prepId, topics);
  // İkiz sınav: çıkmış soruların konu payı kayıtta ağırlığı olmayan konulara (kurulum ekranıyla aynı işlev).
  const past = input.twin ? await loadPastQuestions(service, prepId) : [];
  if (input.twin && past.length < PAST_MIN_QUESTIONS) return { ok: false, status: 400, error: "past_questions_unavailable" };
  if (past.length >= PAST_MIN_QUESTIONS) applyPastWeights(slots, past);

  // Konu metinleri (konular birbirini beklemez). Aynı okuma kapsam noktalarını da kurar. Dağılıma girmez:
  // kurulum ekranı metni bilmiyor, söz verdiği dağılım üretimde aynen kalmalı (Paket A).
  const blocks = new Map<string, string>();
  await Promise.all(
    slots.map(async (slot) => {
      if (slot.outOfScope) return;
      const ctx = await topicContext(service, userId, prep.document_id as string | null, slot.topicLabel, topics);
      blocks.set(slot.topicLabel, ctx.block);
    }),
  );

  const sampleSource = slots
    .filter((s) => !s.outOfScope)
    .map((s) => s.topicLabel)
    .join(" ");
  const allowNumeric = sourceHasMeasurableQuantities(sampleSource + syllabusText);

  // Faz 5 §3.2: ikiz sınav her zaman tam 20 soru (rota da zorlar; burası ikinci kilit).
  const questionCount = input.twin ? TWIN_EXAM_QUESTION_COUNT : input.questionCount;
  let preset: MockLengthPreset = input.twin ? "standard" : (input.preset ?? (syllabus || official ? "real" : "standard"));
  if (questionCount != null) {
    // Stüdyo kısa yol
    preset = questionCount <= 12 ? "short" : "standard";
  }

  // Soru türü yerleri de seçilen sayıya göre (24 Ekim 2026 lansman testi): Araçlar'da 5 soruluk yazılı
  // 5 çoktan seçmeli çıkmıştı. Dağılım ve yerler kurulum ekranının okuduğu `promisedAllocation`'dan.
  const blueprint = buildBlueprint({
    topics: slots,
    preset,
    syllabus: preset === "real" ? syllabus : null,
    allowNumeric,
    // Belgede biçim yoksa "Gerçek sınav" resmî tablonun soru sayısıdır.
    questionCount: questionCount ?? (preset === "real" && !syllabus && official ? official.total : undefined),
  });
  if (input.durationMinutes != null) blueprint.durationMinutes = input.durationMinutes;
  if (past.length >= PAST_MIN_QUESTIONS) {
    blueprint.pastStyle = {
      count: past.length,
      stemKeys: past.map(item => pastStemKey(item.text)),
      questions: past.slice(0, 24).map((question) => ({ ...question, text: question.text.slice(0, 240) })),
    };
  }

  return {
    ok: true,
    plan: {
      prepTitle: String(prep.title),
      documentId: (prep.document_id as string | null) ?? null,
      topics,
      blueprint,
      blocks,
    },
  };
}

/**
 * Kurulum ekranı ve üretim aynı konu yerlerini ve aynı sınav biçimini okur (Paket A, 28 Ekim 2026).
 * Kurulum eskiden ilk 3 belgenin 8 sayfasına bakıyor, "kapsam dışı" konuları bilmiyordu; üretim 8 belgenin
 * 12 sayfasına bakıyordu — iki ekran farklı biçim ve farklı dağılım görebiliyordu.
 */
export async function loadMockExamSetup(
  service: SupabaseClient,
  userId: string,
  prepId: string,
  topics: Array<{ id: string; label: string; source_refs: unknown }>,
  /** Çağıran zaten okuduysa (havuz yolu): ek round-trip yok. */
  known?: { syllabusText?: string; prefs?: unknown },
): Promise<{
  slots: MockTopicSlot[];
  syllabus: ReturnType<typeof parseExamFormatFromText>;
  syllabusText: string;
  official: OfficialExamFormat | null;
}> {
  const syllabusText = known?.syllabusText ?? (await loadSyllabusSnippet(service, userId, prepId));
  const syllabus = parseExamFormatFromText(syllabusText);
  const excluded = exclusionTitles(syllabusText);
  // Kayıtta ağırlık yoksa belgedeki "Yevmiye %35" (30 Ekim 2026, Paket I #4); kurulum ve üretim aynı yükleyiciyi okur.
  const textWeights = topicWeightsFromText(syllabusText, topics.map((t) => t.label));
  const slots: MockTopicSlot[] = topics.map((t) => {
    const slot = slotFromTopicRow({ id: t.id, label: t.label, sourceRefs: t.source_refs });
    slot.outOfScope = excluded.some((ex) => titlesAlign(ex, t.label));
    if (slot.weightPercent == null && textWeights.has(t.label)) slot.weightPercent = textWeights.get(t.label)!;
    return slot;
  });
  const official = await applyOfficialQuotas(service, prepId, slots, known && "prefs" in known ? { prefs: known.prefs } : undefined);
  return { slots, syllabus, syllabusText, official };
}

export type OfficialExamFormat = { total: number; summary: string };

/**
 * Resmî müfredattan kurulan hazırlık (1 Kasım 2026): konunun kotası kazanımlarının senaryo kotaları toplamıdır
 * (eski "kod metin" konu adları kazanım koduyla eşlenir). Kota hazırlıkta saklanmaz; her okumada kayıttan hesaplanır (kurulum = üretim).
 */
export async function applyOfficialQuotas(
  service: SupabaseClient,
  prepId: string,
  slots: MockTopicSlot[],
  known?: { prefs: unknown },
): Promise<OfficialExamFormat | null> {
  try {
    const prefs = known
      ? known.prefs
      : (await service.from("exam_preps").select("learning_preferences").eq("id", prepId).maybeSingle()).data?.learning_preferences;
    const ref = (prefs as { curriculum?: CurriculumRef } | null)?.curriculum;
    const map = topicMapForRef(ref);
    if (!map || !map.total) return null;
    let total = 0;
    for (const slot of slots) {
      const count = quotaForLabel(map, slot.topicLabel);
      slot.officialCount = count > 0 ? count : null;
      if (count > 0 && !slot.outOfScope) {
        total += count;
        if (slot.weightPercent == null) slot.weightPercent = count;
      }
    }
    if (!total) return null;
    const scenario = ref?.scenario === "karma" ? "Karma (senaryoların ortalaması)" : `Senaryo ${ref?.scenario}`;
    const exam = ref?.examKey === "d1y2" ? "1. Dönem 2. Ortak Yazılı" : "1. Dönem 1. Ortak Yazılı";
    return { total, summary: `MEB ${exam} · ${scenario} · ${total} soru` };
  } catch {
    return null;
  }
}

/**
 * Belgelerdeki çıkmış sorular (Paket J3 #11). Kurulum ekranı ve üretim aynı okumayı yapar; okuma düşerse boş liste
 * (ikiz sınav sunulmaz).
 */
export async function loadPastQuestions(service: SupabaseClient, prepId: string): Promise<PastQuestion[]> {
  try {
    // Hazırlığın bütün belgeleri, yalnız sahibinin (6 Kasım 2026). Önceki okuma canlıda olmayan
    // `exam_prep_source_documents` tablosuna bakıp yalnız ana belgeyi görüyordu: ayrı yüklenen
    // çıkmış sorular dosyası okunmuyor, İkiz Sınav seçeneği hiç çıkmıyordu.
    const ids = await loadPrepDocumentIds(service, prepId);
    if (!ids.length) return [];
    const { data: pages } = await service
      .from("document_pages")
      .select("text_content")
      .in("document_id", ids)
      .order("page_number")
      .limit(160);
    const text = (pages ?? []).map((p) => String(p.text_content ?? "")).join("\n").slice(0, 240_000);
    return detectPastQuestions(text);
  } catch {
    return [];
  }
}

/** Çıkmış soruların payı yalnız kayıtta ve belgede ağırlığı olmayan konulara yazılır. */
export function applyPastWeights(slots: MockTopicSlot[], past: PastQuestion[]): void {
  const weights = pastTopicWeights(
    past,
    slots.filter((slot) => !slot.outOfScope).map((slot) => slot.topicLabel),
  );
  for (const slot of slots) {
    if (slot.weightPercent == null && weights.has(slot.topicLabel)) slot.weightPercent = weights.get(slot.topicLabel)!;
  }
}

/** Açık uçlu yerler (kıyas ürününün kâğıdındaki yazma yeri) sözlü deneme motorundan gelir. */
const OPEN_TYPES = new Set<MockQuestionType>(["open", "short_answer"]);

type TopicGenInput = {
  service: SupabaseClient;
  userId: string;
  isPremium: boolean;
  prepTitle: string;
  documentId: string | null;
  topic: { topicId: string | null; topicLabel: string; count: number };
  slots: Array<{ type: MockQuestionType; points: number }>;
  allTopics: TopicRow[];
  chargeKey: string;
  /** Denemenin ayrılmış kredisi; konu üretimi kendi ayırmaz (bkz. createMockExam). */
  reservationId: string;
  modelIndex?: number;
  /** Kabul edilmiş kökler. Aynı olgu yeniden sorulmasın. */
  avoid?: string[];
  /**
   * Yeni kâğıt (3 Aralık 2026, kural D): bu hazırlığın önceki yazılı denemelerinin kökleri. Yazar ve doğrulayıcı
   * `ANTI_CLONE_RULE`'u aynen okur; kalıp kopyası soru elenir. Yoksa istem değişmez.
   */
  previousQuestions?: string[];
  /** Öğrencinin sınıfı/sınavı: 4 ya da 5 şık. Kâğıdın bütün soruları aynı sayıda (Paket A). */
  optionCount?: OptionCount;
  /** İkiz sınavda çıkmış soru tarzı (Paket J3 #11). */
  styleBrief?: string;
};

type DraftBase = Pick<MockExamQuestionDraft, "topicId" | "topicLabel" | "source" | "difficulty">;

/** Konunun kilit bilgisi ve alt başlığı, kota kadar ayrı noktaya bölünür. */
/**
 * Kâğıdın öbür konuları (29 Kasım 2026, canlı P1): aynı sayfayı paylaşan konular aynı kavramdan soru yazıyordu. Konu başına
 * üretim bu satırı okur; yazara kâğıttaki öbür konular ve "bu konunun soruları ayrı kavramları yoklar" kuralı söylenir.
 */
export function mockTopicScopeLine(topicLabel: string, allTopics: readonly string[]): string {
  const others = otherTopics(topicLabel, allTopics).slice(0, 16);
  const own = `Bu konunun soruları birbirinden AYRI kavramları yoklar; aynı formül, aynı sabit ya da aynı tanım bu denemede bir kez sorulur.`;
  if (!others.length) return own;
  return (
    `Kâğıtta şu konuların da ayrı soruları var: ${others.map((other) => `«${other}»`).join(", ")}. KAYNAK bloğunda onların ` +
    `kısımları da geçebilir: onların kavramını, formülünü ya da örneğini sorma; yalnız «${topicLabel.trim()}» konusunun kendi ` +
    `kavramlarından sor. ${own}`
  );
}

function coverageBlock(block: string, topicLabel: string, count: number): string {
  const points = topicCoveragePoints([{ text: block }], topicLabel);
  const assigned = assignExamCoverage([{ topicLabel, count }], new Map([[topicLabel, points]]));
  return coverageAsk(assigned.map((slot) => slot.point));
}

function readDraft(question: MockExamQuestionDraft): DeliveryItem {
  return {
    topicId: question.topicId,
    topicLabel: question.topicLabel,
    type: question.type,
    text: question.text,
    options: question.options,
    correctAnswers: question.correctAnswers,
    explanation: question.explanation,
    sourceLabel: question.source.label,
    modelAnswer: question.modelAnswer,
    // Aynı kavram/formül denemede bir kez (29 Kasım 2026).
    oneConcept: true,
  };
}

function buildDeliverySlots(blueprint: MockExamBlueprint, blocks: Map<string, string> | undefined): DeliverySlot[] {
  const allocation = blueprint.allocation.filter((row) => row.count > 0);
  const typedByTopic = spreadSlotTypes(
    allocation.map((row) => row.count),
    singleChoiceSlots(blueprint.slots),
    { type: "mcq" as MockQuestionType, points: 4 },
  );
  const points = new Map<string, ReturnType<typeof topicCoveragePoints>>();
  for (const row of allocation) {
    points.set(row.topicLabel, topicCoveragePoints([{ text: blocks?.get(row.topicLabel) ?? "" }], row.topicLabel));
  }
  const coverage = assignExamCoverage(
    allocation.map((row) => ({ topicLabel: row.topicLabel, count: row.count })),
    points,
  );
  const slots: DeliverySlot[] = [];
  let cursor = 0;
  for (const [rowIndex, row] of allocation.entries()) {
    for (const plan of typedByTopic[rowIndex] ?? []) {
      const point = coverage[cursor];
      cursor += 1;
      slots.push({
        topicId: row.topicId,
        topicLabel: row.topicLabel,
        type: plan.type,
        points: plan.points,
        point: point?.point ?? null,
        signature: point?.signature ?? "",
      });
    }
  }
  return slots;
}

export async function assembleMockExamQuestions(input: {
  service: SupabaseClient;
  userId: string;
  isPremium: boolean;
  prepTitle: string;
  documentId: string | null;
  topics: TopicRow[];
  blueprint: MockExamBlueprint;
  reservationId: string;
  chargeKey: string;
  prior?: MockExamQuestionDraft[];
  maxWaves?: number;
  onProgress?: (progress: MockExamProgress) => void;
  blocks?: Map<string, string>;
  /** Daha önce biten konular. Sayaç sıfırdan başlamasın. */
  initialTopics?: string[];
  modelIndexes?: Record<string, number>;
  signal?: AbortSignal;
  /** Konu biter bitmez. İstek düşse de bu sorular kalır. */
  onCheckpoint?: (snapshot: { items: MockExamQuestionDraft[]; topicsAttempted: string[]; wave?: number }) => Promise<void>;
  /** Günlük satırı. Soru metni yazılmaz. */
  examId?: string | null;
  /** Bu çağrıdan önce biten dalga. Parça parça istek bunu saklar. */
  wave?: number;
  /** Kâğıdın başladığı an. Duvar saati buna göre. */
  startedAt?: number;
  /** Zorlamalı doldurma daha önce denendi. */
  forced?: boolean;
  /** Yeni kâğıt (kural D): önceki yazılı denemelerin kökleri (`loadPreviousMockQuestions`); yoksa istem değişmez. */
  previousQuestions?: string[];
}): Promise<
  | {
      ok: true;
      questions: MockExamQuestionDraft[];
      planned: number;
      slots: DeliverySlot[];
      wave: number;
      topicsAttempted: string[];
      topicTotal: number;
      modelIndexes: Record<string, number>;
      forced: boolean;
    }
  | {
      ok: false;
      questions: MockExamQuestionDraft[];
      planned: number;
      slots: DeliverySlot[];
      wave: number;
      topicsAttempted: string[];
      topicTotal: number;
      modelIndexes: Record<string, number>;
      forced: boolean;
    }
> {
  const allocation = input.blueprint.allocation.filter((row) => row.count > 0);
  const slots = buildDeliverySlots(input.blueprint, input.blocks);
  const optionCount = await studentOptionCount(input.service, input.userId, input.prepTitle);
  const seeded = new Set(input.initialTopics ?? []);
  const tick = mockProgressCounter(allocation.length, input.onProgress, seeded.size);
  const reported = new Set(seeded);
  const progress = (label: string) => {
    if (reported.has(label)) return;
    reported.add(label);
    tick(label);
  };
  // Geçersiz eski taslaklar konunun kotasını doldurmasın. Eksik yerler
  // aynı rezervasyonla normal tamamlama döngüsünden yeniden istenir.
  const original = originalForPlan(input.blueprint);
  const prior = (input.prior ?? []).filter(mockDraftHasAnswerKey).filter(original);
  const bag = [...prior];
  let liveWave = input.wave ?? 0;
  let chain = Promise.resolve();
  const exclusive = (task: () => Promise<void>) => {
    const run = chain.then(task, task);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  const filled = await fillUntilDelivered({
    slots,
    prior,
    maxWaves: input.maxWaves ?? 4,
    followUpWaves: input.maxWaves === 1 ? MOCK_EXAM_WAVE_CAP : undefined,
    waveCap: MOCK_EXAM_WAVE_CAP,
    budgetMs: MOCK_EXAM_BUDGET_MS,
    startedAt: input.startedAt,
    forced: input.forced,
    initialWave: input.wave ?? 0,
    onWave: (report) => {
      liveWave = report.wave;
      logMockExamWave({ examId: input.examId ?? null, ...report });
      void input.onCheckpoint?.({ items: bag.slice(), topicsAttempted: [...reported], wave: report.wave });
    },
    parallelism: TOPIC_GENERATE_CONCURRENCY,
    signal: input.signal,
    modelIndexes: input.modelIndexes,
    generate: (request) => {
      if (input.signal?.aborted) return Promise.resolve([]);
      const row = { topicId: request.topicId, topicLabel: request.topicLabel, count: request.slots.length };
      const typed = request.slots.map((slot) => ({
        type: (request.relaxed ? "mcq" : slot.type) as MockQuestionType,
        points: slot.points ?? 4,
      }));
      return generateForTopic({
        service: input.service,
        userId: input.userId,
        isPremium: input.isPremium,
        prepTitle: input.prepTitle,
        documentId: input.documentId,
        topic: row,
        slots: typed.length ? typed : [{ type: "mcq", points: 4 }],
        allTopics: input.topics,
        chargeKey: input.chargeKey,
        reservationId: input.reservationId,
        modelIndex: request.modelIndex,
        avoid: request.avoid,
        ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
        optionCount,
        styleBrief: input.blueprint.pastStyle
          ? pastStyleBrief(pastSamplesFor(input.blueprint.pastStyle.questions, row.topicLabel))
          : undefined,
      })
        .then(items => items.filter(original))
        .then((produced) =>
          exclusive(async () => {
            bag.push(...produced);
            const topicsAttempted = reported.has(row.topicLabel) ? [...reported] : [...reported, row.topicLabel];
            await input.onCheckpoint?.({ items: bag.slice(), topicsAttempted, wave: liveWave });
          }).then(() => produced),
        )
        .finally(() => progress(row.topicLabel));
    },
    read: readDraft,
  });
  const planned = input.blueprint.questionCount;
  const meta = {
    planned,
    slots: filled.slots,
    wave: filled.completedWave,
    topicsAttempted: [...reported],
    topicTotal: allocation.length,
    modelIndexes: filled.modelIndexes,
    forced: filled.forced,
  };
  if (!filled.ok) {
    // Yalnız kapıdan geçmiş, kopya olmayan sorular sayılır: bozuk soru konunun kotasını dolu göstermesin.
    const have = new Map<string, number>();
    for (const { raw } of acceptedItems(slots, bag, readDraft)) {
      have.set(raw.topicLabel, (have.get(raw.topicLabel) ?? 0) + 1);
    }
    const missingTotal = allocation.reduce((sum, row) => sum + Math.max(0, row.count - (have.get(row.topicLabel) ?? 0)), 0);
    const targets = topUpTargets(allocation, have, missingTotal);
    if (targets.length) {
      const extra = (
        await Promise.all(
          targets.map((target) =>
            generateForTopic({
              service: input.service,
              userId: input.userId,
              isPremium: input.isPremium,
              prepTitle: input.prepTitle,
              documentId: input.documentId,
              topic: { topicId: target.row.topicId, topicLabel: target.row.topicLabel, count: target.missing },
              slots: Array.from({ length: target.missing }, () => ({ type: "mcq" as const, points: 4 })),
              allTopics: input.topics,
              chargeKey: input.chargeKey,
              reservationId: input.reservationId,
              modelIndex: 0,
              avoid: bag.map((item) => item.text),
              optionCount,
            }),
          ),
        )
      ).flat();
      bag.push(...extra.filter(original));
    }
    const recovered = publishReady(slots, bag, readDraft);
    if (recovered.ok) {
      return {
        ok: true,
        questions: recovered.items,
        ...meta,
        slots: recovered.slots,
        forced: true,
      };
    }
    return { ok: false, questions: bag.slice(), ...meta };
  }
  // Şık harfleri kâğıda yazılırken dengelenir (`mockQuestionRows` → `balanceExamDrafts`, 6 Kasım 2026).
  const questions = filled.items.map((question, index) => ({
    ...question,
    points: filled.slots[index]?.points ?? question.points,
  }));
  const gate = assertDeliverable(filled.slots, questions, readDraft);
  if (!gate.canPublish) {
    const again = publishReady(filled.slots, questions, readDraft);
    if (!again.ok) return { ok: false, questions: bag.slice(), ...meta };
    return {
      ok: true,
      questions: again.items.map((question, index) => ({
        ...question,
        points: again.slots[index]?.points ?? question.points,
      })),
      ...meta,
      slots: again.slots,
    };
  }
  return { ok: true, questions: gate.publishable, ...meta };
}

export async function persistMockExam(input: {
  reservationId?: string;
  service: SupabaseClient;
  userId: string;
  prepId: string;
  prepTitle: string;
  blueprint: MockExamBlueprint;
  questions: MockExamQuestionDraft[];
  slots: DeliverySlot[];
  scope?: "all" | "topics";
  topicIds?: string[];
}): Promise<{ ok: true; examId: string } | { ok: false }> {
  const gate = assertDeliverable(input.slots, input.questions, readDraft);
  if (!gate.canPublish || gate.publishable.length !== input.blueprint.questionCount) return { ok: false };
  const questions = gate.publishable;
  if (!questions.every(mockDraftHasAnswerKey) || !questions.every(originalForPlan(input.blueprint))) return { ok: false };
  // Kurulumun söylediği konu başı sayı (Paket A): toplam tutsa da konular kaydıysa kâğıt yazılmaz.
  if (!topicCountsMatch(input.blueprint.allocation, questions)) return { ok: false };
  const { data: exam, error: examError } = await input.service
    .from("practice_exams")
    .insert({
      user_id: input.userId,
      title: input.blueprint.pastStyle ? `${input.prepTitle} · ${TWIN_EXAM_SHORT_LABEL}` : `${input.prepTitle} · yazılı deneme`,
      duration_minutes: input.blueprint.durationMinutes,
      exam_prep_id: input.prepId,
      blueprint: { ...input.blueprint, slots: singleChoiceSlots(input.blueprint.slots),
        ...(input.reservationId ? { cpQuestionCharge: { policy: "equal-v1", reservationId: input.reservationId } } : {}) },
      scope: input.scope ?? "all",
      topic_ids: input.topicIds ?? null,
    })
    .select("id")
    .single();
  if (examError || !exam) return { ok: false };
  const inserted = await insertMockExamQuestions(input.service, exam.id as string, questions);
  if (!inserted) return { ok: false };
  return { ok: true, examId: exam.id as string };
}

/**
 * Kâğıdın kayıt satırları. Şıklar sınav düzeyinde dengelenir (6 Kasım 2026, Paket 2; önceki `rotateCorrectOptions`
 * yalnız harf payı %40'ı aşınca bir kaydırma yapıyordu): sıra kayda yazılır, notlama ve inceleme kayıttan okur.
 */
export function mockQuestionRows(examId: string, drafts: MockExamQuestionDraft[]) {
  // Faz 2 (madde 7.2): anahtarı geçerli olmayan soru kâğıda yazılmaz (`answer-key.ts`).
  const questions = balanceExamDrafts(keepAnswerKeyed(drafts, mockDraftHasAnswerKey, "mock_exam"));
  return questions.map((q, sort_order) => ({
    exam_id: examId,
    question_text: q.text,
    question_type: q.type,
    options: q.options.length ? q.options : null,
    correct_answer: q.correctAnswers[0] ?? null,
    correct_answers: q.correctAnswers,
    points: q.points,
    sort_order,
    topic_id: q.topicId,
    topic_label: q.topicLabel,
    explanation: q.explanation,
    option_why: q.optionWhy.length ? q.optionWhy : null,
    rubric: q.rubric.length ? q.rubric : null,
    model_answer: q.modelAnswer || null,
    source_document_id: q.source.documentId,
    source_page: q.source.page,
    source_label: q.source.label,
    difficulty: q.difficulty,
  }));
}

export async function insertMockExamQuestions(
  service: SupabaseClient,
  examId: string,
  questions: MockExamQuestionDraft[],
): Promise<boolean> {
  const rows = mockQuestionRows(examId, questions);
  if (!rows.length || rows.length !== questions.length) return false;
  const { error } = await service.from("practice_exam_questions").insert(rows);
  return !error;
}

/**
 * Bir konunun soruları: çoktan seçmeli yerler öğretmen test motorundan, açık uçlu yerler
 * öğretmen sözlü motorundan. Her öğeyi kendi denetçisi çözer; kod soruyu başka türe
 * çevirmez (17 Ekim 2026'ya kadar şıkları silip doğru/yanlış, sayısal, açık uçlu
 * yapıyordu — denetçinin çözdüğü soru öğrencinin gördüğü soru değildi).
 */
async function generateForTopic(input: TopicGenInput): Promise<MockExamQuestionDraft[]> {
  const ctx = await topicContext(
    input.service,
    input.userId,
    input.documentId,
    input.topic.topicLabel,
    input.allTopics,
  );
  const sourceLabel = sourceLabelFromBlock(ctx.block, ctx.documentName);
  // Analiz yalnız kapsamı yönlendirir. Sorunun dayanağı ve atfı doğrudan
  // sahibine ait sayfa metnidir. Belirsiz sürümde eski analiz eklenmez.
  const analysis = ctx.sourceDocumentId && ctx.block.trim()
    ? await loadTeacherAnalysis(input.service, ctx.sourceDocumentId)
    : null;
  const examPoints = analysis ? examPointsInSource(
    examPointsForTopic(analysis, input.topic.topicLabel, ctx.pagesByDocument?.[0]?.pages),
    ctx.block,
  ) : [];
  const base: DraftBase = {
    topicId: input.topic.topicId,
    topicLabel: input.topic.topicLabel,
    source: { documentId: ctx.sourceDocumentId, page: ctx.sourceDocumentId ? pageFromLabel(sourceLabel) : null, label: sourceLabel },
    difficulty: "medium",
  };
  const choiceSlots = input.slots.filter((slot) => !OPEN_TYPES.has(slot.type));
  const openSlots = input.slots.filter((slot) => OPEN_TYPES.has(slot.type));
  const [choice, open] = await Promise.all([
    choiceSlots.length ? choiceDrafts(input, ctx.block, choiceSlots, base, examPoints) : Promise.resolve([]),
    openSlots.length ? openDrafts(input, ctx.block, openSlots, base, examPoints) : Promise.resolve([]),
  ]);
  return [...choice, ...open];
}

async function choiceDrafts(
  input: TopicGenInput,
  block: string,
  slots: TopicGenInput["slots"],
  base: DraftBase,
  examPoints: string[],
): Promise<MockExamQuestionDraft[]> {
  const outcome = await generateExamQuiz({
    service: input.service,
    userId: input.userId,
    isPremium: input.isPremium,
    teachingV2: true,
    sourceExcerpt: block,
    requireSourceSupport: true,
    actionCode: "PRACTICE_EXAM_GENERATE",
    idempotencyKey: input.chargeKey,
    heldReservationId: input.reservationId,
    count: slots.length,
    optionCount: input.optionCount,
    // Öğrenci kurulum ekranında bekliyor: kısa düzeltme bütçesi (25 Ekim 2026).
    urgent: true,
    rephrase: true,
    model: modelForAttempt(input.modelIndex ?? 0),
    multi: false,
    topicLabel: input.topic.topicLabel,
    prepTitle: input.prepTitle,
    previousStems: input.avoid,
    ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
    userPrompt: [
      `Sınav: ${input.prepTitle}.`,
      examPointsBlock(examPoints, "quiz"),
      `Konu: ${input.topic.topicLabel}.`,
      `Tam ${slots.length} çoktan seçmeli soru yaz; yalnız bu konudan.`,
      "Sınav disiplini: ipucu yok, doğru cevabı soru metnine koyma.",
      "Her sorunun yalnız bir doğru seçeneği olsun (multi false). Kök tek seçim istesin. Örnekler çok cevaplı olsa bile bu kural değişmez.",
      "Her çeldiriciyi kökün koşullarında ayrı ayrı sınayıp neden elendiğini optionWhy içinde açıkla. İki şık da savunulabiliyorsa soruyu yeniden yaz.",
      "Her soruda explanation ve optionWhy zorunlu.",
      "Soru doğru kalsın ve yalnız bu konudan olsun. Cümleyi aynen kopyalamak zorunda değilsin; aynı noktayı başka bağlamda, başka sayıyla ya da başka açıdan sorabilirsin. Yanlış olgu yazma.",
      "Aynı olguyu, aynı cevabı ya da aynı kökü ikinci kez sorma. Sıradaki soru farklı bir alt başlık ya da açı olsun.",
      coverageBlock(block, input.topic.topicLabel, slots.length),
      mockTopicScopeLine(input.topic.topicLabel, input.allTopics.map((topic) => topic.label)),
      input.styleBrief ?? "",
      avoidListBlock("KABUL EDİLMİŞ SORULAR (bununla örtüşen olgu, kavram, formül, cevap ya da kök yazma):", input.avoid ?? []),
    ]
      .filter(Boolean)
      .join("\n"),
  });
  if (!outcome.ok) return [];

  const drafts: MockExamQuestionDraft[] = [];
  for (const q of outcome.questions) {
    if (drafts.length >= slots.length) break;
    const slot = slots[drafts.length] ?? slots[0];
    if (q.multi || q.voided || q.text.trim().length < 8 || q.correct.length !== 1) continue;
    const draft: MockExamQuestionDraft = {
      ...base,
      text: q.text,
      examReview: q.examReview,
      type: "mcq",
      options: q.options.map((option) => option.trim()),
      correctAnswers: q.correct.map((answer) => answer.trim()),
      points: slot.points,
      explanation: q.explanation ?? "",
      optionWhy: q.optionWhy ?? [],
      rubric: [],
      modelAnswer: "",
    };
    if (mockDraftHasAnswerKey(draft)) drafts.push(draft);
  }
  return drafts;
}

async function openDrafts(
  input: TopicGenInput,
  block: string,
  slots: TopicGenInput["slots"],
  base: DraftBase,
  examPoints: string[],
): Promise<MockExamQuestionDraft[]> {
  const run = await runWithTeacherModel(input.service, {
    userId: input.userId,
    actionCode: "PRACTICE_EXAM_GENERATE",
    idempotencyKey: input.chargeKey,
    heldReservationId: input.reservationId,
    label: "teacher_exam_open",
    topic: input.topic.topicLabel,
    work: async (ask, started) => {
      const loop = await teacherOralLoop(
        ask,
        {
          topicLabel: input.topic.topicLabel,
          prepTitle: input.prepTitle,
          mode: "document",
          pages: [],
          sourceBlock: block,
          examPoints,
          examPointsUse: "oral",
          brief: [
            "Yazılı deneme: öğrenci cevabı birkaç cümleyle kâğıda ya da uygulamaya yazacak.",
            "Soru doğru kalsın ve bu konuda kalsın. Cümleyi aynen kopyalamak zorunda değilsin; aynı noktayı başka bağlamda, başka sayıyla ya da başka açıdan sorabilirsin.",
            "Aynı olguyu, aynı cevabı ya da aynı kökü ikinci kez sorma. Sıradaki soru farklı bir alt başlık ya da açı olsun.",
            coverageBlock(block, input.topic.topicLabel, slots.length),
            mockTopicScopeLine(input.topic.topicLabel, input.allTopics.map((topic) => topic.label)),
            input.styleBrief ?? "",
            avoidListBlock("KABUL EDİLMİŞ SORULAR (bununla örtüşen olgu, kavram, formül, cevap ya da kök yazma):", input.avoid ?? []),
          ]
            .filter(Boolean)
            .join("\n"),
          count: slots.length,
          urgent: true,
          ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
        },
        started,
      );
      return loop.items.length
        ? { ok: true as const, result: loop.items, log: { kept: loop.items.length, rejected: loop.rejected.length } }
        : { ok: false as const, reasons: loop.rejected.map((row) => row.problems[0] ?? "sorun") };
    },
  });
  if (!run.ok) return [];
  return run.result.slice(0, slots.length).map((item, index) => {
    const slot = slots[index] ?? slots[0];
    return {
      ...base,
      text: polishMockCopy(item.prompt),
      type: slot.type,
      options: [],
      correctAnswers: [],
      points: slot.points,
      explanation: polishMockCopy(item.modelAnswer),
      optionWhy: [],
      rubric: rubricFromPoints(item.expectedPoints, slot.points),
      modelAnswer: polishMockCopy(item.modelAnswer),
    };
  });
}

/**
 * Eksik soru kotası dolmamış konuda tamamlanır. Kotası dolmuş konuya soru eklenmez.
 * Duyurulan dağılım böylece üretimde korunur (P2-7).
 */
export function topUpTargets<R extends { topicLabel: string; count: number }>(
  allocation: R[],
  have: Map<string, number>,
  missingTotal: number,
): { row: R; missing: number }[] {
  const got = (row: R) => have.get(row.topicLabel) ?? 0;
  const short = allocation
    .map((row, index) => ({ row, index, deficit: row.count - got(row) }))
    .filter((item) => item.row.count > 0 && item.deficit > 0)
    .sort((a, b) => b.deficit - a.deficit || a.index - b.index);
  const counts = new Map<R, number>();
  let left = missingTotal;
  for (const item of short) {
    if (left <= 0) break;
    const take = Math.min(item.deficit, left);
    counts.set(item.row, take);
    left -= take;
  }
  return [...counts].map(([row, missing]) => ({ row, missing }));
}

/** Beklenen noktalar rubriğe: puan noktalara tam sayı olarak bölünür, artan ilk noktalara. */
export function rubricFromPoints(points: string[], total: number): { criterion: string; points: number }[] {
  const list = points.map((point) => point.trim()).filter(Boolean).slice(0, Math.max(1, total));
  if (!list.length) return [{ criterion: "Ana nokta", points: total }];
  const each = Math.floor(total / list.length);
  const extra = total - each * list.length;
  return list.map((criterion, index) => ({ criterion, points: each + (index < extra ? 1 : 0) }));
}

async function topicContext(
  service: SupabaseClient,
  userId: string,
  documentId: string | null,
  topicLabel: string,
  topics: TopicRow[],
) {
  const row = topics.find((t) => t.label === topicLabel);
  const refs = parseTopicSourceRefs(row?.source_refs);
  // Konu açıkça bir sürüme bağlıysa eski ana belgeyi aynı sayfa
  // numarası veya konu başlığıyla adaylar arasına yeniden katma.
  const linked = [...new Set(refs.map(r => r.documentId))];
  const docIds = linked.length ? linked : documentId ? [documentId] : [];
  const selected = docIds[0] ?? null;
  const ref = refs.find(r => r.documentId === selected) ?? refs[0];
  const span = await loadTopicSpanContext(service, userId, docIds, topicLabel, {
    preferredNodeId: ref?.nodeId ?? null,
  });
  const ctx = span?.block
    ? span
    : await loadMergedTopicContext(service, userId, topicLabel, {
        documentId: selected,
        pageNumbers: ref?.pages,
        allowSearch: Boolean(selected),
        onlySelectedDocument: true,
      });
  const scoped = scopeTopicBlock(ctx, topicLabel, topics.map((topic) => topic.label));
  const page = pageFromLabel(sourceLabelFromBlock(scoped.block, scoped.documentName));
  const loaded = scoped.pagesByDocument?.filter(d => docIds.includes(d.documentId) && (page == null || d.pages.includes(page)));
  const sourceDocumentId = loaded
    ? loaded.length === 1 ? loaded[0].documentId : null
    : scoped.block.trim() ? selected : null;
  return { ...scoped, sourceDocumentId };
}

/**
 * Konunun kaynak bloğu konunun bölümüne iner (29 Kasım 2026, canlı P1; sözlüdeki yöntem): öbür konunun başlığından sonraki
 * kısım çıkar. Daraltma metnin çoğunu götürecekse blok olduğu gibi kalır (`narrowPagesToTopic`).
 */
export function scopeTopicBlock<T extends { block: string }>(ctx: T, topicLabel: string, siblings: readonly string[]): T {
  if (!ctx.block.trim()) return ctx;
  const narrowed = narrowPagesToTopic([{ page: 0, text: ctx.block }], topicLabel, siblings);
  const text = narrowed.pages[0]?.text;
  return narrowed.narrowed && text?.trim() ? { ...ctx, block: text } : ctx;
}

async function loadSyllabusSnippet(
  service: SupabaseClient,
  userId: string,
  prepId: string,
): Promise<string> {
  try {
    const ids = (await loadPrepDocumentIds(service, prepId)).slice(0, 8);
    if (!ids.length) return "";
    const { data: pages } = await service
      .from("document_pages")
      .select("text_content")
      .in("document_id", ids)
      .order("page_number")
      .limit(12);
    return (pages ?? [])
      .map((p) => String(p.text_content ?? ""))
      .join("\n")
      .slice(0, 12000);
  } catch {
    return "";
  }
}

/**
 * Kapsam dışı başlıklar: müfredat, konu haritası ve kurulum aynı okuyucuyu kullanır (Paket I, 30 Ekim 2026);
 * eskiden burada ayrı bir kalıp vardı ve "finalde yok" gibi ders notu cümlelerini tanımıyordu.
 */
function exclusionTitles(text: string): string[] {
  const out = exclusionPhrases(text).map((phrase) => phrase.slice(0, 120));
  // "X kapsam dışı / sınavda yok / hariç" satırının eski okuması da kalır (satırın ortasındaki "hariç").
  for (const line of text.split(/\n+/)) {
    if (!/kapsam\s*dışı|sınavda\s*yok|hariç/i.test(line)) continue;
    const cut = line.split(/kapsam\s*dışı|sınavda\s*yok|hariç/i)[0] ?? "";
    const title = cut.replace(/^[\s•\-*]+/, "").replace(/[.:;\-–—]+$/g, "").trim();
    if (title.length >= 4 && !out.includes(title.slice(0, 120))) out.push(title.slice(0, 120));
  }
  return out;
}

function titlesAlign(a: string, b: string): boolean {
  const left = fold(a);
  const right = fold(b);
  return left.includes(right) || right.includes(left);
}

function sourceLabelFromBlock(block: string, documentName: string | null): string {
  const m = block.match(/\[([^\]]+)\]\s*([^:\n]+)/);
  if (m) return polishMockCopy(`${m[2].trim()} · ${m[1].trim()}`);
  if (documentName?.trim()) return polishMockCopy(documentName.trim());
  return polishMockCopy("Yüklenen materyal");
}

function pageFromLabel(label: string): number | null {
  const m = label.match(/(?:^|·\s*)s\.?\s*(\d+)\b/i);
  return m ? Number(m[1]) : null;
}

function fold(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}
