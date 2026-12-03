"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Check, LoaderCircle, RotateCcw, X } from "lucide-react";
import {
  RUNNING_JOBS_EVENT,
  RUNNING_JOBS_KEY,
  RUNNING_JOBS_POLL_MS,
  RUNNING_JOB_COPY,
  dropRunningJob,
  readRunningJobs,
  settleRunningJob,
  type RunningJob,
  type RunningJobState,
} from "@/lib/learning/running-jobs";
import "@/styles/running-jobs.css";

/** Sunucudaki işin durumu (salt okur; kredi ve model yok). Ulaşılamazsa null: bir sonraki turda yeniden sorulur. */
async function pollRunningJob(job: RunningJob): Promise<RunningJobState | { state: "done"; href: string } | null> {
  try {
    if (job.poll.type === "mock") {
      const params = new URLSearchParams({ prepId: job.poll.prepId, since: job.poll.since });
      if (job.poll.jobId) params.set("jobId", job.poll.jobId);
      const res = await fetch(`/api/learning/exam-prep/mock-exam/status?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as { state?: unknown; examId?: unknown } | null;
      if (data?.state === "published" && typeof data.examId === "string") {
        return { state: "done", href: `/deneme-sinavlari/${job.poll.prepId}/deneme/${data.examId}` };
      }
      return data?.state === "failed" ? "failed" : data?.state === "running" ? "running" : null;
    }
    if (job.poll.type === "node") {
      const res = await fetch("/api/learning/exam-prep/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prepId: job.poll.prepId,
          nodeId: job.poll.nodeId,
          action: "resume",
          attemptId: job.poll.attemptId,
          lessonFormat: 3,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as { active?: unknown; completed?: unknown; generation?: unknown; found?: unknown } | null;
      if (data?.active === true || data?.completed === true) return "done";
      if (data?.generation === "failed" || data?.found === false) return "failed";
      return "running";
    }
    if (job.poll.type === "podcast") {
      const res = await fetch(`/api/learning/exam-prep/podcast?job=${encodeURIComponent(job.poll.jobId)}`, { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as { job?: { status?: unknown } | null } | null;
      const status = data?.job?.status;
      return status === "done" ? "done" : status === "failed" ? "failed" : status === "running" ? "running" : null;
    }
    const params = new URLSearchParams({
      prepId: job.poll.prepId,
      topicId: job.poll.topicId,
      mode: job.poll.mode,
      style: job.poll.style,
    });
    const res = await fetch(`/api/learning/exam-prep/video?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { job?: { status?: unknown } | null } | null;
    const status = data?.job?.status;
    return status === "done" ? "done" : status === "failed" ? "failed" : status === "running" ? "running" : null;
  } catch {
    return null;
  }
}

/**
 * Köşedeki küçük "devam eden iş" göstergesi (3 Aralık 2026): uzun adım (podcast, video, yazılı deneme) sunucuda
 * sürerken öğrenci başka konuya ya da sohbete geçebilir; gösterge işi izler, bitince "Hazır · Aç (0 Kredi)" der. İşin
 * kendi sayfasında görünmez (o sayfa bekleme kartını gösterir). İş yoksa hiçbir şey çizilmez.
 */
export function RunningJobsIndicator() {
  const pathname = usePathname() ?? "";
  const [jobs, setJobs] = useState<RunningJob[]>([]);
  const refresh = useCallback(() => setJobs(readRunningJobs()), []);

  useEffect(() => {
    refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === RUNNING_JOBS_KEY) refresh();
    };
    window.addEventListener(RUNNING_JOBS_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(RUNNING_JOBS_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  const running = jobs.filter((job) => job.state === "running");
  const runningKey = running.map((job) => job.id).join("|");
  useEffect(() => {
    if (!runningKey) return;
    let alive = true;
    const tick = async () => {
      for (const job of readRunningJobs().filter((item) => item.state === "running")) {
        const state = await pollRunningJob(job);
        if (!alive) return;
        if (state && typeof state === "object") settleRunningJob(job.id, "done", state.href);
        else if (state === "done" || state === "failed") settleRunningJob(job.id, state);
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), RUNNING_JOBS_POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [runningKey]);

  const visible = jobs.filter((job) => job.href.split("?")[0] !== pathname);
  if (!visible.length) return null;

  return (
    <aside className="cp-running-jobs" aria-label="Devam eden işler">
      <ul>
        {visible.map((job) => (
          <li key={job.id} className="cp-running-job" data-state={job.state}>
            {job.state === "running" ? (
              <span className="cp-running-job-body" role="status" aria-live="polite">
                <LoaderCircle className="cp-running-job-spin h-4 w-4" aria-hidden />
                <span>
                  <strong>{job.label}</strong> {RUNNING_JOB_COPY.running}
                  {job.estimate ? <em> · {job.estimate}</em> : null}
                </span>
              </span>
            ) : job.state === "done" ? (
              <Link href={job.href} className="cp-running-job-body cp-running-job-ready" onClick={() => dropRunningJob(job.id)}>
                <Check className="h-4 w-4" aria-hidden />
                <span>
                  <strong>{job.label}</strong> · {RUNNING_JOB_COPY.ready}
                </span>
              </Link>
            ) : (
              <span className="cp-running-job-body" role="status">
                <RotateCcw className="h-4 w-4" aria-hidden />
                <span>
                  <strong>{job.label}</strong> · {RUNNING_JOB_COPY.failed}
                </span>
              </span>
            )}
            {job.state !== "running" ? (
              <button type="button" className="cp-running-job-close" aria-label="Kapat" onClick={() => dropRunningJob(job.id)}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </aside>
  );
}
