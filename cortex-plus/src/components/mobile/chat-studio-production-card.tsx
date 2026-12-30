"use client";

import { studioScreen } from "@/lib/studio-screen";
import { ProductionArt } from "./material-preview";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { estimateLabel } from "@/lib/credits/config";
import { isPodcastRefund, isPodcastReview, podcastRetryPrice, PODCAST_REVIEW } from "@/lib/learning/podcast-retry";
import { DEFAULT_PODCAST_LENGTH } from "@/lib/learning/podcast-formats";
import {
  announceInsufficientCredits,
  insufficientCreditsDetail,
  isInsufficientCreditsCode,
} from "@/lib/learning/path-step-access";
import {
  PRODUCTION_FAILED,
  PRODUCTION_NAME,
  PRODUCTION_PREPARING,
  PRODUCTION_READY_LABEL,
  productionCost,
  productionCreateLabel,
  studioPodcastBody,
  studioPodcastReadyHref,
  type StudioPodcastTarget,
} from "@/lib/mobile/chat-production";
import "@/styles/mobile.css";

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "review" }
  | { kind: "ready"; href: string }
  | { kind: "failed"; refunded?: boolean };

/**
 * Sohbette birden çok konulu podcast isteği (10 Aralık 2026; yalnız uygulamada): Çalışma Stüdyosu'nun podcast ucu
 * konu listesiyle, bugünkü kredi yolundan (15 Kredi, ses dahil). Uç eşzamanlı ve iş kaydı tutmadığı için kart aşama
 * uydurmaz: "Hazırlanıyor" ve ortalama süre. Bitince kayıtlı podcast 0 Kredi ile açılır; iade yalnızca doğrulandığında gösterilir.
 */
export function ChatStudioProductionCard({ target, context }: { target: StudioPodcastTarget; context: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [retryPrice, setRetryPrice] = useState<number>();
  const alive = useRef(true);
  const requestId = useRef<string | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function start() {
    setState({ kind: "running" });
    try {
      const checkOnly = state.kind === "failed" && !state.refunded;
      requestId.current ??= crypto.randomUUID();
      const res = await fetch("/api/learning/podcast/generate", {
        method: "POST",
        headers: { "content-type": "application/json", ...(checkOnly ? { "X-Podcast-Check": "1" } : {}) },
        body: JSON.stringify({ ...studioPodcastBody(target, DEFAULT_PODCAST_LENGTH), clientRequestId: requestId.current, approvedCredits: retryPrice }),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!alive.current) return;
      if (res.status === 402) {
        if (isInsufficientCreditsCode(body.code ?? body.error)) {
          announceInsufficientCredits(insufficientCreditsDetail(body, productionCost("podcast")));
        }
        return setState({ kind: "idle" });
      }
      if (res.ok && Array.isArray(body.chapters)) {
        const podcastId = typeof body.podcastId === "string" ? body.podcastId : null;
        return setState({ kind: "ready", href: studioPodcastReadyHref(podcastId) });
      }
      if (isPodcastReview(res.status, body, requestId.current)) return setState({ kind: "review" });
      const closed = isPodcastRefund(res.status, body, requestId.current);
      if (closed || (retryPrice !== undefined && body.code === "price_changed")) {
        const price = await podcastRetryPrice();
        if (!alive.current) return;
        if (price !== undefined) {
          if (closed) requestId.current = null;
          setRetryPrice(price);
          return setState(closed ? { kind: "failed", refunded: true } : { kind: "idle" });
        }
      }
      setState({ kind: "failed" });
    } catch {
      if (alive.current) setState({ kind: "failed" });
    }
  }

  const estimate = estimateLabel("podcast");
  // Sohbet bağlantısının bağlamı "Hazırlık · N konu"; konu sayısı kartta ayrıca yazıyor, iki kez görünmesin.
  const shownContext = context.replace(/ · \d+ konu$/, "");
  return (
    <section {...studioScreen(87)} className="cxm-prod" aria-label={`${PRODUCTION_NAME.podcast} isteği`} data-production="podcast-topics">
      {state.kind === "idle" ? <ProductionArt video={false} /> : null}
      <div className="cxm-prod-head">
        <strong>{PRODUCTION_NAME.podcast}</strong>
        <span>{shownContext}</span>
        <span className="cxm-prod-meta">{target.topics.length} konu</span>
      </div>
      <ul className="cxm-prod-topics" aria-label="Konular">
        {target.topics.map((topic) => (
          <li key={topic}>{topic}</li>
        ))}
      </ul>
      {state.kind === "idle" ? (
        <button type="button" className="cxm-flow-primary" onClick={() => void start()}>
          {retryPrice === undefined ? productionCreateLabel("podcast") : "Oluştur · " + retryPrice + " Kredi"}
        </button>
      ) : null}
      {state.kind === "running" ? (
        <p className="cxm-prod-stage" role="status" aria-live="polite">
          <Loader2 aria-hidden className="animate-spin" />
          {estimate ? `${PRODUCTION_PREPARING} · ${estimate}` : PRODUCTION_PREPARING}
        </p>
      ) : null}
      {state.kind === "ready" ? (
        <Link href={state.href} className="cxm-flow-primary cxm-prod-open">
          {PRODUCTION_READY_LABEL}
        </Link>
      ) : null}
      {state.kind === "review" ? <p className="cxm-prod-stage" role="status">{PODCAST_REVIEW}</p> : null}
      {state.kind === "failed" ? (
        <>
          <p className="cxm-prod-stage" role="status">
            {state.refunded ? PRODUCTION_FAILED : "Podcast açılamadı. Kredi durumunu işlem geçmişinden kontrol edebilirsin."}
          </p>
          <button type="button" className="cxm-flow-more" onClick={() => void start()}>
            {state.refunded ? "Yeni podcast oluştur · " + retryPrice + " Kredi" : "Yeniden dene"}
          </button>
        </>
      ) : null}
    </section>
  );
}
