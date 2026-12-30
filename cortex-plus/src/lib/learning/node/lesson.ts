import { examTermsHint } from "@/lib/learning/exam-terms";
/** Ders: öğretmen ders motoru, bölüm omurgası ve sıradaki konular. */
import "server-only";
import { after } from "next/server";
import { studentOptionCount } from "@/lib/learning/student-pedagogy";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { unitLessonPages } from "@/lib/learning/core-pages";
import { runTeacherLesson, type PublishedLesson } from "@/lib/learning/teacher-lesson-run";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordLessonGenerationFailure } from "@/lib/learning/lesson-generation-failures";
import { sessionSignalsPrompt } from "@/lib/learning/session-signals";
import { loadStudentMemory, studentMemoryBlock } from "@/lib/learning/student-memory";
import { teachingActivityForKind } from "@/lib/learning/teaching-standards";
import { sectionHeadings } from "@/lib/documents/topic-title";
import { upcomingTopicsAfter } from "@/lib/learning/lesson-grounding";
import { examPointsInSource } from "@/lib/learning/exam-points";
import { findFormulaTypos } from "@/lib/learning/formula-typos";
import { mergeNoteWarnings } from "@/lib/learning/note-rule-check";
import { checkNoteRulesAndCorrection } from "@/lib/learning/note-rule-check-run";
import {
  correctionsAsNoteWarnings,
  settleWithin,
  SOURCE_CORRECTION_WAIT_MS,
  type SourceCorrectionWarning,
} from "@/lib/learning/source-correction";
import { loadOfficialOutcome } from "@/lib/curriculum/prep-outcome";
import { prepTopicVocabulary } from "@/lib/documents/generation-context";
import { poolSourceText } from "@/lib/content-pool/serve";
import { ALL_TOPICS_LABEL } from "@/lib/learning/prep-wide-target";
import { narrowPagesToTopic } from "@/lib/learning/topic-section";
import { resolveLessonSubtopicScope } from "@/lib/learning/lesson-subtopics";
import { APPROVED_FACTS_CHARS } from "@/lib/learning/teacher-lesson";
import { NodeGenerationError, actionForKind, awaitLoggedWrite } from "./shared";
import { guardLessonForCorrection } from "@/lib/learning/lesson-correction-guard";
import { saveTopicLesson } from "./lesson-store";
import { topicCorePages, withSupport, type LessonCore } from "./teacher-pages";
import type { NodePayloadInput } from "./generate";
import { stationContextViolations, withStationContext } from "@/lib/learning/station-context";
import { stationText } from "@/lib/learning/spine/teaching-memory";

/**
 * Dersin bölüm omurgası: kaynağın o sayfalardaki kendi alt başlıkları.
 *
 * Okunamazsa boş dönüyor ve bölümleri model seçmeye devam ediyor —
 * omurga bir iyileştirme, üretimin ön koşulu değil.
 */
export async function loadSectionBackbone(
  service: SupabaseClient,
  input: { documentId: string | null; pageNumbers: number[] | undefined },
): Promise<string[]> {
  if (!input.documentId || !input.pageNumbers?.length) return [];
  const { data } = await service
    .from("document_pages")
    .select("page_number, headings")
    .eq("document_id", input.documentId)
    .in("page_number", input.pageNumbers)
    .order("page_number", { ascending: true });
  if (!data?.length) return [];
  return sectionHeadings(
    data.map((page) => ({ headings: (page.headings as string[]) ?? [] })),
  );
}

/** Konu sırasında bu başlıktan sonrakiler. Eşleşme yoksa null; son konuysa boş dizi. */
export async function loadUpcomingTopicTitles(
  service: SupabaseClient,
  prepId: string,
  currentLabel: string,
): Promise<string[] | null> {
  const { data, error } = await service
    .from("exam_prep_topics")
    .select("label, sort_order")
    .eq("exam_prep_id", prepId)
    .order("sort_order");
  if (error || !data) return null;
  return upcomingTopicsAfter(
    currentLabel,
    data.map((row) => String(row.label ?? "")),
  );
}

/**
 * Öğretmen motoru (2 Ekim 2026): temiz sayfalar → tek öğretmen istemi →
 * belgeyle eşleme → modelin düzeltmesi. Kod ders metnine bir şey eklemez.
 * Kredi motorun içinde ayrılır ve sonuçlanır.
 */
export async function teacherLessonPayload(
  input: NodePayloadInput,
  activity: ReturnType<typeof teachingActivityForKind>,
  /** null: belgesiz hazırlık; ders doğruluk kuralıyla yazılır. */
  core: LessonCore | null,
) {
  const startedAt = Date.now();
  // Öğrenme hafızası (5 Kasım 2026): bu öğrencinin kayıtlı özeti, sayfa hazırlığına paralel okunur; istemde
  // `ÖĞRENCİ:` satırına eklenir. Yalnız öğrencinin kendi dersi — ortak havuz içeriğine (content-pool) girmez.
  const memoryEarly = loadStudentMemory(input.service, input.userId);
  // Hazırlığın öbür konuları (belgeli, tek konulu ders) ve belgesiz derste konunun doğrulanmış havuz anlatımı; ikisi de
  // yalnız okuma, model çağrısı yok. Okunamazsa boş: ders bugünkü gibi yazılır.
  const siblingsEarly =
    core && input.prepId && input.topicLabel !== ALL_TOPICS_LABEL
      ? prepTopicVocabulary(input.service, input.prepId).catch(() => [] as { label: string; subtopics: string[] }[])
      : null;
  const approvedEarly = core
    ? Promise.resolve("")
    : poolSourceText(input.service, {
        prefs: input.learningPreferences,
        topicLabels: [input.topicLabel],
        maxChars: APPROVED_FACTS_CHARS,
      }).catch(() => "");
  // Ana ünite dersi (Faz 10): alt başlıkların dağınık sayfaları kesilmez; tek konulu ders bugünkü gibi en uzun ardışık dizi.
  const unitLessonEarly = Boolean(input.sessionMeta?.lessonSubtopics?.length || input.unitSubtopics?.unit?.length);
  const edges = core ? await documentRunningHeaders(input.service, core.documentId) : [];
  const headersMs = Date.now() - startedAt;
  const clean = core
    ? await ensureCleanPages(input.service, {
        userId: input.userId,
        documentId: core.documentId,
        // Tek konulu derste pencere konunun kendi başlığından başlar (29 Kasım 2026, `topicCorePages`).
        pages: unitLessonEarly
          ? unitLessonPages(core.pages)
          : await topicCorePages(input.service, core.documentId, core.pages, input.topicLabel),
        edges,
      })
    : [];
  // Motor öncesi: sayfa kenarı satırları + temiz sayfa (model temizliği gerekirse burada ödenir).
  console.info("lesson_pre_timing", {
    headersMs,
    cleanMs: Date.now() - startedAt - headersMs,
    pages: clean.length,
    cleanedByModelNow: clean.filter((item) => item.cleaned).length,
  });
  // Konu yalıtımı (6 Kasım 2026): aynı sayfayı paylaşan öbür konuların bölümleri kaynaktan çıkar, yazar kapsam satırını okur.
  const prepVocabulary = await (siblingsEarly ?? Promise.resolve([] as { label: string; subtopics: string[] }[]));
  const prepSiblings = prepVocabulary.map((entry) => entry.label);
  // Ünite dersi (20 Kasım 2026, ürün sahibinin kararı): ders ünitenin alt konularının hepsini öğretir (bölünmüş ünitede
  // yalnız bu derse düşenleri). Öbür ünitelerin alt konuları kapsam satırına ve daraltmaya kardeş olarak, ünitenin öbür
  // derslerinin alt konuları dışarıda tutulacak ad olarak girer. Alt konu yoksa hepsi boş: ders bugünkü gibi.
  const unitScope = resolveLessonSubtopicScope({
    lessonSubtopics: input.sessionMeta?.lessonSubtopics,
    unitSubtopics: input.unitSubtopics?.unit,
    otherUnitSubtopics: input.unitSubtopics?.others,
  });
  const unitLesson = unitScope.subtopics.length > 0;
  const siblings = unitLesson ? [...prepSiblings, ...unitScope.otherUnits] : prepSiblings;
  if (unitLesson) {
    console.info("lesson_subtopic_scope", {
      topic: input.topicLabel.slice(0, 80),
      subtopics: unitScope.subtopics.length,
      excluded: unitScope.excluded.length,
      otherUnits: unitScope.otherUnits.length,
      split: Boolean(input.sessionMeta?.lessonSubtopics?.length),
    });
  }
  const narrowSiblings = unitLesson ? [...siblings, ...unitScope.excluded] : siblings;
  // Yardımcı sayfaların daraltması öbür konuların alt başlık adlarını da okur (29 Kasım 2026).
  const narrowOptions = unitLesson
    ? { selfNames: unitScope.subtopics, supportVocabulary: prepVocabulary }
    : { supportVocabulary: prepVocabulary };
  const scoped = narrowPagesToTopic<{ page: number; text: string; label?: string }>(withSupport(clean, core), input.topicLabel, narrowSiblings, narrowOptions);
  if (scoped.narrowed) console.info("lesson_topic_scope", { topic: input.topicLabel.slice(0, 80), dropped: scoped.dropped.slice(0, 6) });
  const lessonPages = scoped.pages;
  // Akıllı hoca uyarısı (31 Ekim 2026, Paket J3 #13): notta yanlış yazılmış evrensel formül. Yalnız belgeli derste;
  // dersin temiz sayfaları ve ham kaynak bloğu (temizlik bir yazımı sessizce düzeltmiş olabilir). Model çağrısı yok.
  const noteText = [...lessonPages.map((page) => page.text), input.sourceBlock ?? ""].join("\n");
  const noteWarnings = core ? findFormulaTypos(noteText) : [];
  const warned = noteWarnings.length ? { noteWarnings } : {};
  // Genel katman (Paket J denetimi #13): katalog yalnız bilinen formülleri tanır; her derste çalışan modelli denetim
  // ders yazımıyla PARALEL koşar, dersi bekletmez. Yayın anına yetişirse kutuya eklenir, yetişmezse kayda girer.
  // Kaynak düzeltme uyarısı (19 Kasım 2026, Faz 1-A §2.1): aynı denetim çağrısında; açık bilimsel hata varsa 1. adımda
  // kart, kavram denetimi doğrusunu (verifiedTruth) kullanır, kayıtlı ünite uyarıyı taşır (test, kart, D/Y okur).
  let modelWarnings: typeof noteWarnings = [];
  // "Farklı anlat" ve yeniden yazım: konunun kayıtlı uyarısı yazara baştan gider; denetim yenisini bulursa o geçer.
  let sourceCorrection: SourceCorrectionWarning | null = core ? (input.sourceCorrection ?? null) : null;
  const modelCheck = core
    ? checkNoteRulesAndCorrection(input.service, input.userId, noteText).then((found) => {
        modelWarnings = found.warnings;
        sourceCorrection = found.correction ?? sourceCorrection;
        return found.warnings;
      })
    : Promise.resolve([] as typeof noteWarnings);
  const warnedNow = () => {
    const merged = mergeNoteWarnings(noteWarnings, modelWarnings);
    return {
      ...(merged.length ? { noteWarnings: merged } : {}),
      ...(sourceCorrection ? { sourceCorrectionWarning: sourceCorrection } : {}),
    };
  };
  // Faz 1-A §2.1 (canlı bulgu, 19 Kasım 2026): yazar düzeltmeyi baştan okusun diye denetim sınırlı süre beklenir.
  // Gelmezse yazım bugünkü gibi başlar; geç uyarı `lateNoteWarnings` ile kavram denetimine gider.
  if (core) {
    const waitStarted = Date.now();
    await settleWithin(modelCheck, SOURCE_CORRECTION_WAIT_MS);
    console.info("lesson_source_correction_wait", { ms: Date.now() - waitStarted, correction: Boolean(sourceCorrection) });
  }
  const outcome = await runTeacherLesson(input.service, {
    mode: core ? "document" : "topic",
    userId: input.userId,
    actionCode: actionForKind(input.kind),
    idempotencyKey: input.idempotencyKey ?? `lesson:${input.prepId ?? "x"}:${input.topicLabel}:${Date.now()}`,
    // Kavram birimli konuda ders birimi anlatır: "Hukukun Temel Kavramları: Hükümsüzlüğün dereceleri".
    topicLabel: input.sessionMeta?.unitTitle ? `${input.topicLabel}: ${input.sessionMeta.unitTitle}` : input.topicLabel,
    prepTitle: input.prepTitle,
    pages: lessonPages,
    // Ders içi sorunun şık sayısı testle aynı kuraldan (29 Ekim 2026): ortaokul/LGS 4, lise ve üstü 5.
    optionCount: await studentOptionCount(input.service, input.userId, input.prepTitle),
    upcomingTopics: Array.isArray(input.upcomingTopics) ? input.upcomingTopics : [],
    // A4 (bayrak prep_station_context): bağlam paketi öğrenci satırının sonuna; köprü cümlesi önceki konu alanına.
    learnerLine: withStationContext(
      [sessionSignalsPrompt(input.familiarity, input.mood), examTermsHint(input.learningPreferences), studentMemoryBlock(await memoryEarly, { topicLabel: input.topicLabel })]
        .filter(Boolean)
        .join("\n"),
      input.stationContext,
    ),
    ...(input.stationContext?.bridgeIn ? { previousTopic: input.stationContext.bridgeIn } : {}),
    ...(input.stationContext ? { delimitSource: true } : {}),
    // K5 Ekspres mod (bayrak express_mode): yaklaşık 5 dakikalık kısa ders; yalnız true iken alan yazılır.
    ...(input.express ? { express: true } : {}),

    ...(input.alternativeOf ? { alternativeOf: input.alternativeOf } : {}),
    // "Farklı Anlat" (kural D): önceki derslerin soruları ve kavramları; ders içi sorular kalıbı tekrar etmez.
    ...(input.previousQuestions?.length ? { previousQuestions: input.previousQuestions } : {}),
    // Belgeli derste yalnız dersin kaynağında geçen maddeler: başka belgenin maddesi "kaynakta yok" turu açıyordu.
    examPoints: core ? examPointsInSource(input.examPoints, lessonPages.map((page) => page.text).join("\n")) : input.examPoints,
    runningHeaders: edges,
    ...(siblings.length ? { siblingTopics: siblings } : {}),
    // Ünitenin zorunlu planı ve bu dersin dışında kalan alt konuları; yalnız ünite dersinde (yoksa alan yok).
    // K5 Ekspres kısa derste zorunlu alt konu planı yok (her alt konuya ekran istemez); kapalıyken bugünkü gibi.
    ...(unitLesson && !input.express ? { subtopics: unitScope.subtopics } : {}),
    ...(unitScope.excluded.length ? { excludedSubtopics: unitScope.excluded } : {}),
    // Kardeş ünite sınırı (Faz 1-A §1): aynı kaynak sayfalarını paylaşan üniteler; yalnız belgeli derste.
    ...(core && input.excludedSiblingTopics?.length ? { excludedSiblingTopics: input.excludedSiblingTopics } : {}),
    ...(sourceCorrection ? { sourceCorrection } : {}),
    ...((await approvedEarly) ? { approvedFacts: await approvedEarly } : {}),
    officialOutcome: await loadOfficialOutcome(input.service, input.prepId, input.topicLabel),
    ...warned,
    // Modelli denetim yazımdan sonra bitse de kavram denetimi standart kurala çevirir.
    lateNoteWarnings: () => [
      ...mergeNoteWarnings(noteWarnings, modelWarnings),
      ...correctionsAsNoteWarnings(sourceCorrection),
    ],
    startedAt,
    // Hızlı işlem yalnız öğrencinin açtığı soğuk derste (kimin alacağına `fastAllowedFor` karar verir).
    // Önceden yazım ve ısınma normal işlemde (23 Ekim 2026, ürün sahibinin kararı): ısınma açılmayan
    // derste de ödeniyordu ve hızlı işlem iki kat fiyat; kartlarda geçen süre yazıma yine kazandırılır.
    // İstisna (30 Ekim 2026, tam yetkiyle): yeni kurulan hazırlığın İLK dersi. Öğrenci kurulumdan hemen sonra
    // açıyor; canlıda normal işlemdeki yazım yetişmedi, ilk ekran 24,5 sn bekledi. Hızlı işlemi yine
    // `fastAllowedFor` verir (yalnız Plus/Sigma ve kurucu); ücretsizde değişiklik yok.
    fast: true,
    onFirstToken: input.onFirstToken,
    ...(input.charge === false ? { charge: false } : {}),
    onPublish: input.onLessonPublish
      ? (published: PublishedLesson) =>
          input.onLessonPublish!({
            type: "lesson",
            lesson: published.lesson,
            title: published.lesson.title,
            teachingStandard: activity,
            qualityReport: null,
            refunded: false,
            engine: "teacher",
            // Giriş kartı planı: henüz yayımlanmamış kavramların yalnız adları.
            upcoming: published.upcoming,
            // Sayacın paydası: yazarın ekran planı (28 Ekim 2026).
            ...(published.plannedScreens ? { plannedScreens: published.plannedScreens } : {}),
            // Stream-first: denetim ön yayımlanan ilk ekranı düzelttiyse ekran sakin bir notla güncellenir.
            ...(published.previewCorrected ? { previewCorrected: true } : {}),
            // İlk ekranın anlatımı gösteriliyor, sorusu hazırlanıyor (5 Aralık 2026): ekran "Devam et" yerine bekler.
            ...(published.previewPending ? { previewPending: true } : {}),
            // Ana yazım bitti: istemci sona "yazıyor" kartı koymaz (ekler arkada sürer).
            ...(published.writingDone ? { writingDone: true } : {}),
            // Ekranın çizdiği uyarı kutusu; ders metnine girmez.
            ...warnedNow(),
          })
      : undefined,
  });
  // Okunamayan taslak (17 Ekim 2026: 486 jetonluk bir cevap 40 sn yedi, nedeni hiçbir yerde
  // yoktu). Ders yeniden yazıldıysa da kayda geçer.
  if (outcome.draftNote) {
    await recordLessonGenerationFailure(input.service, {
      userId: input.userId,
      prepId: input.prepId ?? null,
      topicId: input.topicId ?? null,
      topicLabel: input.topicLabel,
      kind: "lesson",
      stage: "draft",
      reason: "draft_unreadable",
      reasons: [outcome.draftNote.slice(0, 400)],
    });
  }
  if (!outcome.ok) throw new NodeGenerationError(outcome.status, outcome.error, outcome.reasons, outcome.credit ?? {});
  // A4 yumuşak denetimi: bağlam paketine aykırılık yalnız sayılır, ders durmaz (bayrak kapalıyken paket yok, satır yazılmaz).
  if (input.stationContext) {
    const violations = stationContextViolations(stationText(outcome.lesson), input.stationContext);
    if (violations.earlyTerms.length || violations.redefined.length) {
      console.info("teacher_lesson_context_flags", {
        prepId: input.prepId ?? null,
        unitKey: input.stationContext.unitKey,
        opening: input.stationContext.opening,
        earlyTerms: violations.earlyTerms.slice(0, 10),
        redefined: violations.redefined.slice(0, 10),
      });
    }
  }
  if (outcome.dropped.length) {
    await recordLessonGenerationFailure(input.service, {
      userId: input.userId,
      prepId: input.prepId ?? null,
      topicId: input.topicId ?? null,
      topicLabel: input.topicLabel,
      kind: "lesson",
      stage: "concept",
      reason: "concept_dropped",
      reasons: outcome.dropped.map((concept) => `düzelmeyen kavram atıldı: ${concept}`.slice(0, 200)),
    });
  }
  // Düzeltme turu açan ders yavaş (16 Ekim 2026: ~4,5 dk). Nedeni yönetim "Ders hataları"nda
  // görünsün; ölçmeden kural değiştirmeyelim. Ders öğrenciye gider, bu yalnız kayıt.
  if (outcome.fixTriggers.length) {
    await recordLessonGenerationFailure(input.service, {
      userId: input.userId,
      prepId: input.prepId ?? null,
      topicId: input.topicId ?? null,
      topicLabel: input.topicLabel,
      kind: "lesson",
      stage: "fix_rounds",
      reason: "slow_generation",
      reasons: [
        `${Math.round(outcome.ms / 1000)} sn · ${outcome.calls} çağrı · ${outcome.fixTriggers.length} tur`,
        ...outcome.fixTriggers.flatMap((issues, round) =>
          issues.slice(0, 4).map((issue) => `tur ${round + 1} · ${issue.where}: ${issue.problem}`.slice(0, 200)),
        ),
      ],
    });
  }
  const checked = await modelCheck.then(warnedNow);
  // Ünite şeması (Faz 1-A §2.1): uyarı dersin kendisinde de durur; kayıt (content_json) onu taşır.
  // Geç gelen düzeltme (yazım bittikten sonra) de bekçiden geçer; ekranlar yayımlandığı için ekran sayısı değişmez.
  const lesson = checked.sourceCorrectionWarning
    ? guardLessonForCorrection(
        { ...outcome.lesson, sourceCorrectionWarning: checked.sourceCorrectionWarning },
        checked.sourceCorrectionWarning,
        { keepScreens: true },
      ).lesson
    : outcome.lesson;
  // Ders kalitesi örneği (23 Ekim 2026): denetçinin öğretim puanları, ek model çağrısı olmadan. Yanıtı beklemez;
  // yazım düşerse ders sürer (6 Kasım 2026'dan beri hata günlüğe iner).
  if (outcome.teachingScores?.length) {
    const scores = outcome.teachingScores;
    after(async () => {
      // Kalite örneği isteğe bağlı: düşerse ders sürer, hata günlüğe iner (6 Kasım 2026).
      await awaitLoggedWrite(
        "node_lesson_quality_sample_failed",
        { prepId: input.prepId ?? null },
        input.service.from("lesson_quality_samples").insert({
          source: "verifier",
          user_id: input.userId,
          exam_prep_id: input.prepId ?? null,
          topic_label: input.topicLabel.slice(0, 200),
          scores: { parts: scores },
          total: Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10,
          note: outcome.dropped.length ? `atılan kavram: ${outcome.dropped.length}` : null,
        }),
      );
    });
  }
  const payload = {
    type: "lesson",
    lesson,
    title: lesson.title,
    teachingStandard: activity,
    qualityReport: null,
    refunded: false,
    engine: "teacher",
    // Denetim çoktan bitmiş olur (15 sn tavan, ders yazımı daha uzun); yine de beklenir ki kayıt eksik kalmasın.
    ...checked,
  };
  // Ders konuya kaydedilir (konu testi ve podcast onu okur).
  if (input.prepId && input.topicId) {
    await saveTopicLesson(input.service, { prepId: input.prepId, topicId: input.topicId, payload });
  }
  return payload;
}
