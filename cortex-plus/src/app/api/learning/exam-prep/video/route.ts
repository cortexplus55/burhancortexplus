import { deterministicCreditKey } from "@/lib/credits/slot-key";
import { excludedSiblingBoundaryBlock, loadExcludedSiblingTopics } from "@/lib/learning/sibling-topics";
import { sourceCorrectionPromptBlock } from "@/lib/learning/source-correction";
import { loadTopicSourceCorrection } from "@/lib/learning/node/lesson-store";
import { after, NextResponse } from "next/server";
import { notifyVideoReady } from "@/lib/notifications/events";
import { readVideoJob, videoJobKey, videoJobRunning, writeVideoJob, type VideoJob } from "@/lib/learning/video-job";
import { notifyAfterResponse } from "@/lib/notifications/defer";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { shareInFlight } from "@/lib/ai/inflight-share";
import { billingExempt } from "@/lib/billing/free-preview";
import { getUserEntitlements, requireFeature } from "@/lib/billing/entitlements";
import { prepTopicSource } from "@/lib/learning/prep-topic-source";
import { resolveVideoStyle } from "@/lib/learning/video-lesson";
import { readSharedMedia, SHARED_BUDGET_MESSAGE, SHARED_MEDIA_CODE, sharedBudgetAllows, sharedMediaUnit, writeSharedMedia } from "@/lib/content-pool/shared-media";
import { runVideoLesson } from "@/lib/learning/video-run";
import { findStoredSketchVideo } from "@/lib/learning/video-reuse";
import { loadPrepDocumentIds, loadTopicTeaching } from "@/lib/documents/teacher-analysis-run";
import { resolvePrepTopicRow } from "@/lib/learning/prep-topic-lookup";
import { HEAVY_AI_BLOCK_CODE, HEAVY_AI_BLOCK_MESSAGE, heavyAiProtectionActive } from "@/lib/founder-cockpit/breaker";

export const maxDuration = 300;

const bodySchema = z.object({
  prepId: z.string().uuid(),
  topicId: z.string().uuid(),
  style: z.string().optional(),
  visualStyle: z.string().optional(),
  mode: z.enum(["image", "sketch_reel"]).optional(),
  clientRequestId: z.string().uuid().optional(),
  /** Kalıcı iş (1 Aralık 2026): üretim yanıttan sonra sürer, ekran durumu `GET` ile sorar. */
  async: z.boolean().optional(),
});

/**
 * Video ders üretimi (17 Ekim 2026, kıyas ürünündeki gibi; yalnız Plus). Senaryo, sahne
 * resimleri ve sesleri tek işte; olmazsa kredi iade. Dönen kimlikle oynatıcı açılır.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-video", limit: 4, dailyLimit: 12 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const entitlements = await getUserEntitlements(service, userId);
  if (!requireFeature(entitlements, "video") && !(await billingExempt(service, userId))) {
    return errorResponse(402, "premium_required");
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { prepId, topicId } = parsed.data;
  const requested = parsed.data.visualStyle ?? parsed.data.style ?? "";
  const sketch = parsed.data.mode === "sketch_reel" || requested === "sketch_reel";
  const imageStyle = resolveVideoStyle(sketch ? "cinematic" : requested);

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title, document_id")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");
  const topic = await resolvePrepTopicRow<{ id: string; label: string }>(service, prepId, topicId, "id, label");
  if (!topic) return errorResponse(404, "not_found");
  // İkinci izleme ücretsiz (19 Kasım 2026, Faz 4 denetimi): aynı konunun çizimli videosu varsa kredi ayırmadan, model
  // çağırmadan açılır. Resimli video (tarz seçimli) bilerek dışarıda: öğrenci başka tarzda yeni video isteyebilir.
  if (sketch) {
    const existing = await findStoredSketchVideo(service, { userId, prepId, topicId: topic.id });
    if (existing) return NextResponse.json({ ok: true, videoId: existing, reused: true });
  }

  // Paylaşımlı video kaynak ve öğretmen analizinden ÖNCE okunur: havuz isabeti 0 model
  // çağrısı ve kaynak çözümü olmadan döner.
  const earlyStyle = sketch ? "sketch_reel" : imageStyle;
  const poolUnit = await sharedMediaUnit(service, prepId, String(topic.label));
  const sharedKind = `video:${earlyStyle}`;
  type SharedVideo = { title: string; style: string; scenes: unknown[]; duration_ms: number };
  const copyShared = async (shared: SharedVideo) => {
    const videoId = crypto.randomUUID();
    const { error } = await service.from("prep_videos").insert({
      id: videoId,
      user_id: userId,
      exam_prep_id: prepId,
      topic_id: topic.id,
      topic_label: String(topic.label),
      style: shared.style,
      title: shared.title,
      scenes: shared.scenes,
      duration_ms: shared.duration_ms,
    });
    return error ? null : videoId;
  };
  if (poolUnit) {
    const shared = await readSharedMedia<SharedVideo>(service, poolUnit, sharedKind);
    if (shared?.scenes?.length) {
      const videoId = await copyShared(shared);
      if (videoId) return NextResponse.json({ ok: true, videoId, reused: true });
    } else if (!(await sharedBudgetAllows(service, "video"))) {
      return errorResponse(503, "shared_budget", { message: SHARED_BUDGET_MESSAGE });
    }
  }
  // Koruma modu (Faz 13, Kurucu Kokpiti): günlük OpenAI bütçesi aşıldıysa yeni video üretilmez. Kayıtlı ve havuzdaki
  // videolar yukarıda zaten açıldı (model çağrısı yok).
  if (await heavyAiProtectionActive(service)) {
    return errorResponse(503, HEAVY_AI_BLOCK_CODE, { message: HEAVY_AI_BLOCK_MESSAGE });
  }
  const source = await prepTopicSource(service, {
    userId,
    prepId,
    prepTitle: String(prep.title ?? ""),
    prepDocumentId: (prep.document_id as string | null) ?? null,
    topicId: topic.id,
    topicLabel: String(topic.label),
  });
  if (!source) return errorResponse(503, "source_unavailable");

  // "Öğretmen gözü" (18 Ekim 2026): sahnelerin kilit bilgileri "Sınavda sorulur" maddelerinden.
  const teaching =
    source.mode === "topic"
      ? null
      : await loadTopicTeaching(
          service,
          await loadPrepDocumentIds(service, prepId).catch(() => [] as string[]),
          String(topic.label),
          source.pages.map((page) => page.page),
        ).catch(() => null);

  // Kardeş ünite sınırı (Faz 1-A §1) ve kaynak düzeltmesi (§2.1): yalnız belgeli videoda.
  const siblingScope =
    source.mode === "topic"
      ? ""
      : [
          excludedSiblingBoundaryBlock(
            String(topic.label),
            await loadExcludedSiblingTopics(service, { prepId, topicLabel: String(topic.label), topicId: topic.id }),
          ),
          sourceCorrectionPromptBlock(await loadTopicSourceCorrection(service, topic.id)),
        ]
          .filter(Boolean)
          .join("\n");

  // Çift sekme (31 Ekim 2026, Paket J2 #9): aynı konu ve aynı tarz için aynı anda tek üretim; ikinci sekme birincinin
  // videosunu açar (280 kredi iki kez kesilmez). Birinci düştüyse ikinci kendisi üretir.
  const style = sketch ? "sketch_reel" : imageStyle;
  const startedAt = new Date(Date.now() - 60_000).toISOString();
  // Belirlenimli anahtar (Paket J denetimi #9): kilit (shareInFlight) tek sunucuda / Redis'te korur; anahtar ise iki
  // sunucuya düşen iki sekmede bile ödeme RPC'sinde tek ayırmaya iner.
  const creditKey = await deterministicCreditKey(
    service,
    userId,
    `video:${userId}:${prepId}:${topicId}:${style}`,
    () => parsed.data.clientRequestId ?? crypto.randomUUID(),
  );
  // Hazır ünite, belgesiz hazırlık (2 Kasım 2026): ünite başına paylaşımlı önbellek; öğrenciye 0 kredi.
  // Plus kapısı yukarıda aynen; burada yalnız üretimin kimden ödendiği değişir.
  const generate = (onStage?: (stage: "script" | "audio" | "saving") => void) => runVideoLesson(service, {
    ...(poolUnit ? { sharedUsageCode: SHARED_MEDIA_CODE } : {}),
    userId,
    prepId,
    topicId: topic.id,
    topicLabel: String(topic.label),
    prepTitle: String(prep.title ?? "Hazırlık"),
    mode: source.mode,
    pages: source.pages,
    examPoints: teaching?.examPoints ?? [],
    // Kardeş ünite sınırı (19 Kasım 2026, Faz 1-A §1): konunun kaynak sayfalarını paylaşan üniteler.
    scopeLine: siblingScope,
    style: sketch ? "whiteboard" : imageStyle,
    renderMode: sketch ? "sketch_reel" : "image",
    idempotencyKey: creditKey,
    ...(onStage ? { onStage } : {}),
  });
  const runShared = (onStage?: (stage: "script" | "audio" | "saving") => void) =>
    shareInFlight(`video:${userId}:${prepId}:${topicId}:${style}`, () => generate(onStage), async () => {
      const { data: twin } = await service
        .from("prep_videos")
        .select("id")
        .eq("user_id", userId)
        .eq("exam_prep_id", prepId)
        .eq("topic_id", topic.id)
        .gte("created_at", startedAt)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return twin?.id ? ({ ok: true, videoId: twin.id as string } as Awaited<ReturnType<typeof generate>>) : generate(onStage);
    });
  const afterSuccess = async (videoId: string) => {
    if (poolUnit) {
      const { data: made } = await service
        .from("prep_videos")
        .select("title, style, scenes, duration_ms")
        .eq("id", videoId)
        .maybeSingle();
      if (made && String((made.scenes as { audioPath?: string }[] | null)?.[0]?.audioPath ?? "").startsWith("video/shared/"))
        await writeSharedMedia(service, poolUnit, sharedKind, made, userId);
    }
  };

  // Kalıcı iş (1 Aralık 2026): yeni istemci `async: true` gönderir. Üretim yanıttan SONRA sunucuda sürer; ekran iş
  // kaydını (`GET`) sorar. Öğrenci sayfadan çıkıp dönse de aynı işe bağlanır; aynı konu ve tarz için çalışan iş varsa
  // yenisi başlatılmaz (ikinci kredi yok). Bitince çanda "video hazır".
  if (parsed.data.async) {
    const jobKey = videoJobKey({ userId, prepId, topicId: topic.id, style });
    const current = await readVideoJob(jobKey);
    if (videoJobRunning(current)) return NextResponse.json({ ok: true, pending: true, job: current }, { status: 202 });
    const jobStartedAt = Date.now();
    const queued: VideoJob = { status: "running", stage: "queued", startedAt: jobStartedAt };
    await writeVideoJob(jobKey, queued);
    // Yazımlar sırayla: geç kalan bir aşama yazımı "bitti" kaydının üstüne binmesin.
    let writes: Promise<void> = Promise.resolve();
    const record = (job: VideoJob) => {
      writes = writes.then(() => writeVideoJob(jobKey, job)).catch(() => undefined);
      return writes;
    };
    after(async () => {
      try {
        const outcome = await runShared((stage) => {
          void record({ status: "running", stage, startedAt: jobStartedAt });
        });
        if (!outcome.ok) {
          console.error("video_generation_failed", { code: outcome.error, reasons: outcome.reasons, async: true });
          await record({ status: "failed", error: outcome.error, startedAt: jobStartedAt, finishedAt: Date.now() });
          return;
        }
        await record({ status: "done", videoId: outcome.videoId, startedAt: jobStartedAt, finishedAt: Date.now() });
        await afterSuccess(outcome.videoId).catch(() => undefined);
        await notifyVideoReady(service, {
          userId,
          prepId,
          topicId: topic.id as string,
          topicLabel: String(topic.label),
          videoId: outcome.videoId,
        }).catch(() => undefined);
      } catch (error) {
        console.error("video_job_crashed", { cause: error instanceof Error ? error.message.slice(0, 200) : String(error) });
        await record({ status: "failed", error: "generation_failed", startedAt: jobStartedAt, finishedAt: Date.now() });
      }
    });
    return NextResponse.json({ ok: true, pending: true, job: queued }, { status: 202 });
  }

  const outcome = await runShared();
  if (!outcome.ok) {
    console.error("video_generation_failed", { code: outcome.error, reasons: outcome.reasons });
    return errorResponse(outcome.status, outcome.error, { refunded: true });
  }
  await afterSuccess(outcome.videoId);
  // Faz 6: öğrenci beklerken sayfadan ayrıldıysa çanda "video hazır" (0 maliyet; yanıtı bekletmez).
  notifyAfterResponse(() =>
    notifyVideoReady(service, { userId, prepId, topicId: topic.id as string, topicLabel: String(topic.label), videoId: outcome.videoId }),
  );
  return NextResponse.json({ ok: true, videoId: outcome.videoId });
}

const statusQuery = z.object({
  prepId: z.string().uuid(),
  topicId: z.string().uuid(),
  mode: z.enum(["image", "sketch_reel"]).optional(),
  style: z.string().optional(),
});

/**
 * Video işinin durumu (1 Aralık 2026). Salt okur: model, kredi, kilit yok. Çalışan işin gerçek aşaması, biten işin
 * video kimliği, düşen işin hata kodu; iş kaydı yoksa (başka sunucu, süresi dolmuş) çizimli videoda kayıtlı video.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-video-status", limit: 90 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const url = new URL(request.url);
  const parsed = statusQuery.safeParse({
    prepId: url.searchParams.get("prepId") ?? undefined,
    topicId: url.searchParams.get("topicId") ?? undefined,
    mode: url.searchParams.get("mode") ?? undefined,
    style: url.searchParams.get("style") ?? undefined,
  });
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { prepId } = parsed.data;
  const sketch = parsed.data.mode === "sketch_reel" || parsed.data.style === "sketch_reel";
  const style = sketch ? "sketch_reel" : resolveVideoStyle(parsed.data.style ?? "");
  const { data: prep } = await service.from("exam_preps").select("id").eq("id", prepId).eq("user_id", userId).maybeSingle();
  if (!prep) return errorResponse(404, "not_found");
  const topic = await resolvePrepTopicRow<{ id: string }>(service, prepId, parsed.data.topicId, "id");
  if (!topic) return errorResponse(404, "not_found");
  const job = await readVideoJob(videoJobKey({ userId, prepId, topicId: topic.id, style }));
  if (job && (job.status !== "running" || videoJobRunning(job))) return NextResponse.json({ ok: true, job });
  if (sketch) {
    const existing = await findStoredSketchVideo(service, { userId, prepId, topicId: topic.id });
    if (existing) return NextResponse.json({ ok: true, job: { status: "done", videoId: existing, startedAt: 0, finishedAt: 0 } });
  }
  return NextResponse.json({ ok: true, job: null });
}
