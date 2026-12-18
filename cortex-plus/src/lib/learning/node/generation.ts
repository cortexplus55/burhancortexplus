/**
 * Üretim ve kapanış: türün motoru (`generateNodePayload`), parça parça açılış (ders, konu testi), hata yolu (kayıt
 * başarısız, iade), kaydın açılması. Önceden yazım (3 Aralık 2026'ya kadar) kalktı: üretim öğrencinin açılışında. TEK
 * istisna (10 Aralık 2026, T-2): hesabın ilk hazırlığının ilk dersi (`context.prefetch`): kredisiz yazılır, kayıt açmaz,
 * `exam_prep_prefetch`'te bekler; öğrenci yazım sürerken açtıysa yazım onun kaydına düşer ve kredisi burada kesinleşir.
 */
import "server-only";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { NextResponse, after } from "next/server";
import { recordLessonTiming, recordOpenTiming } from "@/lib/admin/beta-metrics";
import {
  loadTopicSupport,
  loadUnitSourcePages,
  mergeSupportExcerpts,
  supportPagesForEngine,
} from "@/lib/learning/topic-support-load";
import { loadExcludedSiblingTopics } from "@/lib/learning/sibling-topics";
import { ALL_TOPICS_LABEL } from "@/lib/learning/prep-wide-target";
import { fillPodcastCheckLater } from "@/lib/learning/podcast-check-later";
import { fillOralRestLater } from "@/lib/learning/oral-rest-later";
import { errorResponse } from "@/lib/api/guards";
import { pagesMarkedInSource } from "@/lib/learning/source-context";
import { oralPlanBrief } from "@/lib/learning/oral-scope";
import { recordLessonGenerationFailure } from "@/lib/learning/lesson-generation-failures";
import { topicFence } from "@/lib/learning/prep-source";
import { weakPracticeTitle } from "@/lib/learning/exam-prep-plan";
import { retargetBindingPatch } from "@/lib/learning/node-topic-binding";
import { syllabusWeightLineFromChecklist } from "@/lib/learning/oral-exam";
import { DEFAULT_MOOD, contentDifficultyLine } from "@/lib/learning/session-signals";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import { freezeShownCards } from "@/lib/learning/teaching-standards";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { buildingPayload, truncatedPayload } from "@/lib/learning/lesson-build";
import { isAdminUser } from "@/lib/auth/roles";
import { honestReadingMinutes } from "@/lib/learning/lesson-coherence";
import { activityDurationMinutes } from "@/lib/learning/activity-duration";
import { podcastLengthSpec } from "@/lib/learning/podcast-formats";
import { parsePodcastLength, podcastScopeBrief } from "@/lib/learning/podcast-episode";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { attemptStartResponse, upsertGenerationJob, writtenExamDeadline } from "@/lib/learning/attempt-lifecycle-persist";
import {
  NodeGenerationError,
  TEACHER_PAGE_KINDS,
  awaitLoggedWrite,
  countTotal,
  logNodeFailure,
  onNodeFailure,
  readWalletBalance,
  scheduleAfter,
  settlePendingStart,
} from "@/lib/learning/node/shared";
import { loadTopicLesson, loadTopicSourceCorrection, saveTopicLesson } from "@/lib/learning/node/lesson-store";
import { loadSectionBackbone, loadUpcomingTopicTitles } from "@/lib/learning/node/lesson";
import { publicPayloadForUser } from "@/lib/learning/node/payload";
import { generateNodePayload } from "@/lib/learning/node/generate";
import { writeNodeStage } from "@/lib/learning/node-stage";
import {
  adoptedFirstLessonAttempt,
  dropFirstLessonPrefetch,
  firstLessonCreditKey,
  publishFirstLessonPartial,
  storeFirstLessonReady,
} from "@/lib/learning/first-lesson-prefetch";
import { loadNodeRegenerationItems } from "@/lib/learning/regeneration-items";
import { env } from "@/lib/env";
import { recordUsage, refundCredits } from "@/lib/credits/service";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonScreen } from "@/lib/learning/lesson-v3";
import { REWRITE_LEAD_NOTE, leadOnlyPayload, parseRewriteLeadText, prefixLeadScreen } from "@/lib/learning/rewrite-lead";
import { openRewriteLeadStream, type RewriteLeadStream } from "@/lib/learning/node/rewrite-lead-stream";
import type { NodeContext } from "./context";
import type { StartLocals } from "./start-types";
import type { StartSource } from "./source";
import type { StartReserved } from "./reserve";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PREP_STATION_CONTEXT_FLAG, STATION_CONTEXT_KINDS, loadStationContext, type StationKind } from "@/lib/learning/station-context";
import { firstTopicFree } from "@/lib/credits/free-plan";

/**
 * Kaydedilemeyen içerik ücretlendirilmez (6 Kasım 2026, güvenlik paketi 1). Motor krediyi `key` ile ayırıp çoğu
 * zaman kesinleştirmiş olur (`teacher-engine-run.ts`); kayıt yarışı kaybedilirse (409) ya da kayıt yazılamazsa
 * (500) öğrenci içeriği hiç görmez ama ücret düşmüştü.
 *
 * Bekleyen ayırma `credit_refund` ile iade olur. Kesinleşmiş ayırmanın SQL iadesi yok (`credit_refund` yalnız
 * bekleyeni iade eder): ayırma önce `committed → refunded` koşullu güncellemeyle bir kez sahiplenilir (iki kez
 * iade olmaz). Merkezi Kredi (3 Aralık 2026): ayırmanın defter anahtarı (`ledger_key`) varsa kesinti kesildiği
 * havuzlara birebir döner (`refund_user_credits`: Paket Kredisi dönemi sürüyorsa pakete, değilse Ek Kredi'ye;
 * `refund:<anahtar>` ile tek kez). Defter anahtarı olmayan eski ayırmada ödenen tutar eskisi gibi ayrı anahtarlı hediye
 * (`credit_gift`) olarak Ek Kredi'ye döner. İade düşerse ayırma geri çevrilir.
 */
export async function refundUnsavedGeneration(
  service: SupabaseClient,
  input: { userId: string; key: string | undefined; reason: string },
): Promise<boolean> {
  if (!input.key) return false;
  try {
    const { data: row } = await service
      .from("credit_reservations")
      .select("*")
      .eq("user_id", input.userId)
      .eq("idempotency_key", input.key)
      .maybeSingle();
    if (!row?.id) return false;
    const id = String(row.id);
    if (row.status === "pending") {
      await refundCredits(service, id);
      console.info("unsaved_generation_refunded", { reason: input.reason, reservationId: id, state: "pending" });
      return true;
    }
    if (row.status !== "committed") return false;
    const { data: claimed } = await service
      .from("credit_reservations")
      .update({ status: "refunded", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "committed")
      .select("id")
      .maybeSingle();
    if (!claimed) return false;
    const ledgerKey = typeof row.ledger_key === "string" && row.ledger_key ? row.ledger_key : null;
    if (ledgerKey) {
      const { data: refund, error: refundError } = await service.rpc("refund_user_credits", {
        p_user_id: input.userId,
        p_original_idempotency_key: ledgerKey,
        p_reason: `unsaved_generation:${input.reason}`,
      });
      const result = (refund ?? {}) as { ok?: unknown; error?: unknown; refunded?: unknown };
      // Kurucu muafiyetinde kesinti 0 (defterde 0 tutarlı satır): iade de 0 ve başarılı sayılır.
      if (refundError || result.ok !== true) {
        await service.from("credit_reservations").update({ status: "committed" }).eq("id", id).eq("status", "refunded");
        console.error("unsaved_generation_refund_failed", { reason: input.reason, reservationId: id, cause: String(result.error ?? refundError?.code ?? "") });
        return false;
      }
      await invalidateSessionUserContext(input.userId);
      console.info("unsaved_generation_refunded", { reason: input.reason, reservationId: id, state: "committed", refunded: Number(result.refunded ?? 0) });
      return true;
    }
    const amount = Math.max(0, Math.trunc(Number(row.amount) || 0));
    const freeSpent = Math.min(amount, Math.max(0, Math.trunc(Number(row.free_spent) || 0)));
    if (amount > 0) {
      let free = 0;
      if (freeSpent > 0 && row.allowance_period_end) {
        const { data: wallet } = await service
          .from("credit_wallets")
          .select("period_ends_at")
          .eq("user_id", input.userId)
          .maybeSingle();
        const ends = Date.parse(String(wallet?.period_ends_at ?? ""));
        if (ends === Date.parse(String(row.allowance_period_end)) && Date.now() < ends) free = freeSpent;
      }
      const back = amount - freeSpent + free;
      if (back > 0) {
        const { error: giftError } = await service.rpc("credit_gift", {
          p_user_id: input.userId,
          p_amount: back,
          p_key: `unsaved_refund:${id}`,
          p_meta: { reason: "unsaved_generation", cause: input.reason, reservation_id: id, action_code: row.action_code ?? null },
        });
        if (!giftError) await invalidateSessionUserContext(input.userId);
        if (giftError) {
          await service.from("credit_reservations").update({ status: "committed" }).eq("id", id).eq("status", "refunded");
          console.error("unsaved_generation_refund_failed", { reason: input.reason, reservationId: id });
          return false;
        }
      }
    } else if (row.free_meter && row.free_period) {
      const { data: usage } = await service
        .from("free_usage")
        .select("used")
        .eq("user_id", input.userId)
        .eq("meter", row.free_meter)
        .eq("period_key", row.free_period)
        .maybeSingle();
      const used = Math.trunc(Number(usage?.used) || 0);
      if (used > 0) {
        await service
          .from("free_usage")
          .update({ used: used - 1, updated_at: new Date().toISOString() })
          .eq("user_id", input.userId)
          .eq("meter", row.free_meter)
          .eq("period_key", row.free_period)
          .eq("used", used);
      }
    }
    console.info("unsaved_generation_refunded", { reason: input.reason, reservationId: id, state: "committed", amount });
    return true;
  } catch (error) {
    console.error("unsaved_generation_refund_failed", {
      reason: input.reason,
      cause: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });
    return false;
  }
}

export async function runStartGeneration(
  context: NodeContext,
  state: Pick<StartLocals, "sessionMeta" | "topic" | "topicLabel" | "topicWiden" | "title" | "voiceSession" | "premium" | "practiceTopics" | "finalFill" | "retargetedTopic" | "quizLesson" | "expressLesson">,
  sourced: StartSource,
  reserved: StartReserved,
  earlyLead?: RewriteLeadStream | null,
) {
  const { userId, service, requestStarted, parsed, prepId, nodeId, lessonFormat, teachingV2, prefetch, prep, node, kind, oralCount, oralMultiTopic, difficulty, voiceMode, familiarity, mood, lessonReviewCards } = context;
  const { sessionMeta, topic, topicLabel, topicWiden, voiceSession, premium, practiceTopics, finalFill, retargetedTopic, quizLesson } = state;
  let { title } = state;
  const { prepSource, prepDocs, teachingPlan, sourceMode, source, sourceTrace, lessonCoreDocumentId, lessonCorePages, lessonTopicOnly, oralAllPlan, podcastSyllabus, alternativeOf, sourceFallback, unitSubtopics, unitSupportRefs } = sourced;
  const { clientRequestId, generationId, creatingAttemptId } = reserved;
  // Kaydı önceden açılmayan yol (v1) da bilinen bir anahtarla ücretlensin: kayıt yazılamazsa iade bu anahtarı bulur.
  // İlk dersin önden yazımı kredisiz (anahtar yok); öğrencinin kredisi açılışta ayrılır.
  const creditKey = reserved.creditKey ?? (prefetch ? undefined : `exam_node_v1_${userId}_${nodeId}_${requestStarted}`);
  let generationLaunchedMs: number | null = null;
  let firstPublishedMs: number | null = null;

  // Sonraki konu başlıkları giriş çağrısını bekletmez (3 Kasım 2026): okuma başlar, giriş akışı
  // başladıktan sonra beklenir.
  const upcomingTopicsEarly =
    !voiceSession && kind === "lesson"
      ? loadUpcomingTopicTitles(service, prepId, topicLabel)
      : Promise.resolve(null);

  // Parça parça açılış (18 Ekim 2026, ürün sahibinin kararı): ilk denetlenmiş kavram kayda
  // yazılınca öğrenciye dönülür; kalan kavramlar arka planda (`after`) aynı kayda eklenir.
  // Öğrencinin cevap kaydı ayrı alanlara yazıyor (answers, content_version); yalnız payload değişir.
  const streamQuiz =
    kind === "quiz" &&
    teachingV2 &&
    !voiceSession &&
    Boolean(creatingAttemptId && generationId);
  const progressive =
    (kind === "lesson" &&
      teachingV2 &&
      !voiceSession &&
      parsed.data.lessonStream === true &&
      Boolean(creatingAttemptId && generationId && clientRequestId)) ||
    streamQuiz;
  let shownFirst = false;
  // Belgesiz "Farklı anlat" (3 Kasım 2026): kısa giriş + ilk bölüm hızlı modelle, asıl yazarla paralel (rewrite-lead.ts).
  const leadWanted = progressive && kind === "lesson" && Boolean(alternativeOf) && Boolean(env.OPENAI_API_KEY);
  let leadScreen: LessonScreen | null = null;
  let leadMs: number | null = null;
  let leadStartMs: number | null = null;
  let leadFirstTokenMs: number | null = null;
  let mainShown = false;
  let announceFirst: (payload: Record<string, unknown>) => void = () => undefined;
  const firstShown = new Promise<Record<string, unknown>>((resolve) => (announceFirst = resolve));
  const publishLesson = async (partial: Record<string, unknown>, fromLead = false) => {
    if (!fromLead) mainShown = true;
    else if (mainShown) return;
    const next = buildingPayload(leadScreen && !fromLead ? prefixLeadScreen(partial, leadScreen) : partial);
    const { error: publishError } = await service
      .from("exam_prep_node_attempts")
      .update({ payload: next, status: "active", updated_at: new Date().toISOString() })
      .eq("id", creatingAttemptId!)
      .eq("generation_id", generationId!)
      .in("status", ["creating", "active"]);
    if (publishError) {
      console.error("lesson_publish_failed", { nodeId, cause: publishError.message.slice(0, 160) });
      return;
    }
    if (!shownFirst) {
      shownFirst = true;
      firstPublishedMs = Date.now() - requestStarted;
      announceFirst(next);
    }
  };

  // Konunun yardımcı kaynakları (defter, test, kart fotoğrafı; 19 Ekim 2026). Model çağrısı yok;
  // okuma düşerse boş döner ve ders kendi sayfalarıyla yazılır.
  const teacherCore =
    (kind === "lesson" || TEACHER_PAGE_KINDS.has(kind)) && lessonCoreDocumentId && lessonCorePages.length && !voiceSession;
  // Ana ünitenin öbür belgelerdeki parçaları (Faz 10, PDF + slayt + not aynı ünitede) önce, kendi etiketleriyle.
  const lessonSupport = teacherCore
    ? Promise.all([
        unitSupportRefs.length ? loadUnitSourcePages(service, userId, unitSupportRefs) : Promise.resolve([]),
        loadTopicSupport(service, { userId, prepId, topicId: topic?.id ?? null }),
      ]).then(([unitPages, support]) => mergeSupportExcerpts(unitPages, support))
    : Promise.resolve([]);
  // Kardeş ünite sınırı (19 Kasım 2026, Faz 1-A §1): aynı kaynak sayfalarını paylaşan üniteler; yalnız okuma, paralel.
  const excludedSiblingsEarly: Promise<string[]> =
    teacherCore && lessonCoreDocumentId && prepId && topicLabel !== ALL_TOPICS_LABEL
      ? loadExcludedSiblingTopics(service, {
          prepId,
          topicLabel,
          topicId: topic?.id ?? null,
          core: { documentId: lessonCoreDocumentId, pages: lessonCorePages },
        })
      : Promise.resolve([]);

  // Kaynak düzeltme uyarısı (19 Kasım 2026, Faz 1-A §2.1): konunun kayıtlı dersinden; yalnız belgeli üretim.
  const sourceCorrectionEarly =
    topic?.id && lessonCoreDocumentId && !voiceSession ? loadTopicSourceCorrection(service, topic.id) : Promise.resolve(null);

  if (!leadWanted) earlyLead?.abort();
  if (leadWanted) {
    // Akışlı giriş (3 Kasım 2026): ilk paragraf tamamlanır tamamlanmaz yayımlanır; JSON kapanışı beklenmez.
    // Akış, kredi ayırma sürerken başlatılmış olabilir (`earlyLead`, start.ts); yoksa burada açılır.
    const opened = earlyLead ?? openRewriteLeadStream({ topicLabel, basis: alternativeOf, requestStarted });
    leadStartMs = opened.startedMs;
    const leadModel = opened.model;
    void (async () => {
      try {
        const stream = await opened.stream;
        let text = "";
        let shownBlocks = 0;
        let tokensIn = 0;
        let tokensOut = 0;
        const show = async (final: boolean) => {
          // Asıl yazarın ilk ekranı önce geldiyse giriş atılır: okunan ekran yerinden oynamaz.
          if (mainShown) return;
          const screen = parseRewriteLeadText(text, final);
          if (!screen || (!final && screen.blocks.length <= shownBlocks)) return;
          shownBlocks = screen.blocks.length;
          leadScreen = screen;
          if (leadMs == null) leadMs = Date.now() - requestStarted;
          await publishLesson(leadOnlyPayload(screen, title), true);
        };
        for await (const chunk of stream) {
          if (chunk.usage) {
            tokensIn = chunk.usage.prompt_tokens ?? 0;
            tokensOut = chunk.usage.completion_tokens ?? 0;
          }
          const delta = chunk.choices[0]?.delta?.content ?? "";
          if (!delta) continue;
          if (leadFirstTokenMs == null) leadFirstTokenMs = Date.now() - requestStarted;
          text += delta;
          if (delta.includes("\n") || /[.!?…]\s*$/.test(delta)) await show(false);
        }
        await show(true);
        await recordUsage(service, { userId, actionCode: "STUDY_PLAN_GENERATE", model: leadModel, tokensIn, tokensOut }).catch(
          onNodeFailure("node_usage_record_failed", { site: "rewrite_lead" }),
        );
      } catch (error) {
        console.info("rewrite_lead_skipped", { cause: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
      }
    })();
  }
  // "Yeni Sorularla Üret" (3 Aralık 2026, kural D): bitmiş adımın yeni seti ("Yeni Sorularla Üret", dersin "Farklı
  // Anlat"ı ya da bitmiş adımın yeniden üretimi). Konunun bütün eski setleri istemlere gider; eski kayıtlar silinmez,
  // yeni set yeni deneme kaydıdır. Olağan ilk üretim değişmez (sorgu da yok).
  const regenerating =
    !voiceSession &&
    (parsed.data.regenerate === true || (kind === "lesson" && parsed.data.rewrite === true) || node.status === "done");
  const previousQuestions = regenerating
    ? await loadNodeRegenerationItems(service, { userId, prepId, nodeId, topicId: topic?.id ?? null })
    : [];
  const upcomingTopics = await upcomingTopicsEarly;
  generationLaunchedMs = Date.now() - requestStarted;
  // Bekleme ekranının gerçek aşaması (10 Aralık 2026, T-2): yazım başladı; kaynak sayfa sayısı ve belgesizlik ekrana.
  // Önden yazım öğrencinin beklemesi değil: aşama yazmaz (öğrenci soğuk açarsa kendi aşamasını görür).
  const stageInfo = { pages: lessonCorePages.length || null, documentFree: sourceMode === "topic_only" };
  if (!prefetch) void writeNodeStage(userId, nodeId, { stage: 1, ...stageInfo });
  const markFirstScreen = () => {
    if (!prefetch) void writeNodeStage(userId, nodeId, { stage: 2, ...stageInfo });
  };
  // Podcast'in dinleme kontrolü yayımdan sonra (30 Ekim 2026): kayıt yazılınca `fillPodcastCheckLater` doldurur.
  let podcastCheckTask: (() => Promise<QuizQuestion[]>) | null = null;
  // Sözlü kalan soruları (t260u): 1. soru yanıtla gider, kalanlar kayıt yazılınca arkada eklenir.
  let oralRestTask: (() => Promise<Record<string, unknown>[]>) | null = null;
  // Kalıcı arka plan işinde (uzun adım, `after()` içinde) de çalışsın: iş kurulamazsa hemen ve beklenmeden koşar.
  const runLater = (task: () => Promise<unknown>) => {
    if (scheduleAfter(task)) return;
    void task().catch((error: unknown) => logNodeFailure("node_deferred_task_failed", { nodeId }, error));
  };
  const schedulePodcastCheck = (attemptId: string) => {
    const task = podcastCheckTask;
    if (task) runLater(() => fillPodcastCheckLater(service, { attemptId, prepId, userId, topicLabel, task }));
    const oralTask = oralRestTask;
    if (oralTask) runLater(() => fillOralRestLater(service, { attemptId, task: oralTask }));
  };
  // A4 (bayrak prep_station_context): istasyon bağlam paketi (model yok). Bayrak kapalıyken kurulmaz; istemler aynen.
  const stationUnitKey = (topic as { id?: string } | null)?.id ?? null;
  const stationContext =
    !voiceSession && stationUnitKey && topicLabel !== ALL_TOPICS_LABEL && STATION_CONTEXT_KINDS.has(kind) &&
    (await isFeatureEnabled(service, PREP_STATION_CONTEXT_FLAG, userId).catch(() => false))
      ? await loadStationContext(service, { prepId, userId, unitKey: stationUnitKey, unitLabel: topicLabel, stepKind: kind as StationKind })
      : null;
  // K4: ücretsiz planda ilk hazırlığın ilk konusu kredisiz (bayrak free_daily_credits; kapalıyken her zaman false).
  const freeFirstTopic = !prefetch && !voiceSession && (await firstTopicFree(service, { userId, prepId, kind, topicId: topic?.id }));
  const generation: Promise<Record<string, unknown>> = (async () =>
    voiceSession
      ? { type: "voice" }
      : await generateNodePayload({
          service,
          userId,
          isPremium: premium,
          requestStartedAt: requestStarted,
          onLessonPublish: progressive
            ? publishLesson
            : prefetch
              ? (partial: Record<string, unknown>) => publishFirstLessonPartial(service, nodeId, partial)
              : undefined,
          // İlk dersin önden yazımı kredisiz; model kullanımı `LESSON_PREFETCH` koduyla yazılır.
          ...(prefetch ? { charge: false } : {}),
          ...(freeFirstTopic ? { charge: false } : {}),
          // Aşama 5: önden yazımda test, kart ve doğru/yanlış da kredisiz (yalnız imzalı iç istek).
          ...(prefetch ? { prefetched: true } : {}),
          onFirstToken: markFirstScreen,
          ...(stationContext ? { stationContext } : {}),
          // K5 Ekspres mod (bayrak express_mode, açılışta okundu): yalnız işaretli ders düğümünde; yoksa alan yok.
          ...(kind === "lesson" && state.expressLesson ? { express: true } : {}),
          kind,
          prepTitle: prep.title ?? "Hazırlık",
          topicLabel,
          difficulty: teachingV2
            ? contentDifficultyLine({
                requested: difficulty,
                familiarity,
                focusTopic: (Array.isArray(prep.hard_topics_self)
                  ? (prep.hard_topics_self as string[])
                  : []
                ).some(
                  (label) =>
                    label.trim().toLocaleLowerCase("tr") ===
                    topicLabel.trim().toLocaleLowerCase("tr"),
                ),
                measuredLevel:
                  (topic as { measured_level?: string | null } | null)
                    ?.measured_level ?? null,
              })
            : difficulty,
          requestedDifficulty: difficulty,
          familiarity,
          // Ruh hali yalnız kaydedilir (18 Ekim 2026, ürün sahibinin kararı): önceden yazılan içerik
          // ona göre değişemez, açılışta yazılan da değişmesin. Sözlüde bu alan öğretmen tipini taşır.
          mood: kind === "oral" ? mood : DEFAULT_MOOD,
          sourceBlock: source.block,
          lessonCore:
            teacherCore && lessonCoreDocumentId
              ? {
                  documentId: lessonCoreDocumentId,
                  pages: lessonCorePages,
                  support: supportPagesForEngine(await lessonSupport),
                }
              : null,
          lessonTopicOnly,
          ...(sourceFallback ? { sourceFallback } : {}),
          excludedSiblingTopics: await excludedSiblingsEarly,
          sourceCorrection: await sourceCorrectionEarly,
          ...(alternativeOf ? { alternativeOf: leadWanted ? `${alternativeOf}\n\n${REWRITE_LEAD_NOTE}` : alternativeOf } : {}),
          repetitiveSparseEvidence: source.repetitiveSparseEvidence,
          sourceFormulas: source.formulas ?? [],
          teachingV2,
          sessionMeta: sessionMeta
            ? {
                ...sessionMeta,
                sourcePages: [
                  ...new Set([
                    ...(topicWiden ? [] : (sessionMeta.sourcePages ?? [])),
                    ...pagesMarkedInSource(source.block),
                  ]),
                ],
              }
            : sessionMeta,
          requireSourceSupport: Boolean(teachingV2 && sourceMode === "documents_only"),
          topicFenceBlock:
            sourceMode === "topic_only"
              ? topicFence({
                  topic: topicLabel,
                  examTitle: prep.title,
                  examType: prep.exam_type,
                })
              : "",
          idempotencyKey: creditKey,
          nodeId,
          nodeTitle: (node.title as string | null) ?? null,
          // Dersin bölümleri kaynağın kendi alt başlıkları olsun.
          sectionBackbone:
            kind === "lesson" && teachingV2
              ? (
                  await loadSectionBackbone(service, {
                    documentId: prepSource.document_id,
                    pageNumbers: topicWiden ? undefined : sessionMeta?.sourcePages,
                  })
                ).filter((heading) => {
                  const title = heading.replace(/^\s*\d+(?:\.\d+)*\.?\s+/, "").trim().toLocaleLowerCase("tr");
                  return title.length >= 3 && source.block.toLocaleLowerCase("tr").includes(title);
                })
              : [],
          // Ünite dersinin alt konuları (20 Kasım 2026): yalnız ders; hazırlıkta alt konu yoksa alan yok.
          ...(kind === "lesson" && unitSubtopics ? { unitSubtopics } : {}),
          learningPreferences: teachingV2 ? prep.learning_preferences : null,
          teacherBrief: teachingV2 ? teachingPlan.brief : "",
          // "Öğretmen gözü" (18 Ekim 2026): bütün öğretmen motorları aynı maddeleri okur.
          examPoints: teachingV2 ? teachingPlan.examPoints : [],
          teachingPriority: teachingV2 ? teachingPlan.priority : null,
          upcomingTopics,
          lessonContent:
            kind === "podcast" && teachingV2 && topic?.id
              ? await loadTopicLesson(service, topic.id)
              : null,
          lessonQuiz: quizLesson,
          onPodcastCheckLater: (task) => {
            podcastCheckTask = task;
          },
          onOralRestLater: (task) => {
            oralRestTask = task;
          },
          prepId,
          topicId: topic?.id ?? null,
          practiceTopics,
          finalFill,
          oralQuestionCount: kind === "oral" ? oralCount : undefined,
          oralCitation:
            kind === "oral"
              ? {
                  file: source.documentName,
                  pages: (topicWiden ? [] : (sessionMeta?.sourcePages ?? [])).length
                    ? sessionMeta?.sourcePages ?? []
                    : [
                        ...new Set([
                          ...pagesMarkedInSource(source.block),
                          ...source.matches
                            .map((match) => match.pageNumber)
                            .filter((page): page is number => typeof page === "number"),
                        ]),
                      ],
                }
              : null,
          syllabusLine:
            kind === "oral"
              ? [syllabusWeightLineFromChecklist(teachingPlan.checklist), oralPlanBrief(oralAllPlan)].filter(Boolean).join("\n")
              : "",
          // "Tüm sınav" ve çok konulu sözlünün planı var; planı olmayan sözlü tek konuya kuruludur.
          oralSingleTopic: kind === "oral" && oralAllPlan.length === 0,
          podcastLength: parsePodcastLength(parsed.data.podcastLength),
          // Önbellek ve havuz bölümü yalnız açık "Yeniden Üret" isteğinde atlanır (başka konu seçimi önbellekten açılır).
          ...(parsed.data.regenerate === true ? { regenerate: true } : {}),
          ...(previousQuestions.length ? { previousQuestions } : {}),
          requestId: clientRequestId ?? parsed.data.clientRequestId ?? null,
          grounding:
            kind === "podcast" && teachingV2
              ? [
                  await podcastScopeBrief(service, prepDocs, topicLabel, teachingPlan.priority),
                  podcastSyllabus,
                ]
                  .filter(Boolean)
                  .join("\n")
              : "",
        }))();
  // Akışsız türlerde motor cevabı döndü: son kontrol ve kayıt (ders ilk jetonda işaretler).
  if (kind !== "lesson") void generation.then(markFirstScreen, () => undefined);
  // Sonuç aşağıda okunur; erken red işlenmemiş sayılmasın.
  generation.catch(() => undefined);

  const settle = async (): Promise<NextResponse> => {
  let payload: Record<string, unknown>;
  try {
    payload = await generation;
    if (leadScreen) payload = prefixLeadScreen(payload, leadScreen);
  } catch (error) {
    const code = error instanceof NodeGenerationError ? error.code : "generation_failed";
    const status = error instanceof NodeGenerationError ? error.status : 502;
    const reasons = error instanceof NodeGenerationError ? error.reasons.slice(0, 6) : [];
    if (shownFirst && creatingAttemptId && generationId) {
      if (kind === "quiz") {
        await service
          .from("exam_prep_node_attempts")
          .update({
            status: "failed",
            payload: { type: "quiz", questions: [], generationFailed: true },
            updated_at: new Date().toISOString(),
          })
          .eq("id", creatingAttemptId)
          .eq("generation_id", generationId);
        await recordLessonGenerationFailure(service, {
          userId,
          prepId,
          topicId: topic?.id ?? null,
          topicLabel,
          kind,
          stage: "generation",
          reason: code,
          reasons: ["yayımlanmış test söz verilen sayıya varmadan kapandı", ...reasons],
        });
        return errorResponse(status, code, { refunded: true });
      }
      // Öğrenci dersin baş kısmını okuyor: kayıt başarısız sayılmaz, ders olduğu kadarıyla kapanır.
      const { data: current } = await service
        .from("exam_prep_node_attempts")
        .select("payload")
        .eq("id", creatingAttemptId)
        .maybeSingle();
      if (current?.payload && typeof current.payload === "object") {
        await service
          .from("exam_prep_node_attempts")
          .update({ payload: truncatedPayload(current.payload as Record<string, unknown>) })
          .eq("id", creatingAttemptId)
          .eq("generation_id", generationId);
      }
      await recordLessonGenerationFailure(service, {
        userId,
        prepId,
        topicId: topic?.id ?? null,
        topicLabel,
        kind,
        stage: "generation",
        reason: code,
        reasons: ["yayımlanmış ders olduğu kadarıyla kapandı", ...reasons],
      });
      return errorResponse(status, code, { refunded: true });
    }
    if (prefetch) {
      // Önden yazım düştü: devralan öğrencinin kaydı olduğu kadarıyla kapanır, kredisi iade; hazır ders satırı silinir.
      await settleAdoptedFirstLesson(service, { nodeId, payload: null }).catch(onNodeFailure("first_lesson_prefetch_fail_settle", { nodeId }));
      await dropFirstLessonPrefetch(service, nodeId);
      console.error("first_lesson_prefetch_failed", { nodeId, code, reasons });
      return errorResponse(status, code, { refunded: true });
    }
    // generateJson deferCommit başarısızlığında rezervasyon iade edilir.
    // commitCredits sonrası hatalar generateNodePayload içinde yutulur.
    const refunded = code !== "source_unavailable";
    console.error("node_generation_failed", {
      kind,
      requestId: clientRequestId ?? parsed.data.clientRequestId ?? null,
      code,
      status,
      reasons,
      refunded,
    });
    await recordLessonGenerationFailure(service, {
      userId,
      prepId,
      topicId: topic?.id ?? null,
      topicLabel,
      kind,
      stage: code === "content_verification_failed" ? "verification" : "generation",
      reason: code,
      reasons,
      sourceTrace: sourceTrace ?? undefined,
    });
    if (teachingV2 && creatingAttemptId && generationId && clientRequestId) {
      await service
        .from("exam_prep_node_attempts")
        .update({
          status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", creatingAttemptId)
        .eq("generation_id", generationId);
      await upsertGenerationJob(service, {
        userId,
        prepId,
        nodeId,
        attemptId: creatingAttemptId,
        clientRequestId,
        generationId,
        status: "failed",
        errorCode: code,
        creditKey,
      });
    }
    if (error instanceof NodeGenerationError) {
      const admin = await isAdminUser(service, userId).catch(() => false);
      return errorResponse(error.status, error.code, {
        refunded,
        ...error.extras,
        ...(admin && reasons.length ? { reasons } : {}),
      });
    }
    return errorResponse(502, "generation_failed", { refunded: true });
  }

  // Zayıf konuya yönelen düğümün içeriği o konunun adını taşır (20 Ekim 2026): bitişteki kanıt ve
  // yanılgı devralınan konuya değil sorulan konuya yazılır.
  if (retargetedTopic && typeof payload.testedTopic !== "string") payload = { ...payload, testedTopic: retargetedTopic };
  // Sözlü "Tüm sınav" (30 Ekim 2026, Paket I #8): sorular birden çok konudan, soru başına konu yok. Kanıt ve
  // yanılgı tek bir konuya (birleşik etiket ya da düğümün konusu) yazılmaz; içerik bütün sınavı kapsadığını taşır.
  // Birden çok konu seçilen sözlü de (30 Ekim 2026) aynı: `scope: "topics"` (`contentSpansTopics`); önceden birleşik ad
  // ("A, B") kanıt anahtarı oluyor, hiçbir konuya bağlanmayan bir hâkimiyet satırı açılıyordu.
  if (kind === "oral" && (parsed.data.oralScope === "all" || oralMultiTopic) && payload.type === "oral") {
    const { testedTopic: _joined, ...rest } = payload as Record<string, unknown>;
    void _joined;
    payload = { ...rest, scope: parsed.data.oralScope === "all" ? "all" : "topics" };
  }
  // Kartlar öğrencinin göreceği listeyle kayda geçer (`freezeShownCards`, 30 Ekim 2026): not ve sonuç aynı kartları sayar.
  payload = freezeShownCards(payload, lessonReviewCards);

  const total = countTotal(kind, payload);

  // Öğrenciye yazılan süre içerikten (25 Ekim 2026, P1-7): yol kartı ve kapı `activityMinutes`'ı okur; takvimin
  // `durationMinutes` bütçesi değişmez (haftalık tempo onu sayar).
  {
    const activityMinutes = activityDurationMinutes(kind, {
      readingMinutes:
        payload.type === "lesson" && payload.lesson && typeof payload.lesson === "object"
          ? honestReadingMinutes(readLessonV2(payload.lesson) ?? { sections: [] })
          : null,
      itemCount: payload.type === "lesson" || payload.type === "podcast" ? null : total,
      minutes: payload.type === "podcast" ? podcastLengthSpec(parsePodcastLength(payload.length)).minutes : null,
    });
    const meta =
      node.session_meta && typeof node.session_meta === "object" && !Array.isArray(node.session_meta)
        ? { ...(node.session_meta as Record<string, unknown>) }
        : {};
    const namedTitle =
      (kind === "gaps" || kind === "focused") && practiceTopics?.length
        ? weakPracticeTitle(kind, practiceTopics.slice(0, 1))
        : null;
    if (namedTitle) title = namedTitle;
    const namedTopic = retargetedTopic || (namedTitle ? practiceTopics?.[0] ?? null : null);
    const nextMeta = {
      ...meta,
      activityMinutes,
      ...(namedTopic ? { topicTitle: namedTopic } : {}),
    };
    const patch: { session_meta?: Record<string, unknown>; title?: string } = {};
    if (meta.activityMinutes !== activityMinutes || (namedTopic && meta.topicTitle !== namedTopic)) {
      patch.session_meta = nextMeta;
    }
    if (namedTitle && node.title !== namedTitle) patch.title = namedTitle;
    // Sözlüde düğüm içinde başka konu seçildiyse düğüm o konuya bağlanır: kimlik, sayfalar ve başlık da (6 Kasım 2026).
    const binding = retargetBindingPatch({
      kind,
      nodeTitle: typeof node.title === "string" ? node.title : null,
      storedMeta: nextMeta,
      effectiveMeta: sessionMeta,
      retargetedTopic,
    });
    if (binding) {
      patch.session_meta = binding.session_meta;
      patch.title = binding.title;
    }
    if (patch.session_meta || patch.title) {
      await awaitLoggedWrite("node_meta_update_failed", { nodeId }, service.from("exam_prep_nodes").update(patch).eq("id", nodeId));
    }
  }

  if (prefetch) {
    // Yazım sürerken devralındıysa ders öğrencinin kaydına düşer ve kredisi kesinleşir; değilse hazır diye bekler.
    // Öğrenci bu arada soğuk açtıysa (kayıt var, devralınmamış) hazır ders atılır.
    let adopted = await settleAdoptedFirstLesson(service, { nodeId, payload });
    if (!adopted && !(await storeFirstLessonReady(service, nodeId, payload))) {
      adopted = await settleAdoptedFirstLesson(service, { nodeId, payload });
    }
    if (adopted) {
      await dropFirstLessonPrefetch(service, nodeId);
      if (topic?.id) await saveTopicLesson(service, { prepId, topicId: topic.id, payload });
    }
    console.info("first_lesson_prefetch_done", { nodeId, adopted });
    return NextResponse.json({ ok: true, prefetched: adopted ? "adopted" : true });
  }

  if (teachingV2 && creatingAttemptId && generationId && clientRequestId) {
    const { data: readyAttempt, error: readyErr } = await service
      .from("exam_prep_node_attempts")
      .update({
        payload,
        total,
        status: "active",
        updated_at: new Date().toISOString(),
        ...(kind === "written_exam" ? writtenExamDeadline() : {}),
      })
      .eq("id", creatingAttemptId)
      .eq("generation_id", generationId)
      // Parça parça açılan ders ilk kavramla "active" oldu.
      .in("status", shownFirst ? ["creating", "active"] : ["creating"])
      .select(
        "id, status, payload, answers, answer_meta, score, total, generation_id, client_request_id, complete_request_id, content_version, updated_at, difficulty, voice_mode, started_at, expires_at",
      )
      .maybeSingle();

    if (readyErr || !readyAttempt) {
      // Newer generation won the race — do not overwrite. Kaydedilmeyen içeriğin bedeli geri döner; ama
      // devralan üretim aynı istek kimliğiyle aynı kredi anahtarını kullanır (`creditIdempotencyKeyForStart`):
      // satır başka üretimin elindeyse ücret onundur, iade edilmez (yoksa teslim edilen içerik bedava gider).
      const { data: owner } = await service
        .from("exam_prep_node_attempts")
        .select("generation_id, status")
        .eq("id", creatingAttemptId)
        .maybeSingle();
      const takenOver = Boolean(
        owner && owner.generation_id && owner.generation_id !== generationId && owner.status !== "failed",
      );
      const refunded = takenOver
        ? false
        : await refundUnsavedGeneration(service, { userId, key: creditKey, reason: "stale_generation" });
      return errorResponse(409, "stale_generation", { refunded });
    }

    await upsertGenerationJob(service, {
      userId,
      prepId,
      nodeId,
      attemptId: creatingAttemptId,
      clientRequestId,
      generationId,
      status: "ready",
      creditKey,
    });
    schedulePodcastCheck(creatingAttemptId);

    if (topic?.id) {
      await service
        .from("exam_prep_topics")
        .update({ familiarity })
        .eq("id", topic.id);
    }
    await service.from("study_session_moods").insert({
      user_id: userId,
      exam_prep_id: prepId,
      node_id: nodeId,
      mood,
    });

    if (node.status !== "done" && node.status !== "skipped") {
      await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId);
    }

    return NextResponse.json({
      ...attemptStartResponse(readyAttempt, {
        kind,
        title,
        topicLabel,
        publicPayload: await publicPayloadForUser(service, userId, payload, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
        resumed: false,
      }),
      ...(await readWalletBalance(service, userId)),
    });
  }

  const baseAttempt = {
    node_id: nodeId,
    exam_prep_id: prepId,
    user_id: userId,
    topic_id: topic?.id ?? null,
    difficulty,
    voice_mode: voiceMode,
    payload,
    total,
    status: "active",
    ...(kind === "written_exam" ? writtenExamDeadline() : {}),
  };

  let { data: attempt, error } = await service
    .from("exam_prep_node_attempts")
    .insert({ ...baseAttempt, familiarity, mood })
    .select("id")
    .single();

  // Kalibrasyon kolonları migration ile geliyor. Kod migration'dan önce
  // dağıtılırsa ders üretimi tamamen kırılmasın diye sinyalsiz tekrar denenir.
  if (error) {
    ({ data: attempt, error } = await service
      .from("exam_prep_node_attempts")
      .insert(baseAttempt)
      .select("id")
      .single());
  }

  if (error || !attempt) {
    const refunded = await refundUnsavedGeneration(service, { userId, key: creditKey, reason: "attempt_insert_failed" });
    return errorResponse(500, "generation_failed", { refunded });
  }
  schedulePodcastCheck(attempt.id as string);

  // Aşinalık konuya yazılır ki sonraki derste varsayılan olarak gelsin;
  // ruh hali zaman içinde desen çıkarmak için ayrı tabloda birikir.
  // İkisi de yan etki: başarısız olurlarsa dersi engellemezler.
  if (topic?.id) {
    await service
      .from("exam_prep_topics")
      .update({ familiarity })
      .eq("id", topic.id);
  }
  await service.from("study_session_moods").insert({
    user_id: userId,
    exam_prep_id: prepId,
    node_id: nodeId,
    mood,
  });

  if (node.status !== "done" && node.status !== "skipped") {
    await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId);
  }

  return NextResponse.json({
    ok: true,
    attemptId: attempt.id,
    kind,
    title,
    topicLabel,
    voiceMode,
    payload: await publicPayloadForUser(service, userId, payload, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
    ...(await readWalletBalance(service, userId)),
  });
  };
  let settling: Promise<NextResponse> | null = null;
  const settleOnce = () => (settling ??= settle());

  if (progressive) {
    const first = await Promise.race([
      firstShown.then((partial) => ({ shown: true as const, partial })),
      generation.then(
        () => ({ shown: false as const }),
        () => ({ shown: false as const }),
      ),
    ]);
    if (first.shown) {
      // Kalan kavramlar, kapanış ve yan kayıtlar yanıttan sonra, aynı fonksiyonda.
      after(() =>
        settleOnce().then(undefined, (error: unknown) => {
          console.error("lesson_build_settle_failed", {
            nodeId,
            cause: error instanceof Error ? error.message.slice(0, 160) : "unknown",
          });
        }),
      );
      const { data: activeAttempt } = await service
        .from("exam_prep_node_attempts")
        .select(
          "id, status, payload, answers, answer_meta, score, total, generation_id, client_request_id, complete_request_id, content_version, updated_at, difficulty, voice_mode, started_at, expires_at",
        )
        .eq("id", creatingAttemptId!)
        .maybeSingle();
      if (activeAttempt) {
        console.info("lesson_first_shown", {
          nodeId,
          // ms, istek başından: motor başlangıcı · ilk yayın · yanıt
          generationLaunchedMs,
          firstPublishedMs,
          respondedMs: Date.now() - requestStarted,
        });
        const ms = Date.now() - requestStarted;
        {
          after(() => recordOpenTiming(service, { userId, kind, path: "cold", ms }));
          after(() =>
            recordLessonTiming(service, {
              userId,
              kind,
              path: "stream_first",
              openMs: ms,
              firstScreenMs: firstPublishedMs,
              meta: { generationLaunchedMs, ...(leadWanted ? { rewriteLead: leadScreen ? "shown" : "skipped", leadMs, leadStartMs, leadFirstTokenMs } : {}) },
            }),
          );
        }
        const firstBody = {
          ...attemptStartResponse(activeAttempt, {
            kind,
            title,
            topicLabel,
            publicPayload: await publicPayloadForUser(service, userId, first.partial, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
            resumed: false,
          }),
          ...(await readWalletBalance(service, userId)),
        };
        const timing = [
          `ttft;dur=${firstPublishedMs ?? ms}`,
          `launch;dur=${generationLaunchedMs ?? 0}`,
          ...(leadStartMs != null ? [`prelead;dur=${leadStartMs}`] : []),
          ...(leadFirstTokenMs != null ? [`leadfirst;dur=${leadFirstTokenMs}`] : []),
          ...(leadMs != null ? [`lead;dur=${leadMs}`] : []),
          `total;dur=${Date.now() - requestStarted}`,
        ].join(", ");
        return NextResponse.json(firstBody, { headers: { "Server-Timing": timing } });
      }
    }
  }
  return settleOnce();
}

/**
 * Devralınmış ilk ders kaydını kapatır (10 Aralık 2026, T-2): ders bittiyse son hâli yazılır ve öğrencinin açılış
 * kredisi kesinleşir; yazım düştüyse (`payload: null`) ders olduğu kadarıyla kapanır, kredi iade. Devralan yoksa false.
 */
async function settleAdoptedFirstLesson(
  service: SupabaseClient,
  input: { nodeId: string; payload: Record<string, unknown> | null },
): Promise<boolean> {
  const adopted = await adoptedFirstLessonAttempt(service, input.nodeId).catch(() => null);
  if (!adopted) return false;
  let next = input.payload;
  if (!next) {
    const { data: current } = await service.from("exam_prep_node_attempts").select("payload").eq("id", adopted.id).maybeSingle();
    next = current?.payload && typeof current.payload === "object" ? truncatedPayload(current.payload as Record<string, unknown>) : null;
  }
  if (next) {
    await service
      .from("exam_prep_node_attempts")
      .update({ payload: next, updated_at: new Date().toISOString() })
      .eq("id", adopted.id)
      .eq("generation_id", adopted.generationId);
  }
  if (adopted.clientRequestId) {
    await settlePendingStart(service, {
      userId: adopted.userId,
      key: firstLessonCreditKey({ userId: adopted.userId, nodeId: input.nodeId, clientRequestId: adopted.clientRequestId }),
      outcome: input.payload ? "commit" : "refund",
    });
  }
  return true;
}
