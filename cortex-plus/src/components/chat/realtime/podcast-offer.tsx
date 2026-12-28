"use client";

import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { PODCAST_FORMAT_OPTIONS, podcastMinutesLabel } from "@/lib/learning/podcast-formats";
import { normalizeChapters } from "@/lib/learning/podcast-script";
import { studioPodcastReadyHref } from "@/lib/mobile/chat-production";
import { resolveDeckTopic, type PodcastCommand } from "@/lib/tutor/deck-intent";
import type { DeckRequest } from "@/lib/tutor/deck-types";

type Quote = { price: number; total: number };
type Phase = "quote" | "ready" | "running" | "failed" | "unavailable" | "saved";

type Snapshot = { phase: Phase; quote: Quote | null; saved: string };

// Teklif, sesli görüşmeden sohbete ve küçültülmüş derse taşınır. Tek
// işlemi ChatPanel tutar. Pencere değişse de bekleyen istek aynı kalır.
function newSession(operationId: string | undefined) {
  let state: Snapshot = { phase: "quote", quote: null, saved: "" };
  const watchers = new Set<() => void>();
  let fetching = false;
  return {
    operationId,
    get: () => state,
    subscribe(fn: () => void) {
      watchers.add(fn);
      return () => { watchers.delete(fn); };
    },
    async loadQuote() {
      if (fetching || state.phase !== "quote") return;
      fetching = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch("/api/learning/podcast/generate", { cache: "no-store", signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !Number.isSafeInteger(body?.price) || body.price < 0 ||
          !Number.isSafeInteger(body.total) || body.total < 0) throw new Error();
        this.update({ quote: { price: body.price, total: body.total }, phase: "ready" });
      } catch {
        this.update({ phase: "unavailable", quote: null });
      } finally {
        clearTimeout(timer);
        fetching = false;
      }
    },
    update(change: Partial<Snapshot>) {
      state = { ...state, ...change };
      watchers.forEach(fn => fn());
    },
  };
}

export function usePodcastSession(operationId?: string) {
  return useMemo(() => newSession(operationId), [operationId]);
}

export function PodcastOffer({ request, command, close, onStart, session }: {
  request: DeckRequest;
  command: PodcastCommand;
  close: () => void;
  onStart: () => void;
  session: ReturnType<typeof newSession>;
}) {
  const { phase, quote, saved } = useSyncExternalStore(session.subscribe, session.get, session.get);
  const topic = command.pdf ? "Seçili PDF" : resolveDeckTopic(command, request.history);
  const format = PODCAST_FORMAT_OPTIONS.find(option => option.id === command.length);
  const valid = session.operationId === request.operationId && Boolean(request.documentId) === command.pdf && Boolean(topic && topic.length >= 3);
  useEffect(() => {
    if (valid && phase === "quote") void session.loadQuote();
  }, [valid, phase, session]);

  if (!valid || !format) return null;
  async function start() {
    if (!quote || phase !== session.get().phase || (phase !== "ready" && phase !== "failed")) return;
    session.update({ phase: "running" });
    onStart();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 310000);
    try {
      const res = await fetch("/api/learning/podcast/generate", {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, documentId: request.documentId, length: command.length,
          clientRequestId: request.operationId, approvedCredits: quote.price }),
      });
      const data = await res.json();
      if (!res.ok && (data?.code === "price_changed" || res.status === 402)) {
        session.update({ phase: "unavailable", quote: null });
        return;
      }
      if (!res.ok || typeof data?.podcastId !== "string" || !/^[a-f0-9-]{36}$/i.test(data.podcastId) ||
          !data.title?.trim() || !normalizeChapters(data.chapters).length || data.length !== command.length ||
          (request.documentId ? data.source?.kind !== "document" || data.source.documentId !== request.documentId
            : data.source?.kind !== "topic")) throw new Error();
      session.update({ phase: "saved", saved: studioPodcastReadyHref(data.podcastId) });
    } catch {
      session.update({ phase: "failed" });
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <div className="min-w-0 shrink-0 text-sm" role="group" aria-label="Podcast isteği">
      <p className="truncate" title={topic ?? ""}>{topic}</p>
      <p>{format.label} · {podcastMinutesLabel(command.length)} · {command.length === "ozet" || command.length === "basit" ? "Ada" : "Ada ve Kerem"}</p>
      {phase === "quote" ? <p role="status">Ücret kontrol ediliyor…</p> : null}
      {phase === "running" ? <p role="status">Podcast hazırlanıyor… Derse devam edebilirsin.</p> : null}
      {phase === "failed" ? <p role="status">Kayıt doğrulanamadı. Aynı işlemi tekrar kontrol edebilirsin.</p> : null}
      {phase === "ready" && quote ? <p>Bakiye {quote.total} Kredi · İşlem sonrası {Math.max(0, quote.total - quote.price)} Kredi</p> : null}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        {phase === "unavailable" ? (
          <button type="button" className="cx-deck-retry" onClick={() => session.update({ phase: "quote" })}>Ücreti tekrar kontrol et</button>
        ) : null}
        {(phase === "ready" || phase === "failed") && quote ? (
          <button type="button" className="cx-deck-retry" disabled={phase === "ready" && quote.total < quote.price} onClick={() => void start()}>
            {phase === "failed" ? "Aynı isteği tekrar dene" : quote.total < quote.price ? "Kredi yetersiz" : "Podcast hazırla"} · {quote.price} Kredi
          </button>
        ) : null}
        {phase === "saved" ? <Link className="cx-deck-retry" href={saved}>Kayıtlı podcast’i aç</Link> : null}
        {phase !== "running" ? <button type="button" className="min-h-11 px-2" onClick={close}>
          {phase === "saved" || phase === "failed" ? "Derse dön" : "Vazgeç"}
        </button> : null}
      </div>
    </div>
  );
}
