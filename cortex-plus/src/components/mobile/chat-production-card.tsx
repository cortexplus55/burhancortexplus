"use client";

import { studioScreen } from "@/lib/studio-screen";
import { ProductionArt } from "./material-preview";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { estimateLabel } from "@/lib/credits/config";
import { DEFAULT_PODCAST_LENGTH } from "@/lib/learning/podcast-formats";
import { useRunningJobs } from "@/components/learning/use-running-jobs";
import {
  announceInsufficientCredits,
  insufficientCreditsDetail,
  isInsufficientCreditsCode,
  stepEstimateLabel,
} from "@/lib/learning/path-step-access";
import {
  PRODUCTION_FAILED,
  PRODUCTION_NAME,
  PRODUCTION_READY_LABEL,
  PRODUCTION_STARTING,
  podcastStageLine,
  productionCost,
  productionCreateLabel,
  productionReadyHref,
  videoStageLine,
  type ProductionTarget,
} from "@/lib/mobile/chat-production";
import "@/styles/mobile.css";

const POLL_MS = 2_500;

type State =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "running"; jobId: string; stage: string | null }
  | { kind: "ready"; href: string }
  | { kind: "failed"; message: string };

/**
 * Sohbette üretim isteği kartı (10 Aralık 2026, mobil PR-6; yalnız uygulamada): iş, hazırlık ve konu, tek düğme
 * "Oluştur · X Kredi". Bugünkü uçlar ve kredi yolu: podcast arka plan işi (`background: true`), video kalıcı işi
 * (`async: true`). Aşama satırı yalnız iş kaydından; bitince "Hazır · Aç (0 Kredi)". Kredi yetmezse tek "Yetersiz
 * Kredi" penceresi. Köşedeki gösterge de aynı işi izler (sayfadan çıkılabilir).
 */
export function ChatProductionCard({
  target,
  context,
}: {
  target: ProductionTarget;
  context: string;
}) {
  const { dropRunningJob, settleRunningJob, trackRunningJob } = useRunningJobs();
  const [state, setState] = useState<State>({ kind: "idle" });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const runningId =
    target.job === "podcast"
      ? `podcast:${target.prepId}:${target.topicId}:${DEFAULT_PODCAST_LENGTH}`
      : `video:${target.topicId}:sketch_reel`;

  async function start() {
    setState({ kind: "starting" });
    try {
      if (target.job === "podcast") {
        const statusId = crypto.randomUUID();
        const res = await fetch("/api/learning/exam-prep/podcast", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            prepId: target.prepId,
            topicId: target.topicId,
            length: DEFAULT_PODCAST_LENGTH,
            clientRequestId: crypto.randomUUID(),
            statusId,
            background: true,
          }),
        });
        const body = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!alive.current) return;
        if (res.status === 402) return refuse(body);
        if (res.status === 202 && body.pending) {
          trackRunningJob({
            id: runningId,
            label: PRODUCTION_NAME.podcast,
            href: productionReadyHref(target),
            estimate: stepEstimateLabel("podcast"),
            poll: { type: "podcast", jobId: statusId },
          });
          setState({ kind: "running", jobId: statusId, stage: null });
          return;
        }
        // Önbellekten hazır geldi (aynı konu daha önce üretilmiş): 0 Kredi ile açılır.
        if (res.ok && Array.isArray(body.chapters))
          return setState({ kind: "ready", href: productionReadyHref(target) });
        return setState({ kind: "failed", message: PRODUCTION_FAILED });
      }
      const res = await fetch("/api/learning/exam-prep/video", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prepId: target.prepId,
          topicId: target.topicId,
          style: "sketch_reel",
          mode: "sketch_reel",
          clientRequestId: crypto.randomUUID(),
          async: true,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        videoId?: string;
        code?: string;
        job?: { status?: string; stage?: string };
      };
      if (!alive.current) return;
      if (res.status === 402) return refuse(body as Record<string, unknown>);
      if (res.ok && body.videoId)
        return setState({
          kind: "ready",
          href: productionReadyHref(target, body.videoId),
        });
      if (res.status === 202 && body.job?.status === "running") {
        trackRunningJob({
          id: runningId,
          label: PRODUCTION_NAME.video,
          href: productionReadyHref(target),
          estimate: estimateLabel("sketch_video"),
          poll: {
            type: "video",
            prepId: target.prepId,
            topicId: target.topicId,
            mode: "sketch_reel",
            style: "sketch_reel",
          },
        });
        setState({
          kind: "running",
          jobId: target.topicId,
          stage: videoStageLine(body.job.stage),
        });
        return;
      }
      setState({ kind: "failed", message: PRODUCTION_FAILED });
    } catch {
      if (alive.current)
        setState({ kind: "failed", message: PRODUCTION_FAILED });
    }
  }

  function refuse(body: Record<string, unknown>) {
    if (isInsufficientCreditsCode(body.code ?? body.error)) {
      announceInsufficientCredits(
        insufficientCreditsDetail(body, productionCost(target.job)),
      );
    }
    setState({ kind: "idle" });
  }

  // İş kaydını yokla: aşama satırı ve bitiş yalnız buradan.
  const runningJob = state.kind === "running" ? state.jobId : null;
  useEffect(() => {
    if (!runningJob) return;
    let stop = false;
    const tick = async () => {
      try {
        if (target.job === "podcast") {
          const [jobRes, stageRes] = await Promise.all([
            fetch(
              `/api/learning/exam-prep/podcast?job=${encodeURIComponent(runningJob)}`,
              { cache: "no-store" },
            ),
            fetch(
              `/api/learning/exam-prep/podcast/status?id=${encodeURIComponent(runningJob)}`,
              { cache: "no-store" },
            ),
          ]);
          const job = (
            (await jobRes.json().catch(() => null)) as {
              job?: { status?: string; error?: string } | null;
            } | null
          )?.job;
          const stage = (
            (await stageRes.json().catch(() => null)) as {
              status?: unknown;
            } | null
          )?.status;
          if (stop) return;
          if (job?.status === "done") {
            dropRunningJob(runningId);
            return setState({
              kind: "ready",
              href: productionReadyHref(target),
            });
          }
          if (job?.status === "failed") {
            settleRunningJob(runningId, "failed");
            if (isInsufficientCreditsCode(job.error))
              return refuse({ code: job.error });
            return setState({ kind: "failed", message: PRODUCTION_FAILED });
          }
          setState((prev) =>
            prev.kind === "running"
              ? { ...prev, stage: podcastStageLine(stage) ?? prev.stage }
              : prev,
          );
          return;
        }
        const params = new URLSearchParams({
          prepId: target.prepId,
          topicId: target.topicId,
          mode: "sketch_reel",
          style: "sketch_reel",
        });
        const res = await fetch(
          `/api/learning/exam-prep/video?${params.toString()}`,
          { cache: "no-store" },
        );
        const view = (
          (await res.json().catch(() => null)) as {
            job?: { status?: string; stage?: string; videoId?: string } | null;
          } | null
        )?.job;
        if (stop || !res.ok) return;
        if (view?.status === "done") {
          dropRunningJob(runningId);
          return setState({
            kind: "ready",
            href: productionReadyHref(target, view.videoId),
          });
        }
        if (view?.status === "failed") {
          settleRunningJob(runningId, "failed");
          return setState({ kind: "failed", message: PRODUCTION_FAILED });
        }
        if (view?.status === "running") {
          setState((prev) =>
            prev.kind === "running"
              ? { ...prev, stage: videoStageLine(view.stage) ?? prev.stage }
              : prev,
          );
        }
      } catch {
        // Bağlantı dalgalanması: sonraki yoklamada yeniden.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
    // Hedef kartın ömrü boyunca sabit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningJob]);

  return (
    <section
      {...studioScreen(target.job === "video" ? 88 : 87)} className="cxm-prod"
      aria-label={`${PRODUCTION_NAME[target.job]} isteği`}
      data-production={target.job}
    >
      {state.kind === "idle" ? <ProductionArt video={target.job === "video"} /> : null}
      <div className="cxm-prod-head">
        <strong>{PRODUCTION_NAME[target.job]}</strong>
        <span>{context}</span>
        <span className="cxm-prod-meta">1 konu</span>
      </div>
      {state.kind === "idle" ? (
        <button
          type="button"
          className="cxm-flow-primary"
          onClick={() => void start()}
        >
          {productionCreateLabel(target.job)}
        </button>
      ) : null}
      {state.kind === "starting" || state.kind === "running" ? (
        <p className="cxm-prod-stage" role="status" aria-live="polite">
          <Loader2 aria-hidden className="animate-spin" />
          {state.kind === "starting"
            ? PRODUCTION_STARTING
            : (state.stage ?? PRODUCTION_STARTING)}
        </p>
      ) : null}
      {state.kind === "ready" ? (
        <Link href={state.href} className="cxm-flow-primary cxm-prod-open">
          {PRODUCTION_READY_LABEL}
        </Link>
      ) : null}
      {state.kind === "failed" ? (
        <>
          <p className="cxm-prod-stage" role="status">
            {state.message}
          </p>
          <button
            type="button"
            className="cxm-flow-more"
            onClick={() => void start()}
          >
            Yeniden dene
          </button>
        </>
      ) : null}
    </section>
  );
}
