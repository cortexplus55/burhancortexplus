import { shortExamScope } from "@/lib/learning/mock-exam/short-scope";
import { TWIN_EXAM_QUESTION_COUNT } from "@/lib/learning/mock-exam/past-questions";
import { after, NextResponse } from "next/server";
import { createTimer } from "@/lib/learning/mock-exam/timing";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isPremiumUser } from "@/lib/ai/generate";
import { isAdminUser } from "@/lib/auth/roles";
import { tryPoolMockExam } from "@/lib/learning/mock-exam/pool-exam";
import { pumpMockExamJob, startDurableMockExam } from "@/lib/learning/mock-exam-durable";
import {
  MockBuildReadError,
  hasInFlightMockBuild,
  mockExamSpecKey,
  recoverStaleMockBuilds,
  runFallbackMockExam,
  type FallbackExamInput,
} from "@/lib/learning/mock-exam/fallback-exam";
import type { ChunkOutcome } from "@/lib/learning/mock-exam/fallback-chunk";
import { clampMockMinutes, MOCK_MINUTES_MAX } from "@/lib/learning/mock-exam/time-limit";
import { MOCK_CUSTOM_MAX, MOCK_CUSTOM_MIN } from "@/lib/learning/mock-exam/types";

/** Konu başına öğretmen motoru (yazar + denetim + düzeltme). Parça parça, aynı kâğıtta. */
export const maxDuration = 300;

const bodySchema = z.object({
  prepId: z.string().uuid(),
  preset: z.enum(["short", "standard", "real"]).optional(),
  scope: z.enum(["all", "topics"]).optional(),
  topicIds: z.array(z.string().uuid()).max(40).optional(),
  /** Serbest süre (dk). 0 süresiz. */
  durationMinutes: z.number().int().min(0).max(MOCK_MINUTES_MAX).optional(),
  /**
   * "Kendi sınavım" (30 Ekim 2026, Paket I #4): öğrenci gerçek sınavın soru sayısını girer (canlıda 25 soru / 60 dk
   * vardı, seçenekler yalnız 10 ve 20'ydi). Verilirse uzunluk seçeneğinin yerine geçer.
   */
  questionCount: z.number().int().min(MOCK_CUSTOM_MIN).max(MOCK_CUSTOM_MAX).optional(),
  /** "🎯 Çıkmış Sorulara Göre İkiz Sınav" (31 Ekim 2026, Paket J3 #11). */
  twin: z.boolean().optional(),
  /** Süregelen kâğıt. Yeni istek açılmaz. */
  resumeId: z.string().uuid().optional(),
  /** Bütçe bitince öğrenci aynı kâğıdı sürdürür. */
  retry: z.boolean().optional(),
});

function publishedData(recovery: { examId: string; planned: number; topicTotal: number; resumeId: string }) {
  return {
    ok: true as const,
    examId: recovery.examId,
    resumeId: recovery.resumeId,
    running: false,
    planned: recovery.planned,
    ready: recovery.topicTotal,
    note: null,
    topicsReady: recovery.topicTotal,
    topicTotal: recovery.topicTotal,
  };
}

function chunkData(result: Extract<ChunkOutcome, { ok: true }>) {
  return {
    ok: true as const,
    examId: result.examId,
    resumeId: result.resumeId,
    running: result.running,
    planned: result.promised,
    ready: result.topicsReady,
    note: null,
    topicsReady: result.topicsReady,
    topicTotal: result.topicTotal,
  };
}

function ndjsonResponse(run: (write: (line: unknown) => void) => Promise<void>, extraHeaders: Record<string, string> = {}) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (line: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        await run(write);
      } catch {
        write({ type: "done", status: 500, data: { error: "generation_failed", code: "generation_failed" } });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

/** Isıtma (3 Kasım 2026): kurulum sayfası açılınca çağrılır; kimlik/DB yok, yalnız örneği sıcak tutar. */
export async function GET() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const timer = createTimer();
  const guard = await withUser(request, { scope: "exam-mock", limit: 8, trackSharing: true, expensive: true });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return errorResponse(400, "invalid_input");
  // Faz 5 §3.2: "Hocanın İkiz Sınavı" her zaman tam 20 soru; istemcinin uzunluk seçimi yok sayılır.
  const body = parsed.data.twin === true ? { ...parsed.data, preset: undefined, questionCount: TWIN_EXAM_QUESTION_COUNT } : parsed.data;
  if (body.scope === "topics" && !body.topicIds?.length) return errorResponse(400, "invalid_input");
  if (body.preset === "short" && body.questionCount == null && !body.twin) {
    let allowed: string[] | null;
    try {
      allowed = await shortExamScope(service, userId, body);
    } catch {
      return errorResponse(503, "generation_failed");
    }
    if (allowed !== null) {
      if (!allowed.length) return errorResponse(400, "no_topics");
      body.scope = "topics";
      body.topicIds = allowed;
    }
  }
  timer.mark("guard");

  // Plus, yönetici rolü, eski kâğıt kurtarma ve süren kurulum denetimi tek round-trip'te (paralel). Kurtarma yalnız
  // bayat kurulumlara dokunur; süren kurulum denetimi yalnız taze olanlara bakar: sıra bağımlılığı yok.
  const checks = await Promise.all([
    isPremiumUser(service, userId),
    isAdminUser(service, userId),
    recoverStaleMockBuilds({
      service,
      userId,
      prepId: body.prepId,
      resumeId: body.resumeId,
      specKey: mockExamSpecKey({
        preset: body.preset,
        scope: body.scope,
        topicIds: body.topicIds,
        durationMinutes: clampMockMinutes(body.durationMinutes) ?? undefined,
        questionCount: body.questionCount,
        twin: body.twin === true || undefined,
      }),
    }),
    hasInFlightMockBuild(service, userId, body.prepId),
  ]).catch((error: unknown) => {
    if (error instanceof MockBuildReadError) return null;
    throw error;
  });
  if (!checks) return errorResponse(503, "generation_failed");
  const [premium, admin, recovery, inFlightBuild] = checks;
  timer.mark("checks");
  const fields: FallbackExamInput = {
    service,
    userId,
    isPremium: premium,
    prepId: body.prepId,
    preset: body.preset,
    scope: body.scope,
    topicIds: body.topicIds,
    durationMinutes: clampMockMinutes(body.durationMinutes) ?? undefined,
    questionCount: body.questionCount,
    twin: body.twin === true || undefined,
    resumeId: body.resumeId,
    explicitRetry: body.retry === true,
    signal: request.signal,
  };
  const stream = request.headers.get("accept")?.includes("application/x-ndjson") === true;
  if (recovery.kind === "refund_pending") return errorResponse(409, "refund_pending");
  if (recovery.kind === "published") {
    const body = publishedData(recovery);
    timer.log("recovered");
    if (stream) {
      return ndjsonResponse(async (write) => {
        write({ type: "done", status: 200, data: body });
      });
    }
    return NextResponse.json(body);
  }
  if (recovery.droppedResume) fields.resumeId = undefined;
  const inFlight = Boolean(fields.resumeId) || inFlightBuild;

  if (!inFlight) {
    // Havuz hazırlığı (3 Kasım 2026): doğrulanmış sorulardan anında kâğıt; olmazsa aşağıdaki üretim yolu.
    const pooled = await tryPoolMockExam({
      service,
      userId,
      prepId: fields.prepId,
      // Kurucu/yönetici hesabı aboneliksiz de havuz kâğıdını alır (3 Kasım 2026); ücretsiz kilit aynı.
      isPremium: fields.isPremium || admin,
      preset: fields.preset,
      scope: fields.scope,
      topicIds: fields.topicIds,
      durationMinutes: fields.durationMinutes,
      questionCount: fields.questionCount,
      twin: fields.twin,
    }, timer).catch(() => null);
    timer.mark("pool");
    if (pooled) {
      // Sorular yanıtta (3 Kasım 2026): istemci ilk soruyu sınav sayfası gelmeden çizer.
      const body = { ...publishedData({ ...pooled, resumeId: pooled.examId }), title: pooled.title, questions: pooled.questions };
      const timing = { "Server-Timing": timer.header() };
      timer.log("pool");
      if (stream) {
        return ndjsonResponse(async (write) => {
          write({ type: "done", status: 200, data: body });
        }, timing);
      }
      return NextResponse.json(body, { headers: timing });
    }
    const durable = await startDurableMockExam({
      service,
      userId,
      isPremium: fields.isPremium,
      prepId: fields.prepId,
      preset: fields.preset,
      scope: fields.scope,
      topicIds: fields.topicIds,
      durationMinutes: fields.durationMinutes,
      questionCount: fields.questionCount,
      twin: fields.twin,
    });
    if (durable && !durable.ok) {
      if (stream) {
        return ndjsonResponse(async (write) => {
          write({ type: "done", status: durable.status, data: { error: durable.error, code: durable.error, ...(durable.credit ?? {}) } });
        });
      }
      return errorResponse(durable.status, durable.error, durable.credit ?? {});
    }
    if (durable && durable.ok) {
      after(() => pumpMockExamJob(service, durable.jobId, request.signal).catch(() => undefined));
      const pendingBody = {
        ok: true as const,
        jobId: durable.jobId,
        planned: durable.planned,
        ready: durable.progress.ready,
        note: null,
        progress: durable.progress,
      };
      if (stream) {
        return ndjsonResponse(async (write) => {
          write({
            type: "progress",
            done: pendingBody.progress.ready,
            total: pendingBody.progress.promised,
            label: null,
          });
          write({ type: "done", status: 200, data: pendingBody });
        });
      }
      return NextResponse.json(pendingBody);
    }
  }

  if (stream) {
    return ndjsonResponse(async (write) => {
      const result = await runFallbackMockExam({
        ...fields,
        onProgress: (progress) =>
          write({
            type: "progress",
            done: progress.done,
            total: progress.total,
            label: progress.label ?? null,
            resumeId: progress.resumeId,
          }),
      });
      write(
        result.ok
          ? { type: "done", status: 200, data: chunkData(result) }
          : {
              type: "done",
              status: result.status,
              data: { error: result.error, code: result.error, ...(result.resumeId ? { resumeId: result.resumeId } : {}) },
            },
      );
    });
  }

  const result = await runFallbackMockExam(fields);
  if (!result.ok) return errorResponse(result.status, result.error, result.resumeId ? { resumeId: result.resumeId } : {});
  return NextResponse.json(chunkData(result));
}
