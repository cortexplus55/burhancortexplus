import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureTeacherAnalyses, loadPrepDocumentIds, TEACHER_ANALYSIS_WAIT_MS } from "@/lib/documents/teacher-analysis-run";
import { requestFirstLessonPrefetch } from "@/lib/learning/first-lesson-prefetch";
import { reportPrepError } from "@/lib/observability/prep-error";
import { FIRST_LESSON_RETRY_REASONS, jobOrigin, PREP_ENGINE_JOBS_FLAG, type PrepJobKind } from "@/lib/learning/prep-jobs-core";
import type { PrepJobHandler, PrepJobRow } from "@/lib/learning/prep-jobs";
import { runSpineBuildJob } from "@/lib/learning/spine/spine-run";
import { NEXT_STEP_RETRY_REASONS, requestNextStepPrefetch } from "@/lib/learning/next-step-prefetch";

/**
 * Kuyruk işleri (Hazırlık Motoru Aşama 1). `first_lesson`: kurulumun `after()` içinde yaptığı işin aynısı (belgenin
 * öğretmen analizini en çok 45 sn bekle, sonra ilk dersin önden yazımını iste). Geçici sonuç (okuma düştü, işaret
 * yazılamadı, istek atılamadı) atar ve iş yeniden denenir; uygunluk kararı (ikinci hazırlık, kredi, sigorta …) işi bitirir.
 */
export async function runFirstLessonJob(service: SupabaseClient, job: PrepJobRow): Promise<void> {
  const origin = jobOrigin(job.payload);
  if (!origin) throw new Error("invalid_origin");
  const documentIds = await loadPrepDocumentIds(service, job.prep_id).catch((error: unknown) => {
    reportPrepError(error, { step: "prep_jobs", code: "prep_documents_read_failed", prepId: job.prep_id }, PREP_ENGINE_JOBS_FLAG);
    return [] as string[];
  });
  if (documentIds.length) {
    await Promise.race([
      ensureTeacherAnalyses(service, { userId: job.user_id, documentIds }).catch((error: unknown) =>
        reportPrepError(error, { step: "prep_jobs", code: "teacher_analysis_failed", prepId: job.prep_id }, PREP_ENGINE_JOBS_FLAG),
      ),
      new Promise((resolve) => setTimeout(resolve, TEACHER_ANALYSIS_WAIT_MS)),
    ]);
  }
  const decision = await requestFirstLessonPrefetch(service, { origin, userId: job.user_id, prepId: job.prep_id });
  if (!decision.ok && FIRST_LESSON_RETRY_REASONS.includes(decision.reason)) throw new Error(decision.reason);
}

/**
 * `next_step` (Aşama 5, bayrak prep_engine_prefetch): yolun bir sonraki adımını önden yazdırır. Geçici sonuç (okuma
 * düştü, işaret yazılamadı, istek atılamadı) atar ve iş yeniden denenir; uygunluk kararı (açıldı, sınır, kredi …) işi bitirir.
 */
export async function runNextStepJob(service: SupabaseClient, job: PrepJobRow): Promise<void> {
  const origin = jobOrigin(job.payload);
  const nodeId = job.payload && typeof job.payload === "object" ? (job.payload as { nodeId?: unknown }).nodeId : null;
  if (!origin || typeof nodeId !== "string") throw new Error("invalid_payload");
  const decision = await requestNextStepPrefetch(service, { origin, userId: job.user_id, prepId: job.prep_id, nodeId });
  if (!decision.ok && NEXT_STEP_RETRY_REASONS.includes(decision.reason)) throw new Error(decision.reason);
}

export const PREP_JOB_HANDLERS: Record<PrepJobKind, PrepJobHandler> = {
  first_lesson: runFirstLessonJob,
  spine_build: runSpineBuildJob,
  next_step: runNextStepJob,
};
