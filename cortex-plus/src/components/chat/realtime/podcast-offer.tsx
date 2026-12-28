"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PODCAST_FORMAT_OPTIONS, podcastMinutesLabel } from "@/lib/learning/podcast-formats";
import { normalizeChapters } from "@/lib/learning/podcast-script";
import { studioPodcastReadyHref } from "@/lib/mobile/chat-production";
import { resolveDeckTopic, type PodcastCommand } from "@/lib/tutor/deck-intent";
import type { DeckRequest } from "@/lib/tutor/deck-types";

type Quote = { price: number; total: number };
type Phase = "quote" | "ready" | "running" | "failed" | "unavailable" | "saved";

export function PodcastOffer({ request, command, close, onStart }: {
  request: DeckRequest;
  command: PodcastCommand;
  close: () => void;
  onStart: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("quote");
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const busy = useRef(false);
  const topic = command.pdf ? "Seçili PDF" : resolveDeckTopic(command, request.history);
  const format = PODCAST_FORMAT_OPTIONS.find(option => option.id === command.length);
  const valid = Boolean(request.documentId) === command.pdf && Boolean(topic && topic.length >= 3);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let active = true;
    void fetch("/api/learning/podcast/generate", { cache: "no-store", signal: controller.signal })
      .then(async res => {
        const body = await res.json();
        if (!active) return;
        if (!res.ok || !Number.isSafeInteger(body?.price) || body.price < 0 ||
          !Number.isSafeInteger(body.total) || body.total < 0) throw new Error();
        setQuote(body);
        setPhase("ready");
      })
      .catch(() => { if (active) setPhase("unavailable"); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [valid, attempt]);

  if (!valid || !format) return null;
  async function start() {
    if (!quote || busy.current || (phase !== "ready" && phase !== "failed")) return;
    busy.current = true;
    onStart();
    setPhase("running");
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
        setQuote(null);
        setPhase("unavailable");
        return;
      }
      if (!res.ok || typeof data?.podcastId !== "string" || !/^[a-f0-9-]{36}$/i.test(data.podcastId) ||
          !data.title?.trim() || !normalizeChapters(data.chapters).length || data.length !== command.length ||
          (request.documentId ? data.source?.kind !== "document" || data.source.documentId !== request.documentId
            : data.source?.kind !== "topic")) throw new Error();
      setSaved(studioPodcastReadyHref(data.podcastId));
      setPhase("saved");
    } catch {
      setPhase("failed");
    } finally {
      clearTimeout(timer);
      busy.current = false;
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
          <button type="button" className="cx-deck-retry" onClick={() => { setPhase("quote"); setAttempt(n => n + 1); }}>Ücreti tekrar kontrol et</button>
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
