import { examTermsHint } from "@/lib/learning/exam-terms";
/** Konu testi ve tuzak testi (zayıf nokta): öğretmen test motoru. */
import "server-only";
import { loadOfficialOutcome } from "@/lib/curriculum/prep-outcome";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { corePageRun } from "@/lib/learning/core-pages";
import { runTeacherQuiz } from "@/lib/learning/teacher-quiz-run";
import { quizDifficulty } from "@/lib/learning/teacher-quiz";
import { lessonBackbone } from "@/lib/learning/lesson-backbone";
import { loadPreviousItems } from "@/lib/learning/previous-items";
import { practiceCoverage, practiceVariantFromTitle } from "@/lib/learning/practice-coverage";
import { recordLessonGenerationFailure } from "@/lib/learning/lesson-generation-failures";
import { sessionSignalsPrompt } from "@/lib/learning/session-signals";
import { teachingActivityForKind } from "@/lib/learning/teaching-standards";
import { quizOpenStagesLog } from "@/lib/learning/quiz-delivery";
import { NodeGenerationError, actionForKind } from "./shared";
import { prepTopicScopeLine, prepTopicVocabulary } from "@/lib/documents/generation-context";
import { excludedSiblingBoundaryBlock, siblingsOutsideBoundary } from "@/lib/learning/sibling-topics";
import { ALL_TOPICS_LABEL } from "@/lib/learning/prep-wide-target";
import { narrowPagesToTopic } from "@/lib/learning/topic-section";
import { topicCorePages, withSupport, type LessonCore } from "./teacher-pages";
import type { NodePayloadInput } from "./generate";
import { withStationContext } from "@/lib/learning/station-context";

/**
 * Öğretmen test motoru (2 Ekim 2026): temiz çekirdek sayfalar → tek öğretmen
 * istemi → soruları bağımsız çözen denetim → sorunlu sorunun modelce
 * düzeltilmesi. Kod soru metnine bir şey eklemez; yeterli soru çıkmazsa
 * kredi iade, test gösterilmez.
 */

export async function teacherQuizPayload(
  input: NodePayloadInput,
  activity: ReturnType<typeof teachingActivityForKind>,
  /** null: belgesiz hazırlık; sorular konunun yerleşik bilgisinden. */
  coreIn: LessonCore | null,
  count: number,
) {
  const startedAt = input.requestStartedAt ?? Date.now();
  // Kaynak araması yedeği (Faz 1-A §3.3): arama boş/düşmüş ve konunun sayfası da bulunamamışsa (belge var, sayfa yok)
  // çekirdek boştur; test o zaman konunun kayıtlı dersinden / ünite özetinden yazılır. Sayfası bulunan konu yedeğe düşmez.
  const fallbackBlock = input.sourceFallback && (!coreIn || !coreIn.pages.length) ? input.sourceBlock.trim() : "";
  const core = fallbackBlock ? null : coreIn;
  // Konu yalıtımı (6 Kasım 2026): yalnız tek konulu konu testi; tuzak testi (gaps) hazırlık geneli olabilir.
  const siblingsEarly =
    core && input.kind === "quiz" && input.prepId && input.topicLabel !== ALL_TOPICS_LABEL
      ? prepTopicVocabulary(input.service, input.prepId).catch(() => [] as { label: string; subtopics: string[] }[])
      : Promise.resolve([] as { label: string; subtopics: string[] }[]);
  const edges = core ? await documentRunningHeaders(input.service, core.documentId) : [];
  const clean = core
    ? await ensureCleanPages(input.service, {
        userId: input.userId,
        documentId: core.documentId,
        // Pencere konunun kendi başlığından başlar (29 Kasım 2026, `topicCorePages`).
        pages:
          input.topicLabel !== ALL_TOPICS_LABEL
            ? await topicCorePages(input.service, core.documentId, core.pages, input.topicLabel)
            : corePageRun(core.pages),
        edges,
      })
    : [];
  // Tekrar yasağı ve test dilimi (25 Ekim 2026, canlı test P1-2): önceki kökler yazara yasak listesi,
  // konu testinin varyantı konunun alt başlıklarından başka bir dilim.
  // Etkinlikler arası (30 Ekim 2026, Paket I #8): önerme, kart, sözlü sorusu ve yoklanan bölüm de listede; bu
  // konunun öğeleri önce.
  const previousStems =
    input.prepId && input.userId
      ? await loadPreviousItems(input.service, {
          userId: input.userId,
          prepId: input.prepId,
          kind: "quiz",
          excludeNodeId: input.nodeId ?? null,
          topic: input.topicLabel,
          topicId: input.topicId ?? null,
        })
      : [];
  const vocabulary = await siblingsEarly;
  const siblings = vocabulary.map((entry) => entry.label);
  const scoped = narrowPagesToTopic<{ page: number; text: string; label?: string }>(withSupport(clean, core), input.topicLabel, siblings, {
    supportVocabulary: vocabulary,
  });
  // Kardeş ünite sınırı (19 Kasım 2026, Faz 1-A §1): aynı kaynak sayfalarını paylaşan üniteler katı blokta; kapsam
  // satırı yalnız öbürlerini sayar.
  const excluded = core ? (input.excludedSiblingTopics ?? []) : [];
  const scopeLine = [
    prepTopicScopeLine(input.topicLabel, siblingsOutsideBoundary(siblings, excluded)),
    excludedSiblingBoundaryBlock(input.topicLabel, excluded),
  ]
    .filter(Boolean)
    .join("\n");
  // Testin dilimi konunun kendi (daraltılmış) sayfalarından; yardımcı sayfalar omurgaya girmez.
  const ownPages = scoped.pages.filter((page) => !page.label);
  const variant = input.sessionMeta?.practiceVariant ?? practiceVariantFromTitle(input.nodeTitle);
  const coverage =
    input.kind === "quiz"
      ? practiceCoverage(variant, lessonBackbone(ownPages, { topicLabel: input.topicLabel, runningHeaders: edges }))
      : undefined;
  // Yedek kaynaklı test belgeli kipte yazılır (genel bilgiyle doldurma yok).
  const outcome = await runTeacherQuiz(input.service, {
    mode: core || fallbackBlock ? "document" : "topic",
    ...(fallbackBlock ? { sourceBlock: fallbackBlock } : {}),
    focus: input.kind === "gaps" ? "gaps" : "practice",
    previousStems,
    // "Yeni Sorularla Üret" (kural D): konunun eski setleri yazara ve doğrulayıcıya kuralla gider.
    ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
    ...(coverage ? { coverage } : {}),
    userId: input.userId,
    // Önden yazım (T-2 ve Aşama 5): motor kredi ayırmaz; kredi öğrenci açınca düşer, kullanım önden yazım koduyla yazılır.
    ...(input.prefetched === true ? { charge: false } : {}),
    actionCode: actionForKind(input.kind),
    idempotencyKey: input.idempotencyKey ?? `quiz:${input.prepId ?? "x"}:${input.topicLabel}:${Date.now()}`,
    topicLabel: input.topicLabel,
    prepTitle: input.prepTitle,
    pages: scoped.pages,
    ...(scopeLine ? { brief: scopeLine } : {}),
    count,
    learnerLine: withStationContext(
      [sessionSignalsPrompt(input.familiarity, input.mood), examTermsHint(input.learningPreferences)].filter(Boolean).join("\n"),
      input.stationContext,
    ),
    ...(input.stationContext ? { delimitSource: true } : {}),
    examPoints: input.examPoints,
    runningHeaders: edges,
    officialOutcome: await loadOfficialOutcome(input.service, input.prepId, input.topicLabel),
    difficulty: quizDifficulty(input.requestedDifficulty),
    // Kaynak düzeltmesi (Faz 1-A §2.1): yalnız belgeli testte.
    ...(core && input.sourceCorrection ? { sourceCorrection: input.sourceCorrection } : {}),
    // Tek doğru şık garantisi (19 Kasım 2026, Faz 1-A §3.1): konu testinin bütün soruları tek seçimli; çok cevaplı
    // soru kipi kapalı (17 Ekim 2026'daki "son soru çok cevaplı" kuralı kalktı). Kayıt öncesi kapı `enforceSingleChoice`.
    multi: false,
    // Yoldaki konu testinin kuralları ve dersi (20 Ekim 2026); tuzak testi (gaps) bugünkü gibi.
    scope: input.kind === "quiz" ? "topic_test" : undefined,
    lesson: input.kind === "quiz" ? (input.lessonQuiz ?? undefined) : undefined,
    // Öğrenci bekliyor: pedagojik ince ayar turu yok (önceden yazım bütün turları koşar).
    urgent: true,
    startedAt,
    onPlayable:
      input.kind === "quiz" && input.onLessonPublish
        ? (questions) => {
            if (!questions.length) return;
            void input.onLessonPublish?.({
              type: "quiz",
              questions: questions.slice(0, count),
              promised: count,
              teachingStandard: activity,
              engine: "teacher",
            });
          }
        : undefined,
  });
  if (outcome.ok) {
    console.info(
      "quiz_open_stages",
      quizOpenStagesLog({
        topic: input.topicLabel,
        kind: input.kind,
        stages: outcome.stages,
        kept: outcome.questions.length,
        streamed: Boolean(input.kind === "quiz" && input.onLessonPublish),
      }),
    );
  }
  if (!outcome.ok) throw new NodeGenerationError(outcome.status, outcome.error, outcome.reasons, outcome.credit ?? {});
  // Pedagojik sorunu düzelmeden geri konan soru: test öğrenciye gider, neden yönetimde görünsün.
  if (outcome.softKept) {
    await recordLessonGenerationFailure(input.service, {
      userId: input.userId,
      prepId: input.prepId ?? null,
      topicId: input.topicId ?? null,
      topicLabel: input.topicLabel,
      kind: "quiz",
      stage: "set",
      reason: "pedagogy_salvaged",
      reasons: [`${outcome.softKept} soru düzelmeden geri kondu`, ...(outcome.salvaged ?? [])],
    });
  }
  return { type: "quiz", questions: outcome.questions, teachingStandard: activity, engine: "teacher" };
}
