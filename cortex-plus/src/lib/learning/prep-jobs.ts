import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { reportPrepError } from "@/lib/observability/prep-error";
import {
  isPrepJobKind,
  PREP_ENGINE_JOBS_FLAG,
  PREP_JOB_BATCH,
  prepJobKey,
  prepJobsUnavailable,
  type PrepJobKind,
} from "@/lib/learning/prep-jobs-core";

/**
 * Hazırlık Motoru Aşama 1 (12 Aralık 2026): arka plan üretimini `after()` yerine kalıcı kuyruğa taşır. `after()`
 * işlev sonlanınca (zaman aşımı, yeniden başlatma) iz bırakmadan kaybolur; kuyruktaki iş kalır, süresi dolan kira
 * geri alınır, 30 sn / 2 dk / 10 dk arayla yeniden denenir, 4. başarısızlıkta "dead" olur ve Sentry'ye düşer.
 *
 * Bayrak `prep_engine_jobs` (pilot listesi dahil) kapalıyken hiçbir şey yazılmaz; çağıran bugünkü yolu koşar.
 */

export type PrepJobRow = {
  id: string;
  prep_id: string;
  user_id: string;
  kind: string;
  payload: unknown;
  attempts: number;
};

export type PrepJobHandler = (service: SupabaseClient, job: PrepJobRow) => Promise<void>;

/**
 * Bayrak açıksa işi kuyruğa yazar. Aynı anahtarlı iş varsa ikincisi yazılmaz (yine "kuyrukta" sayılır).
 * Dönüş: true → iş kuyrukta, çağıran bugünkü yolu koşmaz; false → bayrak kapalı ya da yazılamadı, bugünkü yol.
 * Asla atmaz.
 */
export async function queuePrepJob(
  service: SupabaseClient,
  input: {
    kind: PrepJobKind;
    prepId: string;
    userId: string;
    step?: string | null;
    payload?: Record<string, unknown>;
    /** İşin kendi bayrağı (ör. `prep_spine_shadow`): kuyruk bayrağıyla birlikte açık olmalı. */
    requireFlag?: string;
  },
): Promise<boolean> {
  try {
    if (!(await isFeatureEnabled(service, PREP_ENGINE_JOBS_FLAG, input.userId))) return false;
    if (input.requireFlag && !(await isFeatureEnabled(service, input.requireFlag, input.userId))) return false;
    const { error } = await service.from("prep_jobs").upsert(
      {
        prep_id: input.prepId,
        user_id: input.userId,
        kind: input.kind,
        dedupe_key: prepJobKey(input.prepId, input.kind, input.step),
        payload: input.payload ?? {},
      },
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    );
    if (error) {
      if (!prepJobsUnavailable(error)) {
        reportPrepError(error, { step: "prep_jobs", code: "prep_job_enqueue_failed", prepId: input.prepId, extra: { kind: input.kind } }, PREP_ENGINE_JOBS_FLAG);
      }
      return false;
    }
    return true;
  } catch (error) {
    reportPrepError(error, { step: "prep_jobs", code: "prep_job_enqueue_failed", prepId: input.prepId, extra: { kind: input.kind } }, PREP_ENGINE_JOBS_FLAG);
    return false;
  }
}

export type PrepJobsRunSummary = {
  available: boolean;
  released: number;
  claimed: number;
  done: number;
  retried: number;
  dead: number;
};

function deadReport(job: { id: string; prep_id: string; kind: string }, cause: string): void {
  reportPrepError(
    new Error(`prep_job_dead: ${cause}`),
    { step: "prep_jobs", code: "prep_job_dead", prepId: job.prep_id, extra: { kind: job.kind, jobId: job.id } },
    PREP_ENGINE_JOBS_FLAG,
  );
}

function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "failed";
  return message.slice(0, 500) || "failed";
}

/**
 * Dakikalık işçi turu: önce süresi dolan kiraları geri alır, sonra sırası gelen işleri sahiplenip aynı anda koşar.
 * Tablo ya da işlev yoksa (göç uygulanmadı) `available: false` döner, hata değildir. Asla atmaz.
 */
export async function runPrepJobs(
  service: SupabaseClient,
  handlers: Partial<Record<PrepJobKind, PrepJobHandler>>,
  options: { batch?: number } = {},
): Promise<PrepJobsRunSummary> {
  const summary: PrepJobsRunSummary = { available: true, released: 0, claimed: 0, done: 0, retried: 0, dead: 0 };
  try {
    const released = await service.rpc("release_expired_prep_jobs");
    if (released.error) {
      if (prepJobsUnavailable(released.error)) return { ...summary, available: false };
      reportPrepError(released.error, { step: "prep_jobs", code: "prep_job_release_failed" }, PREP_ENGINE_JOBS_FLAG);
    } else {
      const rows = (released.data ?? []) as Array<{ job_id: string; job_prep_id: string; job_kind: string; new_status: string }>;
      summary.released = rows.length;
      for (const row of rows) {
        if (row.new_status === "dead") {
          summary.dead += 1;
          deadReport({ id: row.job_id, prep_id: row.job_prep_id, kind: row.job_kind }, "lease_expired");
        }
      }
    }

    const claimed = await service.rpc("claim_prep_jobs", { p_batch: options.batch ?? PREP_JOB_BATCH });
    if (claimed.error) {
      if (prepJobsUnavailable(claimed.error)) return { ...summary, available: false };
      reportPrepError(claimed.error, { step: "prep_jobs", code: "prep_job_claim_failed" }, PREP_ENGINE_JOBS_FLAG);
      return summary;
    }
    const jobs = (claimed.data ?? []) as PrepJobRow[];
    summary.claimed = jobs.length;

    await Promise.all(
      jobs.map(async (job) => {
        let ok = true;
        let cause: string | null = null;
        try {
          const handler = isPrepJobKind(job.kind) ? handlers[job.kind] : undefined;
          if (!handler) throw new Error(`unknown_kind:${job.kind}`);
          await handler(service, job);
        } catch (error) {
          ok = false;
          cause = shortMessage(error);
        }
        const finished = await service.rpc("finish_prep_job", { p_id: job.id, p_ok: ok, p_error: cause });
        if (finished.error) {
          reportPrepError(finished.error, { step: "prep_jobs", code: "prep_job_finish_failed", prepId: job.prep_id, extra: { kind: job.kind } }, PREP_ENGINE_JOBS_FLAG);
          return;
        }
        const status = finished.data as string | null;
        if (status === "done") summary.done += 1;
        else if (status === "queued") summary.retried += 1;
        else if (status === "dead") {
          summary.dead += 1;
          deadReport(job, cause ?? "failed");
        }
      }),
    );
    return summary;
  } catch (error) {
    reportPrepError(error, { step: "prep_jobs", code: "prep_job_run_failed" }, PREP_ENGINE_JOBS_FLAG);
    return summary;
  }
}
