"use client";

import { isPodcastRefund, isPodcastReview, PODCAST_REVIEW } from "@/lib/learning/podcast-retry";

import Link from "next/link";
import { OperationCost } from "@/components/credits/operation-cost";
import { CREDIT_COSTS, creditLabel } from "@/lib/credits/config";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PODCAST_FORMAT_OPTIONS, podcastMinutesLabel } from "@/lib/learning/podcast-formats";
import { normalizeChapters } from "@/lib/learning/podcast-script";
import { studioPodcastReadyHref } from "@/lib/mobile/chat-production";
import { resolveDeckTopic, type PodcastCommand } from "@/lib/tutor/deck-intent";
import type { DeckRequest } from "@/lib/tutor/deck-types";

type Quote = { price: number; total: number; weakTopics?: string[] };
type Phase = "quote" | "ready" | "running" | "failed" | "refunded" | "review" | "unavailable" | "saved" | "no-focus" | "focus-changed";

type Snapshot = { phase: Phase; quote: Quote | null; saved: string; attemptId?: string; choice?: PodcastCommand["length"] };

// Teklif, sesli görüşmeden sohbete ve küçültülmüş derse taşınır. Tek
// işlemi ChatPanel tutar. Pencere değişse de bekleyen istek aynı kalır.
function newSession(operationId: string | undefined) {
  let state: Snapshot = { phase: "quote", quote: null, saved: "", attemptId: operationId };
  const watchers = new Set<() => void>();
  let fetching = false;
  return {
    operationId,
    get: () => state,
    subscribe(fn: () => void) {
      watchers.add(fn);
      return () => { watchers.delete(fn); };
    },
    async loadQuote(weakDocumentId?: string) {
      if (fetching || state.phase !== "quote") return;
      fetching = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const query = weakDocumentId ? "?weakDocumentId=" + encodeURIComponent(weakDocumentId) : "";
        const res = await fetch("/api/learning/podcast/generate" + query, { cache: "no-store", signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !Number.isSafeInteger(body?.price) || body.price < 0 ||
          !Number.isSafeInteger(body.total) || body.total < 0) throw new Error();
        const weakTopics = weakDocumentId ? body.weakTopics : undefined;
        if (weakDocumentId) {
          if (!Array.isArray(weakTopics) || weakTopics.length > 3 ||
              weakTopics.some(title => typeof title !== "string" || !title.trim())) throw new Error();
          if (!weakTopics.length) return this.update({ quote: null, phase: "no-focus" });
        }
        this.update({ quote: { price: body.price, total: body.total, weakTopics }, phase: "ready" });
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

export function PodcastOffer({ request, command, close, onStart, session, actionClass = "cx-deck-retry" }: {
  request: DeckRequest;
  command: PodcastCommand;
  actionClass?: string;
  close: () => void;
  onStart: () => void;
  session: ReturnType<typeof newSession>;
}) {
  const snapshot = useSyncExternalStore(session.subscribe, session.get, session.get);
  const { phase, quote, saved, attemptId, choice } = snapshot;
  const [editing, setEditing] = useState(false);
  const topic = command.pdf ? "Seçili PDF" : resolveDeckTopic(command, request.history);
  const length = choice ?? command.length;
  const format = PODCAST_FORMAT_OPTIONS.find(option => option.id === length);
  const valid = session.operationId === request.operationId && Boolean(request.documentId) === command.pdf && Boolean(topic && topic.length >= 3);
  useEffect(() => {
    if (valid && phase === "quote") void session.loadQuote(command.weakFocus ? request.documentId : undefined);
  }, [valid, phase, session, command.weakFocus, request.documentId]);

  if (!valid || !format) return null;
  function choose(next?: string) {
    if (phase !== "ready" || session.get() !== snapshot) return;
    if (!next) return session.update({ choice: undefined });
    const option = PODCAST_FORMAT_OPTIONS.find(item => item.id === next);
    if (option) session.update({ choice: option.id });
  }

  async function start() {
    if (!quote || Boolean(command.weakFocus) !== Boolean(quote.weakTopics) ||
        session.get() !== snapshot || (phase !== "ready" && phase !== "failed")) return;
    // Oturum kimliği pencere değişiminde sabittir. Yeni ücretli kimlik yalnız açık onayla oluşur.
    if (phase === "failed" && !attemptId) return;
    const clientRequestId = attemptId ?? crypto.randomUUID();
    session.update({ phase: "running", attemptId: clientRequestId, choice: length });
    setEditing(false);
    onStart();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 310000);
    try {
      const res = await fetch("/api/learning/podcast/generate", {
        method: "POST", signal: controller.signal, headers: {
          "Content-Type": "application/json", ...(phase === "failed" ? { "X-Podcast-Check": "1" } : {}),
        },
        body: JSON.stringify({ topic, documentId: request.documentId, length,
          clientRequestId, approvedCredits: quote.price, weakTopics: quote.weakTopics }),
      });
      const data = await res.json();
      if (isPodcastReview(res.status, data, clientRequestId)) {
        session.update({ phase: "review", quote: null });
        return;
      }
      if (isPodcastRefund(res.status, data, clientRequestId)) {
        session.update({ phase: "refunded", quote: null, attemptId: undefined });
        return;
      }
      if (!res.ok && command.weakFocus && (data?.code === "focus_changed" || data?.code === "document_not_ready")) {
        session.update({ phase: "focus-changed", quote: null });
        return;
      }
      if (!res.ok && (data?.code === "price_changed" || res.status === 402)) {
        session.update({ phase: "unavailable", quote: null });
        return;
      }
      if (!res.ok || typeof data?.podcastId !== "string" || !/^[a-f0-9-]{36}$/i.test(data.podcastId) ||
          !data.title?.trim() || !normalizeChapters(data.chapters).length || data.length !== length ||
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
      <p className="truncate" title={topic ?? ""}>{command.weakFocus ? "Seçili PDF · Eksiklerim" : topic}</p>
      {quote?.weakTopics ? <p className="break-words">{quote.weakTopics.join(" · ")}</p> : null}
      <p aria-live="polite">{format.label} · {podcastMinutesLabel(length)} · {length === "ozet" || length === "basit" ? "Ada" : "Ada ve Kerem"}</p>
      {phase === "ready" && quote && <>
        <button type="button" className="min-h-11 underline underline-offset-4" aria-expanded={editing}
          onClick={() => setEditing(!editing)}>{editing ? "Ayarları kapat" : "Ayarları değiştir"}</button>
        {editing && <>
          <select aria-label="Tür ve süre" className="block min-h-11 w-full rounded-xl border bg-transparent px-2"
            value={length} onChange={event => choose(event.target.value)}>
            {PODCAST_FORMAT_OPTIONS.map(option => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
          {length !== command.length && <button type="button" className="min-h-11" onClick={() => choose()}>Öneriye dön</button>}
        </>}
      </>}
      {phase === "quote" ? <p role="status">Ücret kontrol ediliyor…</p> : null}
      {phase === "no-focus" ? <p role="status">Bu PDF ile eşleşen açık yanlış bulamadım. Kredi harcanmadı.</p> : null}
      {phase === "focus-changed" ? <p role="status">Konular değişti veya sayfalar doğrulanamadı. Kredi harcanmadı.</p> : null}
      {phase === "running" ? <p role="status">Podcast hazırlanıyor… Derse devam edebilirsin.</p> : null}
      {phase === "review" ? <p role="status">{PODCAST_REVIEW}</p> : null}
      {phase === "refunded" ? <p role="status">Kredin iade edildi. Yeni bir podcast için ücretini tekrar onaylaman gerekir.</p> : null}
      {phase === "failed" ? <p role="status">Kayıt doğrulanamadı. Yalnızca işlem durumu kontrol edilir, yeni ücret alınmaz.</p> : null}
      {phase === "ready" && quote ? (
        <>
          <OperationCost price={quote.price} balance={quote.total} />
          <p>Ses dahil, tek seferlik ücret. Tekrar dinleme {creditLabel(CREDIT_COSTS.reopen)}.</p>
        </>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        {phase === "unavailable" || phase === "focus-changed" || phase === "refunded" ? (
          <button type="button" className={actionClass} onClick={() => session.update({ phase: "quote" })}>
            {command.weakFocus ? "Konuları ve ücreti kontrol et" : "Ücreti tekrar kontrol et"}
          </button>
        ) : null}
        {(phase === "ready" || phase === "failed") && quote ? (
          <button type="button" className={actionClass} disabled={phase === "ready" && quote.total < quote.price} onClick={() => void start()}>
            {phase === "failed" ? "Aynı isteği tekrar dene" : quote.total < quote.price ? "Kredi yetersiz" : attemptId ? "Podcast hazırla" : "Yeni podcast hazırla"} · {phase === "failed" ? creditLabel(CREDIT_COSTS.reopen) : creditLabel(quote.price)}
          </button>
        ) : null}
        {phase === "saved" ? <Link className={actionClass} href={saved}>Kayıtlı podcast’i aç · {creditLabel(CREDIT_COSTS.reopen)}</Link> : null}
        {phase !== "running" ? <button type="button" className="min-h-11 px-2" onClick={close}>
          {phase === "saved" || phase === "failed" || phase === "review" ? "Derse dön" : "Vazgeç"}
        </button> : null}
      </div>
    </div>
  );
}
