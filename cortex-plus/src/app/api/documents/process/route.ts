import { after, NextResponse } from "next/server";
import { z } from "zod";
import { PREP_DOCUMENT_REQUEST_MAX } from "@/lib/learning/prep-topic-list";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isFeatureEnabled, PDF_LEARNING_V2_FLAG } from "@/lib/admin/feature-flags";
import { processDocument } from "@/lib/rag/pipeline";
import { ensureTeacherAnalyses } from "@/lib/documents/teacher-analysis-run";
import {
  COURSE_ROUND_BUDGET_MS,
  firstUnextractedDocument,
  markMapDeferred,
  planCourseMap,
  runCourseMapRound,
} from "@/lib/documents/pdf-learning-v2";
import { clampExamLabel, pickProcessPhase } from "@/lib/documents/process-session";
import {
  chargeDocumentUpload,
  commitDocumentCredits,
  documentReservation,
  refundDocumentCredits,
} from "@/lib/documents/document-credits";
import { DOCUMENT_UPLOAD_TIERS } from "@/lib/credits/config";
import { spendableCredits } from "@/lib/credits/spendable-server";
import { HEAD_READ_AHEAD_PAGES } from "@/lib/documents/document-windows";
import { PHOTO_QUOTA_CODE } from "@/lib/documents/process-errors";
import { photoPageLimit, planTier } from "@/lib/documents/photo-quota";
import {
  processPdfDocumentStep,
  PDF_STEP_DEADLINE_MS,
  PDF_CHAIN_BUDGET_MS,
} from "@/lib/documents/pdf-ingestion";
import { userMessageForProcessError } from "@/lib/documents/process-user-message";
import {
  getIngestionError,
  isRetryableIngestionCode,
  userFacingIngestionMessage,
} from "@/lib/documents/ingestion-errors";
import { billingExempt } from "@/lib/billing/free-preview";
import { cleanWholeDocument } from "@/lib/documents/clean-pages";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import {
  FAST_START_MIN_PAGES,
  HEAD_PAGES,
  ensureDocumentHead,
  findDocumentHead,
  type DocumentHead,
} from "@/lib/documents/document-head";

const bodySchema = z.object({
  documentId: z.string().uuid(),
  maxOcrPages: z.number().int().positive().optional(),
  /** Exam type/subject for oneshot teacher perspective (optional). */
  examType: z.unknown().optional().transform(clampExamLabel),
  examDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Wizard: extract (and prepare) only — the course outline runs later, once. */
  deferMap: z.boolean().optional(),
  /** All files of the course, first = documentId: ONE outline over all of them. */
  courseDocumentIds: z.array(z.string().uuid()).min(1).max(PREP_DOCUMENT_REQUEST_MAX).optional(),
  /** Add-source: the prep the new file joins (its topic names guide the outline). */
  prepId: z.string().uuid().optional(),
  /** The student pressed "Tekrar dene": a map that ran out of attempts starts fresh. */
  retryMap: z.boolean().optional(),
  /**
   * Hızlı başlatma (31 Ekim 2026, kurulum): büyük PDF'in ilk adımı kısa tutulur, okunan ilk sayfaların baş kopyası
   * (`document-head.ts`) hemen döner; belgenin kalanı arkada okunur.
   */
  fastStart: z.boolean().optional(),
  /**
   * Pencereli işleme (31 Ekim 2026): okuma bu sayfaya varınca durur ve 202 döner (zincir belgenin sonuna kadar
   * sürmez). Pencere işçisi bir sonraki pencereyi böyle okutur.
   */
  untilPage: z.number().int().positive().optional(),
  /**
   * Faz 2 (madde 5): öğrencinin yükleme penceresinde seçtiği sayfa aralığı. Yalnız okuma başlamadan yazılır
   * (sonraki çağrılar imleçten sürer); bitiş başlangıçtan küçük olamaz.
   */
  pageRange: z
    .object({ start: z.number().int().min(1), end: z.number().int().min(1) })
    .refine((range) => range.end >= range.start, { message: "invalid_range" })
    .optional(),
});
export const maxDuration = 300;
/** Arka plan temizliği yeni parti başlatmayı bu süreden sonra bırakır (son parti en fazla ~90 sn). */
const UPLOAD_CLEAN_BUDGET_MS = 200_000;

/**
 * Belge hazır olunca bütün sayfalar arka planda temizlenir (2 Ekim 2026
 * kararı: "her belgeye"). Yetişmeyen sayfa ilk derste temizlenir.
 */
function cleanAfterResponse(
  service: Parameters<typeof cleanWholeDocument>[0],
  input: { userId: string; documentId: string; startedAt: number },
) {
  // "Öğretmen gözü" (18 Ekim 2026): belge hazır olunca öğretmen analizi de aynı arka plan işinde,
  // temizlikle yan yana çalışır; öğrenci sihirbazın kalan adımlarını yaparken biter, ilk ders
  // "Sınavda sorulur" notuyla yazılır. Dosya başına tek arka plan işi (course-map-guards).
  after(() =>
    Promise.all([
      ensureTeacherAnalyses(service, { userId: input.userId, documentIds: [input.documentId] }).catch((error) =>
        console.error("teacher_analysis_after_upload_failed", {
          documentId: input.documentId,
          cause: error instanceof Error ? error.message.slice(0, 160) : "unknown",
        }),
      ),
      cleanWholeDocument(service, {
        userId: input.userId,
        documentId: input.documentId,
        deadlineAt: input.startedAt + UPLOAD_CLEAN_BUDGET_MS,
      })
        .then((result) => console.info("document_upload_clean", { documentId: input.documentId, ...result }))
        .catch((error) =>
          console.error("document_upload_clean_failed", {
            documentId: input.documentId,
            cause: error instanceof Error ? error.message.slice(0, 160) : "unknown",
          }),
        ),
    ]),
  );
}

async function markDocumentFailed(
  service: Parameters<typeof processPdfDocumentStep>[0],
  documentId: string,
  userId: string,
  code: string,
) {
  await service
    .from("documents")
    .update({ status: "failed", error_message: code })
    .eq("id", documentId)
    .eq("user_id", userId);
  await service
    .from("processing_jobs")
    .update({ status: "failed", error_message: code })
    .eq("document_id", documentId);
}

/**
 * Hızlı başlatmada belgenin kalanı istemciyi beklemeden okunur (öğrenci hazırlık sayfasına geçebilir). Pencereli
 * işleme (31 Ekim 2026): yalnız baş kopyası + iki pencere kadar (`HEAD_READ_AHEAD_PAGES`); gerisini pencere işçisi
 * pencere pencere okutur, taranmış kitapta öğrenci ilerledikçe. 1.000 sayfalık kitabı tek arka plan işinde okumaya
 * kalkmaz.
 */
function continueExtractionAfterResponse(
  service: Parameters<typeof processPdfDocumentStep>[0],
  input: { userId: string; documentId: string; startedAt: number },
) {
  after(async () => {
    const deadline = input.startedAt + PDF_CHAIN_BUDGET_MS + 30_000;
    for (;;) {
      if (Date.now() + 20_000 > deadline) return;
      const step = await processPdfDocumentStep(service, input.documentId, input.userId, {
        deadlineMs: Math.min(Date.now() + PDF_STEP_DEADLINE_MS, deadline),
        untilPage: HEAD_READ_AHEAD_PAGES,
      }).catch(() => null);
      if (!step || step.status !== "processing" || step.busy) return;
      if ((step.pagesDone ?? 0) >= HEAD_READ_AHEAD_PAGES) return;
    }
  });
}

async function headFor(
  service: Parameters<typeof processPdfDocumentStep>[0],
  userId: string,
  documentId: string,
): Promise<DocumentHead | null> {
  const head = await findDocumentHead(service, { userId, documentId }).catch(() => null);
  return head && head !== "unsupported" ? head : null;
}

export async function POST(request: Request) {
  const routeStarted = Date.now();
  const startedAt = routeStarted;
  // Long documents poll often; raise daily ceiling so 211-page books never 429.
  const guard = await withUser(request, { scope: "doc-process", limit: 120, dailyLimit: 2_400 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const course = parsed.data.courseDocumentIds
    ? [...new Set(parsed.data.courseDocumentIds)]
    : null;
  if (course && course[0] !== parsed.data.documentId) return errorResponse(400, "invalid_input");
  let deferMap = parsed.data.deferMap === true;
  let targetId = parsed.data.documentId;
  if (course) {
    // Every file is extracted first; the outline waits for the whole course.
    const next = await firstUnextractedDocument(service, userId, course);
    if (next === "missing") return errorResponse(404, "not_found");
    if (next) {
      targetId = next;
      deferMap = true;
    }
  }

  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, status, mime_type, topic_map_status, page_count")
    .eq("id", targetId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!doc) return errorResponse(404, "not_found");
  if (doc.user_id !== userId) return errorResponse(403, "forbidden");
  if (doc.status === "pending") {
    return NextResponse.json({ error: "Dosya yüklemesi henüz tamamlanmadı." }, { status: 409 });
  }

  if (parsed.data.pageRange && targetId === parsed.data.documentId && doc.mime_type === "application/pdf") {
    await savePageRange(service, { documentId: doc.id as string, userId, range: parsed.data.pageRange });
  }

  const learningV2 = await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG);
  const { count: chunkCount } = await service
    .from("document_chunks")
    .select("id", { count: "exact", head: true })
    .eq("document_id", doc.id);

  const isPdf = doc.mime_type === "application/pdf";
  // 3.7 Bir HTTP isteği birkaç okuma adımını, bir belge birçok isteği kapsar.
  // Son adımın hata listesi önceki sayfaları içermez. Sahiplik kontrolünden
  // sonra tamamlanan belgenin yalnız okunamayan sayfa numaralarını al.
  async function pageIssues() {
    if (!deferMap || course || !isPdf) return {};
    const { data, error } = await service.from("document_pages").select("page_number")
      .eq("document_id", targetId).eq("page_kind", "unreadable").eq("extraction_ok", false);
    return error || !data ? {} : { failedPages: data.map(row => row.page_number) };
  }
  const needsExtract =
    isPdf && (doc.status !== "completed" || !chunkCount);

  if (needsExtract) {
    const { data: state } = await service.from("document_ingestion_state")
      .select("status,total_pages,reservation_id")
      .eq("document_id", doc.id).maybeSingle();
    if (state?.status === "ready" && !chunkCount) {
      await service.from("document_ingestion_state").update({
        status: "extracting", next_page: 1, initialized: false,
        lease_token: null, lease_until: null,
      }).eq("document_id", doc.id);
    }
    if (state?.status !== "ready" || !chunkCount) {
      // Chain extract steps inside maxDuration — fewer client round-trips.
      const chainStarted = Date.now();
      const chainDeadline = chainStarted + PDF_CHAIN_BUDGET_MS;
      const fastStart = parsed.data.fastStart === true && !course;
      // Baş kopyası çıkmış büyük belgeyi kurulumun yoklaması da baş kopyası + iki pencereden öteye okumaz: gerisini
      // hazırlıktaki pencere işçisi okutur (taranmış kitap öğrenci ilerledikçe). Kopya çıkmadıysa belge eskisi gibi
      // baştan sona okunur ve bütünüyle haritalanır.
      const untilPage = parsed.data.untilPage
        ?? (fastStart && (await headFor(service, userId, doc.id)) ? HEAD_READ_AHEAD_PAGES : undefined);
      const reachedUntil = (step: { status: string; pagesDone?: number }) =>
        untilPage != null && step.status === "processing" && (step.pagesDone ?? 0) >= untilPage;
      let indexed = await processPdfDocumentStep(service, doc.id, userId, {
        deadlineMs: Math.min(Date.now() + PDF_STEP_DEADLINE_MS, chainDeadline),
        maxOcrPages: parsed.data.maxOcrPages ?? null,
        firstStepPages: fastStart ? HEAD_PAGES : undefined,
        untilPage,
      });
      // Hızlı başlatma: büyük belgenin okunan ilk sayfaları hemen baş kopyası olur; kalanı arkada okunur.
      if (
        fastStart &&
        indexed.status === "processing" &&
        !indexed.busy &&
        (indexed.pageCount ?? 0) >= FAST_START_MIN_PAGES &&
        (indexed.pagesDone ?? 0) >= Math.min(HEAD_PAGES, indexed.pageCount ?? 0)
      ) {
        const head = await ensureDocumentHead(service, { userId, documentId: doc.id, lastPage: indexed.pagesDone ?? 0 });
        if (head) {
          console.info("pipeline_timing", {
            documentId: doc.id, stage: "fast_start_head", ms: Date.now() - routeStarted, pages: head.pageCount,
          });
          continueExtractionAfterResponse(service, { userId, documentId: doc.id, startedAt: routeStarted });
          return NextResponse.json({
            documentId: doc.id,
            status: "processing",
            phase: "extract",
            pageCount: indexed.pageCount,
            nextPage: indexed.nextPage,
            pagesDone: indexed.pagesDone ?? null,
            head,
          }, { status: 202 });
        }
      }
      let extractSteps = 1;
      while (
        indexed.status === "processing" &&
        !indexed.busy &&
        !reachedUntil(indexed) &&
        Date.now() + 15_000 < chainDeadline
      ) {
        const stepStarted = Date.now();
        indexed = await processPdfDocumentStep(service, doc.id, userId, {
          deadlineMs: Math.min(Date.now() + PDF_STEP_DEADLINE_MS, chainDeadline),
          maxOcrPages: parsed.data.maxOcrPages ?? null,
          untilPage,
        });
        extractSteps += 1;
        const stepPages =
          indexed.status === "processing"
            ? (indexed.pagesDone ?? indexed.nextPage ?? null)
            : indexed.status === "ready"
              ? indexed.pageCount
              : null;
        console.info("pipeline_timing", {
          documentId: doc.id,
          stage: "extract_step",
          ms: Date.now() - stepStarted,
          pages: stepPages,
          nextPage: indexed.status === "processing" ? indexed.nextPage : null,
          ocrPages: indexed.status === "processing" ? (indexed.ocrPages ?? null) : null,
        });
        if (indexed.status === "failed") break;
      }
      console.info("pipeline_timing", {
        documentId: doc.id,
        stage: "extract_chain",
        ms: Date.now() - chainStarted,
        steps: extractSteps,
        status: indexed.status,
        pages:
          indexed.status === "ready" || indexed.status === "processing"
            ? indexed.pageCount
            : null,
      });
      if (indexed.status === "failed") {
        if (indexed.code === "insufficient_credits") {
          return errorResponse(402, "INSUFFICIENT_CREDITS");
        }
        if (indexed.code === "document_too_large") {
          return errorResponse(422, "document_too_large");
        }
        if (indexed.code === "operation_in_progress") {
          return NextResponse.json({
            documentId: doc.id, status: "processing", phase: "extract",
            pageCount: null, nextPage: null,
          }, { status: 202 });
        }
        if (indexed.retryable || isRetryableIngestionCode(indexed.code)) {
          const def = getIngestionError(indexed.code);
          return NextResponse.json({
            code: indexed.code,
            retryable: true,
            retryAfterMs: 2_000,
            error: userFacingIngestionMessage(indexed.code),
            action: def.action,
            pageCount: null,
            nextPage: null,
          }, { status: 503 });
        }
        if (indexed.code === PHOTO_QUOTA_CODE) {
          const admin = await billingExempt(service, userId);
          if (admin) {
            return NextResponse.json({
              code: "admin_check_failed",
              error: userFacingIngestionMessage("admin_check_failed"),
            }, { status: 503 });
          }
          const tier = await planTier(service, userId);
          return NextResponse.json({
            error: `Bu ayki fotoğraf ve taranmış sayfa okuma sınırına ulaştın (${photoPageLimit(tier)}). Metin katmanı olan PDF'ler etkilenmiyor.`,
            code: PHOTO_QUOTA_CODE,
          }, { status: 402 });
        }
        // Terminal — already marked failed + refunded inside the step.
        return NextResponse.json({
          error: processFailureMessage(indexed.code),
          code: indexed.code,
          retryable: false,
          action: getIngestionError(indexed.code).action,
        }, { status: 422 });
      }
      if (indexed.status === "processing") {
        return NextResponse.json({
          documentId: doc.id,
          status: "processing",
          phase: "extract",
          pageCount: indexed.pageCount,
          nextPage: indexed.nextPage,
          pagesDone: indexed.pagesDone ?? (typeof indexed.nextPage === "number" ? indexed.nextPage - 1 : null),
          failedPages: indexed.failedPages ?? [],
          ocrPages: indexed.ocrPages ?? null,
          // Sihirbaz ilk cevabı kaçırdıysa (ağ) baş kopyasını sonraki yoklamada da öğrenir. `windowed`: okuma
          // pencere işçisine devredildi; kurulum bu belgeyi beklemez (hazırlığa bekleyen olarak bağlanır).
          ...(fastStart
            ? await headFor(service, userId, doc.id).then((head) => ({
                head,
                windowed: Boolean(head) && reachedUntil(indexed),
              }))
            : {}),
        }, { status: 202 });
      }
      if (learningV2) {
        // Wizard files wait for the course outline; pollers must not map them alone.
        if (deferMap) await markMapDeferred(service, doc.id);
        return NextResponse.json({
          documentId: doc.id, status: "processing", phase: "map",
          pageCount: indexed.pageCount,
          pagesDone: indexed.pageCount,
          failedPages: indexed.failedPages ?? [],
        }, { status: 202 });
      }
      await commitDocumentCredits(service, userId, doc.id);
      await service.from("documents").update({ status: "completed", error_message: null }).eq("id", doc.id);
      await service.from("processing_jobs").update({ status: "completed", progress: 100 }).eq("document_id", doc.id);
      return NextResponse.json({
        documentId: doc.id,
        status: "completed",
        pageCount: indexed.pageCount,
        failedPages: indexed.failedPages ?? [],
        ...(await pageIssues()),
      });
    }
    if (!learningV2) {
      await commitDocumentCredits(service, userId, doc.id);
      await service.from("documents").update({ status: "completed", error_message: null }).eq("id", doc.id);
      await service.from("processing_jobs").update({ status: "completed", progress: 100 }).eq("document_id", doc.id);
      return NextResponse.json({ documentId: doc.id, status: "completed", pageCount: state.total_pages, ...(await pageIssues()) });
    }
  }

  const phase = course && !deferMap
    ? "map"
    : pickProcessPhase({
        status: (doc.status as string | null) ?? null,
        chunkCount: chunkCount ?? 0,
        topicMapStatus: (doc.topic_map_status as string | null) ?? null,
        learningV2,
      });
  if (phase === "done") {
    return NextResponse.json({
      ...(await pageIssues()),
      documentId: doc.id,
      status: "completed",
      pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
    });
  }

  if (phase === "map" && deferMap) {
    // Extracted; the course outline runs once all files are in.
    await markMapDeferred(service, doc.id);
    return course
      ? NextResponse.json({
          documentId: doc.id, status: "processing", phase: "extract",
          pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
          nextPage: null,
        }, { status: 202 })
      : NextResponse.json({
          documentId: doc.id,
          status: "completed",
          mapDeferred: true,
          ...(await pageIssues()),
          pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
        });
  }

  if (phase === "map") {
    const all = course ?? [doc.id];
    const finish = async (topics: number | null) => {
      for (const id of all) {
        await commitDocumentCredits(service, userId, id);
        await service.from("documents").update({ status: "completed", error_message: null }).eq("id", id);
        await service.from("processing_jobs").update({ status: "completed", progress: 100 }).eq("document_id", id);
        // Background page clean (main, c8353c7) only when this request saved
        // the map — a poll on a finished course must not start model calls.
        if (topics) cleanAfterResponse(service, { userId, documentId: id, startedAt });
      }
      return NextResponse.json({
        documentId: parsed.data.documentId,
        status: "completed",
        pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
        topicMap: topics == null ? null : { ok: true, topics },
        notice: null,
      });
    };
    // Files whose map is in use keep it; the rest share one outline.
    const ids = course ? await planCourseMap(service, course) : all;
    if (!ids.length) return finish(null);
    if (!parsed.data.retryMap) {
      // A map that ran out of attempts waits for the student's "Tekrar dene";
      // no refresh or poll starts model calls on it.
      const { data: states } = await service
        .from("documents")
        .select("id, topic_map_status, topic_map_error")
        .in("id", ids);
      const stopped = (states ?? []).find((row) => row.topic_map_status === "failed");
      if (stopped) return mapUnavailable(parsed.data.documentId, (stopped.topic_map_error as string | null) ?? null);
    }
    // Ensure failed status can re-enter map.
    await service.from("documents")
      .update({ status: "processing", error_message: null })
      .in("id", ids)
      .eq("user_id", userId)
      .eq("status", "failed");
    const mapped = await runCourseMapRound(service, {
      documentIds: ids,
      examLabel: parsed.data.examType ?? null,
      examDate: parsed.data.examDate ?? null,
      prepId: parsed.data.prepId ?? null,
      deadlineAt: routeStarted + COURSE_ROUND_BUDGET_MS,
      fromCourse: Boolean(course),
      // Bu uçtaki haritayı öğrenci her zaman bekliyor (31 Ekim 2026): kurulumda konu listesini, sonradan eklenen
      // materyalde (prepId: "Materyal ekle", hızlı başlatmanın kalan sayfaları) hazırlık sayfasındaki şeridi, stüdyo ve
      // sohbette belgenin konularını. Kalan sayfaların haritası normal işlem + varsayılan düşünmeyle 40-90 sn ve bir yama
      // sürüyordu. Düşük düşünme herkese, hızlı işlem Plus/Sigma ve kurucuya.
      fast: await fastAllowedFor(service, userId),
      urgent: true,
    });
    if (mapped.deferred) {
      // The wizard's course outline will cover this file.
      return NextResponse.json({
        documentId: doc.id,
        status: "processing",
        mapDeferred: true,
        pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
      });
    }
    if (mapped.pending) {
      return NextResponse.json({
        documentId: parsed.data.documentId,
        status: "processing",
        phase: "map",
        pageCount: typeof doc.page_count === "number" ? doc.page_count : null,
        windowsDone: mapped.round ?? null,
        stage: mapped.stage ?? null,
        leaseBusy: mapped.leaseBusy === true,
      }, { status: 202 });
    }
    if (!mapped.ok) {
      const code = mapped.error || "topic_map_failed";
      if (code === "insufficient_credits") return errorResponse(402, "INSUFFICIENT_CREDITS");
      if (code === "topic_map_unavailable") return mapUnavailable(parsed.data.documentId, code);
      // A plan uses this map: it stays as it is and the document is done.
      if (code === "topic_map_in_use") return finish(null);
      if (isRetryableIngestionCode(code) || mapped.retryable) {
        return NextResponse.json({
          code,
          retryable: true,
          retryAfterMs: 2_000,
          error: userFacingIngestionMessage(code),
          phase: "map",
        }, { status: 503 });
      }
      for (const id of ids) {
        await markDocumentFailed(service, id, userId, code);
        await refundDocumentCredits(service, userId, id);
      }
      return NextResponse.json({
        error: userFacingIngestionMessage(code),
        code,
        retryable: false,
        action: getIngestionError(code).action,
      }, { status: 422 });
    }
    return finish(mapped.topics);
  }

  /*
    Non-PDF path. PDFs must not land here — stepped ingestion owns them.
  */
  if (isPdf) {
    return NextResponse.json({
      error: processFailureMessage("empty_content"),
      code: "empty_content",
    }, { status: 422 });
  }

  /*
    Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): belge başına TEK kesinti (`DOCUMENT_UPLOAD`, sayfa kademesi).
    Sunu / Word / metin / fotoğrafın sayfası ancak okununca belli olur: kesinti sayfa belli olunca (`chargePages`),
    gömmeden önce. Okumaya bedava başlanmasın diye en düşük kademeye (2 Kredi) yetmeyen bakiye baştan reddedilir.
    Arkada okunan geç resimler (31 Ekim 2026) ayrıca ücretlenmez.
  */
  const minimum = DOCUMENT_UPLOAD_TIERS[0]!.credits;
  const balance = await spendableCredits(service, userId).catch(() => Number.POSITIVE_INFINITY);
  if (balance < minimum) {
    return errorResponse(402, "INSUFFICIENT_CREDITS", {
      required: minimum,
      available: Math.max(0, Math.floor(balance)),
      deficit: Math.max(0, minimum - Math.floor(balance)),
    });
  }

  // Aynı belgenin süren işlemesi (ücreti ayrılmış, kesinleşmemiş) varsa ikinci istek beklemeye alınır (eskiden ayırmanın
  // kendisi bu kilidi tutuyordu): sonuç yoklamayla gelir.
  if (await documentReservation(service, userId, doc.id)) {
    return NextResponse.json({ documentId: doc.id, status: "processing", phase: "extract" }, { status: 202 });
  }

  let charged: number | null = null;
  const result = await processDocument(service, doc.id, {
    deferTopicMap: learningV2,
    chargePages: async (pages) => {
      const charge = await chargeDocumentUpload(service, {
        userId,
        documentId: doc.id,
        pages,
        scanned: typeof doc.mime_type === "string" && doc.mime_type.startsWith("image/"),
      });
      if (charge.ok) {
        charged = charge.credits;
        return { ok: true };
      }
      if (charge.reason !== "refused") {
        return { ok: false, code: charge.reason === "document_too_large" ? "document_too_large" : "empty_content" };
      }
      return {
        ok: false,
        code: charge.refusal.reason === "insufficient_credits" ? "insufficient_credits" : "credit_unavailable",
      };
    },
  });

  if (!result.ok) {
    await refundDocumentCredits(service, userId, doc.id);

    if (result.error === "insufficient_credits") {
      await markDocumentFailed(service, doc.id, userId, "insufficient_credits");
      return errorResponse(402, "INSUFFICIENT_CREDITS");
    }
    if (result.error === "document_too_large") {
      await markDocumentFailed(service, doc.id, userId, "document_too_large");
      return errorResponse(422, "document_too_large");
    }

    if (result.error === "photo_quota_exhausted") {
      const tier = await planTier(service, userId);
      return NextResponse.json(
        {
          error: `Bu ayki fotoğraf ve taranmış sayfa okuma sınırına ulaştın (${photoPageLimit(tier)}). Metin katmanı olan PDF ve metin belgeleri etkilenmiyor.`,
          code: PHOTO_QUOTA_CODE,
        },
        { status: 402 },
      );
    }

    if (isRetryableIngestionCode(result.error)) {
      return NextResponse.json({
        code: result.error,
        retryable: true,
        retryAfterMs: 2_000,
        error: userFacingIngestionMessage(result.error),
      }, { status: 503 });
    }

    await markDocumentFailed(service, doc.id, userId, result.error || "processing_failed");
    return NextResponse.json(
      {
        error: processFailureMessage(result.error),
        code: result.error,
        retryable: false,
      },
      { status: 422 },
    );
  }

  if (result.deferred) {
    // Ücret haritayla birlikte kesinleşir (`finish` → `commitDocumentCredits`); harita kalıcı olarak düşerse iade.
    if (deferMap) await markMapDeferred(service, doc.id);
    return NextResponse.json(
      {
        documentId: doc.id,
        status: "processing",
        phase: "map",
        chunks: result.chunks,
        pageCount: result.pageCount ?? null,
        notice: result.notice ?? null,
      },
      { status: 202 },
    );
  }

  await commitDocumentCredits(service, userId, doc.id);
  cleanAfterResponse(service, { userId, documentId: doc.id, startedAt });

  return NextResponse.json({
    documentId: doc.id,
    status: "completed",
    chunks: result.chunks,
    creditsUsed: charged ?? 0,
    notice: result.notice ?? null,
    topicMap: result.topicMap ?? null,
    pageCount: result.pageCount ?? null,
  });
}

/**
 * The map ran out of attempts. Extraction and chunks stay; the student sees a
 * calm "Tekrar dene" (not an error) and nothing is charged. 422 so no client
 * loop retries it on its own.
 */
function mapUnavailable(documentId: string, code: string | null) {
  return NextResponse.json({
    documentId,
    code: code || "topic_map_unavailable",
    retryable: false,
    canRetry: true,
    error: "Konuları yeniden hazırlamak için Tekrar dene.",
    phase: "map",
  }, { status: 422 });
}

function processFailureMessage(error?: string): string {
  switch (error) {
    case "image_unreadable":
      return "Fotoğraftaki yazı okunamadı. Daha yakından, düz ve iyi ışıkta çekilmiş bir kare dener misin?";
    case "image_too_large":
      return "Fotoğraf çok büyük. 10 MB'ın altında bir kare gönder.";
    case "image_blocked":
      return "Bu görsel işlenemedi. Ders içeriği olan bir fotoğraf yükle.";
    case "office_unreadable":
      return "Bu slayt veya Word belgesinden yazı çıkarılamadı. İçi boş olabilir ya da dosya bozulmuş olabilir.";
    case "office_too_large":
      return "Bu belge açıldığında çok büyük. Daha küçük bir bölümünü yükler misin?";
    case "scan_unreadable":
      return "Taranmış sayfalardaki yazı okunamadı. Daha net taranmış ya da metin katmanı olan bir PDF dener misin?";
    case "scan_render_failed":
      return userFacingIngestionMessage("scan_render_failed");
    case "text_extraction_unsupported":
    case "empty_content":
      return "Bu dosyadan metin çıkarılamadı. Metin katmanı olan bir PDF veya TXT deneyin.";
    default:
      return userMessageForProcessError(error);
  }
}

/**
 * Seçilen aralık yalnız okuma başlamadan (ingestion `initialized` değilken) yazılır; okunmaya başlamış belgenin aralığı
 * değişmez (sayfalar yarım kalmasın). Sütunlar göçten önce yoksa sessizce atlanır: belge eskisi gibi baştan okunur ve
 * kapsam rozeti kalan sayfaları yine gösterir.
 */
async function savePageRange(
  service: Parameters<typeof processPdfDocumentStep>[0],
  input: { documentId: string; userId: string; range: { start: number; end: number } },
) {
  const { data: state } = await service
    .from("document_ingestion_state")
    .select("initialized")
    .eq("document_id", input.documentId)
    .maybeSingle();
  if (state?.initialized) return;
  const { error } = await service
    .from("documents")
    .update({ page_range_start: input.range.start, page_range_end: input.range.end })
    .eq("id", input.documentId)
    .eq("user_id", input.userId);
  if (error) console.warn("document_page_range_save_failed", { documentId: input.documentId, code: error.code ?? null });
}
