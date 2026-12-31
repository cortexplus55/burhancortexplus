import { parseTutorStyle, tutorStylePromptLabel } from "@/lib/learning/tutor-style";
/**
 * Açılışın kaynağı: hazırlığın belgeleri, öğretmen analizi, konunun kendi sayfaları (öğretmen motorları), sözlü
 * "Tüm sınav" dengeli kaynağı, podcast korpusu. Belgeli hazırlıkta boş kaynak üretime gitmez.
 */
import "server-only";
import { REWRITE_SUMMARY_CHARS, rewriteBasisFrom } from "@/lib/learning/rewrite-lead";
import { errorResponse } from "@/lib/api/guards";
import { EMPTY_SOURCE_CONTEXT, loadPageSourceAcrossDocuments, loadPageSourceContext, loadSourceContext, pagesMarkedInSource, widenSourcePages } from "@/lib/learning/source-context";
import { enrichLessonSource, resolveLessonSource, type SourceTrace, type SourceUnavailableReason } from "@/lib/learning/lesson-source-resolver";
import { allowedPrepDocumentIds } from "@/lib/learning/topic-source-refs";
import { mainSessionSource } from "@/lib/learning/topic-consolidation";
import { unitRowDocumentSources } from "@/lib/learning/unit-topic-row";
import { recordLessonGenerationFailure } from "@/lib/learning/lesson-generation-failures";
import { prepSourceDocumentIds, resolvePrepSourceMode, shouldSearchSources } from "@/lib/learning/prep-source";
import { loadPodcastCorpus, mergePodcastSource } from "@/lib/learning/podcast-episode";
import { loadPrepDocumentIds, loadTopicTeaching } from "@/lib/documents/teacher-analysis-run";
import type { TeachingPriority } from "@/lib/learning/teacher-brain";
import { TEACHER_PAGE_KINDS } from "@/lib/learning/node/shared";
import { lessonSourceFallback, sourceFallbackAllowed, type SourceFallbackKind } from "@/lib/learning/source-fallback";
import { loadTopicLesson } from "@/lib/learning/node/lesson-store";
import { loadOralAllSource } from "@/lib/learning/node/oral";
import { poolLessonBodies, poolSliceForTopic, poolSourceText } from "@/lib/content-pool/serve";
import { oralDraftsFromPool } from "@/lib/content-pool/oral-from-pool";
import { poolLessonText } from "@/lib/content-pool/lesson-text";
import type { OralQuestionDraft } from "@/lib/learning/oral-exam";
import { oralPoolLabelsFrom } from "@/lib/content-pool/oral-pool-labels";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { UnitSubtopics } from "@/lib/learning/lesson-subtopics";
import type { NodeContext } from "./context";
import type { StartLocals } from "./start-types";

export async function resolveStartSource(context: NodeContext, state: Pick<StartLocals, "sessionMeta" | "topic" | "topicDocumentId" | "topicNodeId" | "topicSourceRefs" | "topicLabel" | "topicWiden" | "voiceSession">) {
  const { userId, service, parsed, prepId, teachingV2, prep, kind, oralCount, oralTopicIds, oralMultiTopic, difficulty } = context;
  const { sessionMeta, topic, topicDocumentId, topicNodeId, topicSourceRefs, topicLabel, topicWiden, voiceSession } = state;
  // Ders öğrencinin kendi kaynağından üretilsin. Hazırlığa bağlı bir belge
  // varsa yalnızca onun içinde, yoksa kullanıcının tüm belgelerinde aranıyor.
  //
  // document_id ayrı okunuyor: kolon migration ile geliyor ve ana select'e
  // eklenseydi, kod migration'dan önce dağıtıldığında her düğüm 404 verirdi.
  const { data: prepSource, error: sourceLookupError } = await service
    .from("exam_preps")
    .select("document_id, source_document_ids")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();

  if (sourceLookupError || !prepSource) {
    await recordLessonGenerationFailure(service, {
      userId,
      prepId,
      topicId: topic?.id ?? null,
      topicLabel,
      kind,
      stage: "source",
      reason: "no_prep_documents",
      reasons: ["prep_lookup_failed"],
    });
    return errorResponse(503, "source_unavailable", {
      reason: "no_prep_documents",
      refunded: false,
    });
  }

  const prepDocs = teachingV2 ? await loadPrepDocumentIds(service, prepId) : [];
  // Ana ünite oturumu (Faz 10): ders düğümü kendi grubunun belge başına sayfalarını taşır; öbür adımlar (test, kart,
  // podcast …) ünitenin bugünkü kaynağını satırdan okur (materyal eklenince genişler, yeniden hedeflenen adım yeni
  // konusunu okur). Çekirdek belge en çok sayfası olan belge, öbür belgelerin sayfaları yardımcı kaynak
  // (`unitSupportRefs`). Yalnız hazırlığın belgeleri; geniş kapsamlı sözlüde ("Tüm sınav") yok.
  const allowedDocs = allowedPrepDocumentIds({
    primaryDocumentId: prepSource.document_id as string | null,
    sourceDocumentIds: prepSource.source_document_ids,
    extraDocumentIds: [topicDocumentId, ...prepDocs],
  });
  const unitSession = teachingV2 && !topicWiden && !voiceSession && Boolean(sessionMeta?.unitSources?.length);
  const unitSources = unitSession
    ? (kind === "lesson" ? (sessionMeta?.unitSources ?? []) : unitRowDocumentSources({ source_refs: topicSourceRefs })).filter(
        (ref) => allowedDocs.has(ref.documentId),
      )
    : [];
  const unitMain = mainSessionSource(unitSources);
  const unitSupportRefs = unitMain ? unitSources.filter((ref) => ref !== unitMain) : [];
  const sessionCorePages = unitMain ? unitMain.pages : (sessionMeta?.sourcePages ?? []);
  if (unitMain) prepSource.document_id = unitMain.documentId;
  else if (topicDocumentId) prepSource.document_id = topicDocumentId;
  const boundDocument = !voiceSession && !topicWiden ? unitMain?.documentId ?? topicDocumentId : null;
  if (teachingV2 && prepSource.document_id && !prepDocs.includes(prepSource.document_id as string)) {
    return errorResponse(503, "source_unavailable", { reason: "no_prep_documents", refunded: false });
  }
  const teachingPlan = teachingV2
    ? await loadTopicTeaching(
        service,
        prepSource.document_id
          ? [prepSource.document_id as string, ...prepDocs]
          : prepDocs,
        topicLabel,
        sessionCorePages,
        boundDocument,
      )
    : {
        brief: "",
        priority: null as TeachingPriority | null,
        checklist: [],
        depth: { difficulty: "hard" as const, maxDraftAttempts: 2 as const, quizItems: 5, line: "" },
        examPoints: [] as string[],
      };

  let sourceBoundaryMode: "documents_only" | "allow_supporting" | null = null;
  if (teachingV2 && prepSource.document_id) {
    const { data: doc } = await service
      .from("documents")
      .select("source_boundary_mode")
      .eq("id", prepSource.document_id)
      .eq("user_id", userId)
      .maybeSingle();
    sourceBoundaryMode =
      (doc?.source_boundary_mode as "documents_only" | "allow_supporting" | null) ??
      "documents_only";
  }
  // Belge seçili değilse kaynak araması yapılmaz. Eskiden `sourceBoundaryMode
  // ?? "documents_only"` ile filtresiz arama yapılıyordu: öğrencinin ilgisiz
  // belgesinden gelen bir parça derse "yalnızca buna dayan" diye giriyordu.
  const sourceMode = resolvePrepSourceMode({
    documentId: prepSource.document_id,
    documentBoundary: sourceBoundaryMode,
  });

  let source;
  let sourceTrace: SourceTrace | null = null;
  // Öğretmen motoru: dersin belgesi ve konunun kendi sayfaları.
  let lessonCoreDocumentId: string | null = null;
  let lessonCorePages: number[] = [];
  // Belgesiz hazırlık dersi: öğretmen motoru doğruluk kuralıyla yazar.
  let lessonTopicOnly = false;
  // Sözlü "Tüm sınav": soru i → konu (K1..KN boyunca eşit aralık).
  let oralAllPlan: string[] = [];
  // Hazırlığa bağlı belge yok (havuz / konudan hazırlık): sözlü kaynağı havuz anlatımından.
  let noPrepDocuments = false;
  // Belgesiz havuz sözlüsü: doğrulanmış bölümlerden anında sorular (boşsa bugünkü üretim).
  let oralPoolDrafts: OralQuestionDraft[] = [];
  // Kaynak araması yedeği (19 Kasım 2026, Faz 1-A §3.3): Kolay / Orta konu testinde arama boşsa ya da düştüyse test
  // konunun kayıtlı dersinden (lesson_context), yoksa ünite özetinden (unit_summary) yazılır.
  let sourceFallback: SourceFallbackKind | null = null;
  // Ünite dersinin alt konuları (20 Kasım 2026): ders çözücüsü okur; alt konu yoksa null, ders bugünkü gibi.
  let unitSubtopics: UnitSubtopics | null = null;
  const fallbackWanted = teachingV2 && !voiceSession && sourceFallbackAllowed(kind, difficulty);
  const applyLessonFallback = async (reason: SourceUnavailableReason): Promise<boolean> => {
    if (!fallbackWanted || !topic?.id) return false;
    const lesson = await loadTopicLesson(service, topic.id).catch(() => null);
    const fallback = lessonSourceFallback(lesson);
    if (!fallback) return false;
    sourceFallback = fallback.kind;
    source = { ...EMPTY_SOURCE_CONTEXT, block: fallback.block, documentName: fallback.documentName };
    console.info("node_source_fallback", { kind, topic: topicLabel.slice(0, 80), reason, fallback: fallback.kind });
    return true;
  };
  try {
    const mappedPages = topicWiden ? undefined : sessionMeta?.sourcePages;
    const pageDocumentIds = [
      topicDocumentId,
      prepSource.document_id as string | null,
      ...prepDocs,
    ].filter(id => !boundDocument || id === boundDocument);
    const sourceQuery = `${prep.title ?? ""} ${topicLabel} ${sessionMeta?.objective ?? ""}`.trim();

    /*
      Belgesiz hazırlık ("Belgem yok, konudan çalışayım"). Çözücü belge
      listesi boşken her zaman "no_prep_documents" dönüyor; ders bu yüzden
      HİÇ üretilmiyordu (29 Eylül 2026, canlıda "Bu hazırlığa bağlı okunabilir
      belge bulunamadı"). Oysa aşağıdaki üretim çağrısı bu hâli bekliyor:
      kaynak şartı kapalı, yerine konu çiti (topicFence) veriliyor — tanışma
      testi ve eski ders ucu da aynı yoldan çalışıyor. Belgesiz derste
      kaynak aranmaz (prep-source.ts), boş bağlamla konu çitine geçilir.
    */
    const hasPrepDocuments =
      Boolean(topicDocumentId) ||
      prepDocs.length > 0 ||
      prepSourceDocumentIds({
        documentId: prepSource.document_id as string | null,
        sourceDocumentIds: prepSource.source_document_ids as string[] | null,
      }).length > 0;
    noPrepDocuments = !hasPrepDocuments;
    const topicOnlyLesson =
      kind === "lesson" && teachingV2 && !voiceSession && sourceMode === "topic_only" && !hasPrepDocuments;

    if (topicOnlyLesson) {
      lessonTopicOnly = true;
      source = EMPTY_SOURCE_CONTEXT;
    } else if (kind === "lesson" && teachingV2 && !voiceSession) {
      lessonCoreDocumentId =
        unitMain?.documentId ?? topicDocumentId ?? (prepSource.document_id as string | null) ?? prepDocs[0] ?? null;
      // Ders: birleşik çözücü. Sonraki adım önceki kaynağı silemez.
      const resolved = await resolveLessonSource(service, {
        userId,
        prepId,
        topicId: topic?.id ?? null,
        topicLabel,
        sessionMeta,
        prepDocs,
        primaryDocumentId: (prepSource.document_id as string | null) ?? null,
        topicDocumentId,
        topicNodeId,
        sourceRefs: topicSourceRefs,
        sourceDocumentIds: prepSource.source_document_ids,
        sourceBoundaryMode,
        query: sourceQuery,
      });
      sourceTrace = resolved.trace;
      unitSubtopics = resolved.unitSubtopics ?? null;
      // Öğretmen motoru dersi yalnız konunun kendi sayfalarından yazar;
      // aşağıdaki zenginleştirmenin belgenin başka yerlerinden eklediği
      // parçalar (KPSS dersi s.5'ten s.28'e dağılmıştı) motora gitmez.
      lessonCorePages = unitMain
        ? [...unitMain.pages]
        : !topicWiden && sessionMeta?.sourcePages?.length
          ? sessionMeta.sourcePages
          : pagesMarkedInSource(resolved.context?.block ?? "");
      if (resolved.unavailable) {
        console.error("node_source_unavailable", {
          kind,
          requestId: parsed.data.clientRequestId ?? null,
          topic: topicLabel,
          reason: resolved.unavailable,
          trace: resolved.trace,
        });
        await recordLessonGenerationFailure(service, {
          userId,
          prepId,
          topicId: topic?.id ?? null,
          topicLabel,
          kind,
          stage: "source",
          reason: resolved.unavailable,
          reasons: resolved.trace.steps
            .filter((step) => !step.ok)
            .map((step) => `${step.step}:${step.detail ?? "fail"}`)
            .slice(0, 8),
          sourceTrace: resolved.trace,
        });
        return errorResponse(503, "source_unavailable", {
          reason: resolved.unavailable,
          refunded: false,
        });
      }
      // Zenginleştirme ölümcül değil — related parçalar eklenir (#118, sayfa yolu dahil).
      source = shouldSearchSources(sourceMode)
        ? await enrichLessonSource(
            service,
            userId,
            resolved.context,
            sourceQuery,
            prepDocs,
          )
        : resolved.context;
    } else if (
      kind === "oral" &&
      (parsed.data.oralScope === "all" || oralMultiTopic) &&
      !voiceSession &&
      hasPrepDocuments
    ) {
      // Birden çok konu seçildiyse (30 Ekim 2026) "Tüm sınav"ın dengeli kaynağı yalnız o konulardan.
      const balanced = await loadOralAllSource(service, {
        userId,
        prepId,
        count: oralCount ?? 5,
        fallbackDocumentIds: pageDocumentIds,
        sourceBoundaryMode,
        onlyTopicIds: oralMultiTopic ? oralTopicIds : null,
      });
      oralAllPlan = balanced.plan;
      source = balanced.source.block.trim()
        ? balanced.source
        : await loadSourceContext(service, userId, sourceQuery, {
            documentId: prepSource?.document_id ?? null,
            sourceBoundaryMode: teachingV2 ? sourceBoundaryMode : null,
            limit: 12,
          });
    } else {
      let pageSource =
        teachingV2 && !voiceSession
          ? await loadPageSourceAcrossDocuments(
              service,
              userId,
              pageDocumentIds,
              mappedPages,
              { sourceBoundaryMode, topicLabel, mode: "strict" },
            )
          : EMPTY_SOURCE_CONTEXT;
      if (
        teachingV2 &&
        !voiceSession &&
        prepSource.document_id &&
        mappedPages?.length &&
        pageSource.block.trim()
      ) {
        const widened = await widenSourcePages(
          service,
          prepSource.document_id as string,
          topicLabel,
          mappedPages,
          pageSource.block,
        );
        if (widened.some((page) => !mappedPages.includes(page))) {
          pageSource = await loadPageSourceContext(
            service,
            userId,
            prepSource.document_id,
            widened,
            { sourceBoundaryMode, topicLabel },
          );
        }
      }
      source = pageSource.block
        ? pageSource
        : voiceSession || !shouldSearchSources(sourceMode)
          ? EMPTY_SOURCE_CONTEXT
          : await loadSourceContext(
              service,
              userId,
              sourceQuery,
              {
                documentId: prepSource?.document_id ?? null,
                sourceBoundaryMode: teachingV2 ? sourceMode : null,
              },
            );
    }
  } catch (error) {
    const reason: SourceUnavailableReason = "search_error";
    if (await applyLessonFallback(reason)) {
      console.warn("node_source_search_failed_fallback", {
        cause: error instanceof Error ? error.message.slice(0, 120) : "unknown",
      });
    } else {
      console.error("node_source_unavailable", {
        kind,
        requestId: parsed.data.clientRequestId ?? null,
        topic: topicLabel,
        reason,
        trace: sourceTrace,
      });
      await recordLessonGenerationFailure(service, {
        userId,
        prepId,
        topicId: topic?.id ?? null,
        topicLabel,
        kind,
        stage: "source",
        reason,
        reasons: ["exception"],
        sourceTrace: sourceTrace ?? undefined,
      });
      return errorResponse(503, "source_unavailable", {
        reason,
        refunded: false,
      });
    }
  }
  if (!source) source = EMPTY_SOURCE_CONTEXT;

  // Öğretmen test motoru: konu testi de konunun kendi sayfalarından yazılır;
  // belgesiz hazırlıkta konunun yerleşik bilgisinden.
  if (TEACHER_PAGE_KINDS.has(kind) && teachingV2 && !voiceSession && !lessonCoreDocumentId) {
    const documentId =
      unitMain?.documentId ?? topicDocumentId ?? (prepSource.document_id as string | null) ?? prepDocs[0] ?? null;
    if (documentId) {
      lessonCoreDocumentId = documentId;
      if (unitMain) {
        lessonCorePages = [...unitMain.pages];
      } else if (!topicWiden && sessionMeta?.sourcePages?.length) {
        lessonCorePages = sessionMeta.sourcePages;
      } else {
        // Sayfa listesi yoksa dersin çözücüsü: test ve podcast dersle aynı
        // sayfalardan yazılsın (KPSS test düğümlerinde sourcePages boştu).
        const resolved = await resolveLessonSource(service, {
          userId,
          prepId,
          topicId: topic?.id ?? null,
          topicLabel,
          sessionMeta,
          prepDocs,
          primaryDocumentId: (prepSource.document_id as string | null) ?? null,
          topicDocumentId,
          topicNodeId,
          sourceRefs: topicSourceRefs,
          sourceDocumentIds: prepSource.source_document_ids,
          sourceBoundaryMode,
          query: `${prep.title ?? ""} ${topicLabel} ${sessionMeta?.objective ?? ""}`.trim(),
        }).catch(() => null);
        const lessonPages = pagesMarkedInSource(resolved?.context?.block ?? "");
        lessonCorePages = lessonPages.length ? lessonPages : pagesMarkedInSource(source.block);
      }
    } else if (sourceMode === "topic_only") {
      lessonTopicOnly = true;
    }
  }

  // Belgesiz hazırlıkta sözlü sınav (3 Kasım 2026, canlı: "Bu konu belgelerinde eşleşmedi"): kaynak boş kalıyor,
  // üretim `lesson_core_missing` ile düşüyordu. Havuz hazırlığında konunun doğrulanmış anlatımı kaynak olur (model
  // çağrısı ve paylaşımlı üretim yok); havuz yoksa konunun yerleşik bilgisiyle (öğretmen motorunun konu kipi).
  // Belgeli hazırlık bu yola girmez.
  if (kind === "oral" && !voiceSession && noPrepDocuments && !prepSource.document_id && !source.block.trim()) {
    const labels = await oralPoolTopicLabels(service, {
      prepId,
      topicLabel,
      all: parsed.data.oralScope === "all",
      topicIds: oralMultiTopic ? oralTopicIds : null,
      count: oralCount ?? 5,
    });
    // Tek okuma (t260u): aynı doğrulanmış gövdeler hem kaynak metni hem anında sözlü soruları olur.
    const bodies = await poolLessonBodies(service, { prefs: prep.learning_preferences, topicLabels: labels }).catch(() => []);
    oralPoolDrafts = oralDraftsFromPool(bodies, oralCount ?? 5);
    const budget = Math.max(2_000, Math.floor(14_000 / Math.max(1, bodies.length)));
    const text = bodies.map((body) => poolLessonText(body, body.title, budget)).join("\n\n");
    if (text.trim()) {
      source = { ...source, block: text, documentName: "Doğrulanmış konu anlatımı" };
    } else if (sourceMode === "topic_only") {
      lessonTopicOnly = true;
    }
  }

  // Belgesiz hazırlıkta "Farklı anlat" (3 Kasım 2026): ünitenin kazanımları + havuzdaki doğrulanmış anlatım derse
  // "farklı anlat" girdisi olur (okuma yalnız; havuz üretimi ve paylaşımlı harcama yok). Belgeli hazırlık bu yola girmez.
  let alternativeOf = "";
  if (kind === "lesson" && parsed.data.rewrite === true && !voiceSession && noPrepDocuments && !prepSource.document_id && topicLabel) {
    alternativeOf = await rewriteBasisText(service, prep.learning_preferences, topicLabel, userId).catch(() => "");
  }

  // Podcast, sayfa kaynağı duruyorsa hazırlıktaki diğer belgelere de bakar.
  // Sayfa listesi okunamadıysa buraya gelinmez; o durumda arama yedeği yok.
  let podcastSyllabus = "";
  if (kind === "podcast" && teachingV2 && !voiceSession && source.block.trim()) {
    const corpus = await loadPodcastCorpus(service, userId, prepId, topicLabel);
    podcastSyllabus = corpus.syllabus;
    source = { ...source, block: mergePodcastSource(source.block, corpus.excerpts) };
  }

  // v2 + bound document: empty source must fail closed (no silent general-knowledge fill).
  // İstisna (Faz 1-A §3.3): Kolay / Orta konu testinde boş arama konunun kayıtlı dersine düşer.
  if (
    teachingV2 &&
    !voiceSession &&
    prepSource.document_id &&
    !source.block.trim() &&
    !(await applyLessonFallback("search_no_match"))
  ) {
    const reason: SourceUnavailableReason = "search_no_match";
    console.error("node_source_unavailable", {
      kind,
      requestId: parsed.data.clientRequestId ?? null,
      topic: topicLabel,
      reason,
      trace: sourceTrace,
    });
    await recordLessonGenerationFailure(service, {
      userId,
      prepId,
      topicId: topic?.id ?? null,
      topicLabel,
      kind,
      stage: "source",
      reason,
      reasons: ["empty_block"],
      sourceTrace: sourceTrace ?? undefined,
    });
    return errorResponse(503, "source_unavailable", {
      reason,
      refunded: false,
    });
  }
  return { prepSource, prepDocs, teachingPlan, sourceBoundaryMode, sourceMode, source, sourceTrace, lessonCoreDocumentId, lessonCorePages, lessonTopicOnly, oralAllPlan, podcastSyllabus, alternativeOf, oralPoolDrafts, sourceFallback: sourceFallback as SourceFallbackKind | null, unitSubtopics: unitSubtopics as UnitSubtopics | null, unitSupportRefs };
}

/** Kaynak aşamasının erken yanıt dışındaki dönüşü. */
export type StartSource = Exclude<Awaited<ReturnType<typeof resolveStartSource>>, Response>;

/** Sözlünün havuz konuları: seçilen konular, "Tüm sınav"da eşit aralıkla konular, yoksa düğümün konusu. */
async function oralPoolTopicLabels(
  service: SupabaseClient,
  input: { prepId: string; topicLabel: string; all: boolean; topicIds: readonly string[] | null | undefined; count: number },
): Promise<string[]> {
  if (!input.all && !input.topicIds?.length) return [input.topicLabel];
  const { data } = await service
    .from("exam_prep_topics")
    .select("id, label")
    .eq("exam_prep_id", input.prepId)
    .order("sort_order");
  return oralPoolLabelsFrom((data ?? []) as { id: string; label: string }[], input);
}

/** "Farklı anlat" girdisi: konunun resmî kazanımları ve havuzdaki doğrulanmış anlatım (yoksa yalnız kazanımlar). */
/**
 * Belgesiz "Farklı anlat" kaynağı: kazanım listesi + öğrencinin anlatım tarzı + önceki anlatımın kısa özeti.
 * 3 Kasım 2026: önceden 5 000 karakterlik havuz metni gidiyordu; ilk ekranı yavaşlatıyordu, kısa özet yeterli.
 */
export async function rewriteBasisText(service: Parameters<typeof poolSourceText>[0], prefs: unknown, topicLabel: string, userId?: string): Promise<string> {
  const slice = poolSliceForTopic(prefs, topicLabel);
  const outcomes = (slice?.units ?? [])
    .flatMap((unit) => unit.outcomes)
    .filter((o) => !slice?.codes || slice.codes.has(o.code))
    .slice(0, 12)
    .map((o) => `- ${o.code}: ${o.text}`);
  const [lesson, style] = await Promise.all([
    poolSourceText(service, { prefs, topicLabels: [topicLabel], maxChars: REWRITE_SUMMARY_CHARS }).catch(() => ""),
    userId
      ? Promise.resolve(service.from("profiles").select("tutor_style").eq("id", userId).maybeSingle())
          .then(({ data }) => tutorStylePromptLabel(parseTutorStyle((data as { tutor_style?: unknown } | null)?.tutor_style)))
          .catch(() => "")
      : Promise.resolve(""),
  ]);
  return rewriteBasisFrom({ outcomes, style, summary: lesson });
}

