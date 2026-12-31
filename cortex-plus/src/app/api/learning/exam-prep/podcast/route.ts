import { prepSlotAccess } from "@/lib/learning/prep-recording-access";
import { examPointsInSource } from "@/lib/learning/exam-points";
import { slotKey } from "@/lib/credits/slot-key";
import { NextResponse, after } from "next/server";
import { notifyPodcastReady } from "@/lib/notifications/events";
import { notifyAfterResponse } from "@/lib/notifications/defer";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { shareInFlight } from "@/lib/ai/inflight-share";
import { isFeatureEnabled, PDF_LEARNING_V2_FLAG } from "@/lib/admin/feature-flags";
import { loadPrepDocumentIds, loadTopicTeaching } from "@/lib/documents/teacher-analysis-run";
import { lessonPodcastBrief } from "@/lib/learning/podcast-from-lesson";
import {
  loadPodcastCorpus,
  parsePodcastLength,
  PODCAST_LENGTHS,
  podcastScopeBrief,
  readPodcastCache,
  writePodcastCache,
} from "@/lib/learning/podcast-episode";
import {
  loadSourceContext,
  SourceUnavailableError,
} from "@/lib/learning/source-context";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { corePageRun } from "@/lib/learning/core-pages";
import { pagesMarkedInSource } from "@/lib/learning/source-context";
import { runTeacherPodcast } from "@/lib/learning/teacher-podcast-run";
import { recordLessonGenerationFailure } from "@/lib/learning/lesson-generation-failures";
import { publicQuizQuestion } from "@/lib/learning/exam-quiz";
import { readSharedMedia, SHARED_BUDGET_MESSAGE, SHARED_MEDIA_CODE, sharedBudgetAllows, sharedMediaUnit, writeSharedMedia } from "@/lib/content-pool/shared-media";
import type { PodcastEpisode } from "@/lib/learning/podcast-episode";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import { resolvePrepTopicRow } from "@/lib/learning/prep-topic-lookup";
import { prepTopicLabels, prepTopicScopeLine } from "@/lib/documents/generation-context";
import { excludedSiblingBoundaryBlock, loadExcludedSiblingTopics, siblingsOutsideBoundary } from "@/lib/learning/sibling-topics";
import { sourceCorrectionPromptBlock } from "@/lib/learning/source-correction";
import { loadTopicSourceCorrection } from "@/lib/learning/node/lesson-store";
import { writePodcastStatus, type PodcastStatus } from "@/lib/learning/podcast-status";
import { podcastFailureJob, podcastJobKey, verifiedPodcastJobView, readPodcastJob, writePodcastJob } from "@/lib/learning/podcast-job";

/**
 * Yoldan bağımsız podcast. Düğüm durumuna dokunmaz; kilitli adım kilitli kalır.
 * Aynı hazırlık, konu ve süre önbellekten döner ve kredi yazılmaz.
 */
export const maxDuration = 300;

const bodySchema = z.object({
  prepId: z.string().uuid(),
  topicId: z.string().uuid(),
  length: z.enum(PODCAST_LENGTHS).optional(),
  clientRequestId: z.string().uuid().optional(),
  /**
   * Ders sonu "Şimdi dinle" (`lesson-podcast`) false gönderir (30 Ekim 2026, Paket I #9): o yolda dinleme kontrolü
   * yok (20 Ekim kararı: ~20-35 sn bekleme, yeni bir şey ölçmez). Kontrolsüz bölüm kontrollü önbelleğe YAZILMAZ (19 Kasım 2026'dan beri kendi `plain` anahtarına yazılır); yoksa yoldaki
   * podcast adımı o konunun kontrolünü kaybederdi. Önbellekte bölüm varsa ikisi de onu alır.
   */
  listeningCheck: z.boolean().optional(),
  /**
   * Üretim durumu kimliği (19 Kasım 2026, Faz 1-A §4.2): istemci bir kez üretir, kendiliğinden yeniden denemede de
   * aynı kalır; adımlar `podcast_generation_status` satırına yazılır, istemci GET .../podcast/status ile okur.
   */
  statusId: z.string().uuid().optional(),
  /**
   * Kalıcı arka plan işi (3 Aralık 2026, Merkezi Kredi): podcast uzun adımdır; yanıt hemen döner (202), üretim
   * `after()` ile sunucuda sürer, sayfadan ayrılınca iptal olmaz. İş kimliği `statusId`; ekran `GET ?job=` ile sorar,
   * bitince aynı isteği yineler ve bölüm önbellekten 0 Kredi ile gelir. Göndermeyen eski sekme yanıtı bekler.
   */
  background: z.boolean().optional(),
  // Opening a completed job must never start a new paid generation.
  cacheOnly: z.boolean().optional(),
});

/** Kalıcı işin durumu (salt okur; model ve kredi yok). Yalnız öğrencinin kendi işi. */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-podcast-job", limit: 60 });
  if (!guard.ok) return guard.response;
  const jobId = new URL(request.url).searchParams.get("job");
  if (!jobId || !z.string().uuid().safeParse(jobId).success) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  const job = await verifiedPodcastJobView(service, userId, await readPodcastJob(podcastJobKey({ userId, jobId })));
  return NextResponse.json({ ok: true, job }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-podcast", limit: 8, expensive: true });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  // Merkezi Kredi (3 Aralık 2026): podcast kredisi yeten herkese açık (15 Kredi, sesi dahil); paket kilidi yok.
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { prepId, topicId } = parsed.data;
  const length = parsePodcastLength(parsed.data.length);
  const requestId = parsed.data.clientRequestId ?? null;
  const withCheck = parsed.data.listeningCheck !== false;

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title, document_id")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  // Konunun iki kimliği de kabul (30 Ekim 2026): ders ekranı belge konu düğümünü gönderebiliyordu.
  const topic = await resolvePrepTopicRow<{
    id: string;
    label: string;
    lesson_id: string | null;
    document_topic_node_id: string | null;
  }>(service, prepId, topicId, "id, label, lesson_id, document_topic_node_id");
  if (!topic) return errorResponse(404, "not_found");

  // Durum adımları (Faz 1-A §4.2): yazım düşerse podcast durmaz (günlüğe iner).
  const statusId = parsed.data.statusId ?? null;
  const markStatus = (status: PodcastStatus, errorCode?: string) =>
    writePodcastStatus(service, { id: statusId, userId, prepId, topicId: topic.id, status, errorCode });
  if (parsed.data.background && statusId) {
    const previous = await readPodcastJob(podcastJobKey({ userId, jobId: statusId }));
    if (previous) {
      const view = await verifiedPodcastJobView(service, userId, previous);
      return NextResponse.json({
        ok: true, pending: true, job: statusId,
        ...(view?.status === "failed" ? { settlement: view.settlement, refunded: view.refunded } : {}),
      }, { status: 202 });
    }
  }
  await markStatus("queued");

  // Çift sekme (31 Ekim 2026, Paket J2 #9): aynı konu ve süre için aynı anda tek üretim. İkinci sekme birincinin
  // bitmesini bekler, sonra aşağıdaki önbellek okuması aynı bölümü ücretsiz verir (kontrolsüz bölüm kontrollü önbelleğe yazılmaz:
  // ders sonu "Şimdi dinle" o durumda kendisi yazar).
  const background = parsed.data.background === true && Boolean(statusId);
  // İşlev kesilirse de sorgulanabilmesi için kesintiden önce kaydedilir.
  const creditAttempt = background ? crypto.randomUUID() : undefined;
  const mayReplay = (receipt: { owner: string; hasPosition: boolean } | undefined, variant: "check" | "plain") => {
    if (receipt?.owner !== userId) return false;
    const slot = slotKey(`podcast:${userId}:${prepId}:${topic.id}:${length}:${variant}`, 0);
    return prepSlotAccess(service, userId, slot, receipt.hasPosition).catch(() => null);
  };
  const continueRequest = async (): Promise<NextResponse> => {
    // Distinguish a miss from a failed read. Never mint credits on a read error.
    const cached = await readPodcastCache(service, prepId, topic.label, length, "checked", true).catch(() => undefined);
    if (cached === undefined) return errorResponse(503, "podcast_cache_unavailable", { settlement: "not_charged" });
    if (cached) {
      if (!await mayReplay(cached.receipt, "check")) {
        return errorResponse(409, "podcast_delivery_unconfirmed", { settlement: "pending" });
      }
      await markStatus("synthesizing_audio");
      return NextResponse.json({
        ok: true,
        title: cached.title,
        chapters: cached.chapters,
        length,
        reused: true,
        check: cached.check.map(publicQuizQuestion),
      });
    }

    // Ders sonu "Şimdi dinle" bölümünün kalıcı önbelleği (19 Kasım 2026, Faz 1-A §4.2): kontrolsüz bölüm ayrı anahtarla
    // saklanır; aynı konuda ikinci dinleme senaryoyu yeniden yazmaz, kredi yazmaz. Satır sesleri zaten `lesson_audio`
    // önbelleğinde: ikinci açılışta ses de anında gelir.
    if (!withCheck || parsed.data.cacheOnly) {
      const plain = await readPodcastCache(service, prepId, topic.label, length, "plain", true).catch(() => undefined);
      if (plain === undefined) return errorResponse(503, "podcast_cache_unavailable", { settlement: "not_charged" });
      if (plain) {
        if (!await mayReplay(plain.receipt, "plain")) {
          return errorResponse(409, "podcast_delivery_unconfirmed", { settlement: "pending" });
        }
        await markStatus("synthesizing_audio");
        return NextResponse.json({
          ok: true,
          title: plain.title,
          chapters: plain.chapters,
          length,
          reused: true,
          check: [],
        });
      }
    }

    // Hazır ünite, belgesiz hazırlık (2 Kasım 2026): ünite başına paylaşımlı önbellek; öğrenciye 0 kredi.
    const poolUnit = await sharedMediaUnit(service, prepId, topic.label);
    const sharedKind = `podcast:${length}`;
    if (poolUnit) {
      const shared = await readSharedMedia<{ episode: PodcastEpisode; check: QuizQuestion[] }>(service, poolUnit, sharedKind);
      if (shared?.episode?.chapters?.length) {
        await markStatus("synthesizing_audio");
        if (withCheck)
          await writePodcastCache(service, { prepId, userId, topicLabel: topic.label, episode: { ...shared.episode, length }, check: shared.check ?? [] });
        return NextResponse.json({
          ok: true,
          title: shared.episode.title,
          chapters: shared.episode.chapters,
          length,
          reused: true,
          check: (shared.check ?? []).map(publicQuizQuestion),
        });
      }
      if (parsed.data.cacheOnly) return errorResponse(409, "podcast_cache_unavailable");
      if (!(await sharedBudgetAllows(service, "podcast"))) {
        await markStatus("failed", "shared_budget");
        return errorResponse(503, "shared_budget", { message: SHARED_BUDGET_MESSAGE, settlement: "not_charged" });
      }
    }

    if (parsed.data.cacheOnly) return errorResponse(409, "podcast_cache_unavailable");
    await markStatus("generating_script");

    const teachingV2 = await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG);
    const prepDocs = teachingV2 ? await loadPrepDocumentIds(service, prepId) : [];
    let topicDocumentId = (prep.document_id as string | null) ?? prepDocs[0] ?? null;
    let pageNumbers: number[] = [];

    const linked = await service
      .from("exam_prep_topics")
      .select("document_topic_node_id")
      .eq("id", topic.id)
      .maybeSingle();
    const documentTopicNodeId =
      !linked.error && typeof linked.data?.document_topic_node_id === "string"
        ? linked.data.document_topic_node_id
        : null;
    if (documentTopicNodeId) {
      const { data: topicNode } = await service
        .from("document_topic_nodes")
        .select("document_id")
        .eq("id", documentTopicNodeId)
        .maybeSingle();
      if (topicNode?.document_id) topicDocumentId = topicNode.document_id as string;
      const pages = await service
        .from("document_topic_page_links")
        .select("page_number")
        .eq("topic_id", documentTopicNodeId);
      if (!pages.error && Array.isArray(pages.data)) {
        pageNumbers = pages.data
          .map((row) => Number(row.page_number))
          .filter((page) => Number.isInteger(page) && page > 0);
      }
    }

    /*
      Öğretmen podcast motoru (3 Ekim 2026): konunun bitişik çekirdek sayfaları
      temiz metinle + aynı konunun dersi; belgeyle eşleme, modelin düzeltmesi.
      Eski taslak + satır silen zincir kalktı. Belge yoksa belgesiz kip.
    */
    if (teachingV2 && topicDocumentId && !prepDocs.includes(topicDocumentId)) {
      await markStatus("failed", "source_unavailable");
      return errorResponse(503, "source_unavailable", { settlement: "not_charged" });
    }
    if (!pageNumbers.length && topicDocumentId) {
      try {
        const found = await loadSourceContext(service, userId, `${prep.title ?? ""} ${topic.label}`, {
          documentId: topicDocumentId,
          sourceBoundaryMode: "documents_only",
        });
        pageNumbers = pagesMarkedInSource(found.block);
      } catch (error) {
        console.error("podcast_source_unavailable", {
          requestId,
          topic: topic.label,
          code: error instanceof SourceUnavailableError ? "source_unavailable" : "source_failed",
        });
      }
    }
    if (topicDocumentId && !pageNumbers.length) {
      console.error("podcast_source_unavailable", { requestId, topic: topic.label, code: "empty" });
      await markStatus("failed", "source_unavailable");
      return errorResponse(503, "source_unavailable", { settlement: "not_charged" });
    }
    const edges = topicDocumentId ? await documentRunningHeaders(service, topicDocumentId) : [];
    const clean = topicDocumentId
      ? await ensureCleanPages(service, {
          userId,
          documentId: topicDocumentId,
          pages: corePageRun(pageNumbers),
          edges,
        })
      : [];

    const teaching = teachingV2
      ? await loadTopicTeaching(
          service,
          prepDocs,
          topic.label,
          pageNumbers,
          topicDocumentId,
        )
      : null;
    const corpus = await loadPodcastCorpus(service, userId, prepId, topic.label);

    let lessonBrief = "";
    if (topic.lesson_id) {
      const { data: lesson } = await service
        .from("exam_prep_lessons")
        .select("content_json")
        .eq("id", topic.lesson_id)
        .maybeSingle();
      const structured = readLessonV2(lesson?.content_json);
      if (structured) lessonBrief = lessonPodcastBrief(structured);
    }

    const outcome = await runTeacherPodcast(service, {
      mode: topicDocumentId ? "document" : "topic",
      length,
      userId,
      actionCode: "PODCAST_GENERATE",
      creditAttempt,
      ...(poolUnit ? { sharedUsageCode: SHARED_MEDIA_CODE } : {}),
      // One immutable preparation/topic/length/variant. Keep the historical
      // first key, including on retries and aliases for the same topic.
      idempotencyKey: slotKey(`podcast:${userId}:${prepId}:${topic.id}:${length}:${withCheck ? "check" : "plain"}`, 0),
      saveEpisode: (episode) => writePodcastCache(service, {
        prepId, userId, topicLabel: topic.label, episode, required: true,
        variant: withCheck ? "checked" : "plain",
      }),
      topicLabel: topic.label,
      prepTitle: prep.title ?? "Hazırlık",
      pages: clean.map((item) => ({ page: item.page, text: item.text })),
      examPoints: clean.length ? examPointsInSource(teaching?.examPoints, clean.map(item => item.text).join("\n")) : [],
      lessonText: lessonBrief || undefined,
      syllabusLine:
        [
          teachingV2
            ? await podcastScopeBrief(service, prepDocs, topic.label, teaching?.priority ?? null)
            : "",
          corpus.syllabus,
          // Belgeli podcast hazırlığın öbür konularının kısımlarını bölüm yapmaz (30 Ekim 2026, `prepTopicScopeLine`).
          // Kardeş ünite sınırı (19 Kasım 2026, Faz 1-A §1): aynı kaynak sayfalarını paylaşan üniteler katı blokta.
          ...(topicDocumentId
            ? await (async (documentId: string) => {
                const excluded = await loadExcludedSiblingTopics(service, {
                  prepId,
                  topicLabel: topic.label,
                  topicId: topic.id,
                  core: { documentId, pages: pageNumbers },
                });
                return [
                  prepTopicScopeLine(topic.label, siblingsOutsideBoundary(await prepTopicLabels(service, prepId), excluded)),
                  excludedSiblingBoundaryBlock(topic.label, excluded),
                  // Kaynak düzeltmesi (Faz 1-A §2.1): konunun kayıtlı dersindeki uyarının doğrusu.
                  sourceCorrectionPromptBlock(await loadTopicSourceCorrection(service, topic.id)),
                ];
              })(topicDocumentId)
            : []),
        ]
          .filter(Boolean)
          .join("\n") || undefined,
      runningHeaders: edges,
      // Dinleme kontrolü (20 Ekim 2026): bu sayfa göstermez, önbelleğe yazar; aynı konunun yol
      // düğümü önbellekten kontrollü (puanlı, kanıtlı) açılır. 30 Ekim 2026: yanıttan sonra yazılır; sayfa
      // göstermediği kontrolü 13-15 sn beklemiyor (canlı model, dört konu).
      listeningCheck: withCheck,
      deferListeningCheck: withCheck,
    });

    if (!outcome.ok) {
      console.error("podcast_generation_failed", {
        requestId,
        code: outcome.error,
        reasons: outcome.reasons,
      });
      // Kalıcı kayıt (30 Ekim 2026, Paket I #9): ders sonu "Şimdi dinle" de bu hattan; düşüş /admin/ders-hatalari'nda görünsün.
      await recordLessonGenerationFailure(service, {
        userId,
        prepId,
        topicId: topic.id,
        topicLabel: topic.label,
        kind: "podcast",
        stage: "podcast",
        reason: outcome.error,
        reasons: outcome.reasons,
      });
      await markStatus("failed", outcome.error);
      const settlement = outcome.settlement ?? "not_charged";
      return errorResponse(outcome.status, outcome.error, {
        settlement, refunded: settlement === "refunded", ...(outcome.credit ?? {}),
      });
    }

    // Senaryo hazır: ses istemcide bölüm bölüm üretilir (`/api/learning/podcast/audio`, satır önbelleği `lesson_audio`).
    await markStatus("synthesizing_audio");

    if (withCheck) {
      const { episode, checkLater } = outcome;
      const cache = async (check: typeof outcome.check) => {
        await writePodcastCache(service, { prepId, userId, topicLabel: topic.label, episode, check });
        if (poolUnit) await writeSharedMedia(service, poolUnit, sharedKind, { episode, check }, userId).catch(() => undefined);
      };
      // Dinlenebilir bölüm kesinleşmeden önce yazıldı. Kontrol soruları sonradan zenginleştirir. Kalıcı işte
      // zaten yanıttan sonrayız: kontrol beklenir, iş "bitti" olduğunda bölüm önbellekte hazırdır.
      if (checkLater && !background) after(async () => cache(await checkLater()));
      else await cache(checkLater ? await checkLater() : outcome.check);
    }

    // Faz 6: yeni yazılan podcast için çanda "podcast hazır" (0 maliyet; yanıtı bekletmez). Kalıcı işte doğrudan.
    const notify = () => notifyPodcastReady(service, { userId, prepId, topicId: String(topic.id), topicLabel: String(topic.label), length });
    if (background) await notify().catch(() => undefined);
    else notifyAfterResponse(notify);
    return NextResponse.json({
      ok: true,
      title: outcome.episode.title,
      chapters: outcome.episode.chapters,
      length,
      reused: false,
      check: outcome.check.map(publicQuizQuestion),
    });
  };
  const flightKey = `podcast:${userId}:${prepId}:${topic.id}:${length}`;
  if (background && statusId) {
    const jobKey = podcastJobKey({ userId, jobId: statusId });
    const startedAt = Date.now();
    await writePodcastJob(jobKey, { status: "running", startedAt, creditAttempt });
    after(async () => {
      const settled = await shareInFlight(flightKey, continueRequest, continueRequest).catch(() => null);
      const body = settled ? ((await settled.clone().json().catch(() => null)) as { code?: unknown; settlement?: unknown } | null) : null;
      const finishedAt = Date.now();
      await writePodcastJob(
        jobKey,
        settled?.ok
          ? { status: "done", startedAt, finishedAt }
          : { ...podcastFailureJob(body, startedAt, finishedAt), creditAttempt },
      );
    });
    return NextResponse.json({ ok: true, pending: true, job: statusId }, { status: 202 });
  }
  return shareInFlight(flightKey, continueRequest, continueRequest);
}
