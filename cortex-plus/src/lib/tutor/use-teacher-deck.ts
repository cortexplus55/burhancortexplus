"use client";

import { useEffect, useRef, useState } from "react";
import { deckIssue, pdfDeckQuestion, readDeckCommand, readPdfDeckCommand, resolveDeckTopic } from "@/lib/tutor/deck-intent";
import type { DeckRequest, DeckState, TeacherDeckData } from "@/lib/tutor/deck-types";

type Result = Extract<DeckState, { status: "error" | "ready" }>;
const fail = (message: string): Result => ({ status: "error", message });
const uncertain = "Sonuç doğrulanamadı. Aynı işlemi yeniden kontrol edebilirsin.";

async function requestDeck(input: DeckRequest, signal: AbortSignal): Promise<Result> {
  const response = await fetch("/api/tutor/study-deck", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 402) return fail(data?.code === "plus_required" ? "Bu çalışma hesabına açık değil." : "Kredi yetersiz veya kullanım sınırına ulaşıldı. Kartlar oluşturulmadı.");
    if (response.status === 401) return fail("Oturumun kapandı. Tekrar giriş yap.");
    if (response.status === 429) return fail("Kullanım sınırına ulaştın. Biraz sonra tekrar dene.");
    if (data?.code === "price_changed") return {
      status: "error", retryable: false,
      message: input.revision ? "Kart ücreti değişti. Karşılaştırmayı yenileyip tutarı tekrar kontrol et."
        : "Kart ücreti değişti. Sayfayı yenileyip yeni tutarı kontrol ederek tekrar onayla.",
    };
    if (data?.code === "operation_in_progress") return fail("Önceki isteğin hâlâ işleniyor. Biraz sonra sonucu kontrol et.");
    if (data?.code === "missing_deck_topic") return fail("Hangi konudan kart hazırlayayım?");
    if (data?.code === "generation_failed") return fail("Eksiksiz bir set hazırlayamadım. Aynı isteği yeniden deneyebilirsin.");
    if (data?.code === "screening_unavailable") return fail("İsteğini kontrol edemedim. Kart üretilmedi.");
    if (typeof data?.detail === "string") return fail(data.detail);
    return fail(uncertain);
  }
  const deck = data as TeacherDeckData;
  const command = readPdfDeckCommand(input.message) ?? readDeckCommand(input.message);
  if (!command || !deck?.setId || deck.kind !== command.kind || !Number.isFinite(deck.credits) ||
    !Array.isArray(deck.cards) || deck.cards.length !== command.count ||
    !deck.cards.every((c) => c.front?.trim() && c.back?.trim() && (deck.kind !== "true_false" || typeof c.correct === "boolean"))) {
    return fail(uncertain);
  }
  return { status: "ready", deck };
}

export function useTeacherDeck() {
  const [state, setState] = useState<DeckState | null>(null);
  const [busyNotice, setBusyNotice] = useState(false);
  const [retryInput, setRetryInput] = useState<DeckRequest | null>(null);
  const pending = useRef<AbortController | null>(null);
  const last = useRef(new Map<string, Result>());
  const reset = () => {
    pending.current?.abort();
    pending.current = null;
    setRetryInput(null);
    last.current.clear();
    setBusyNotice(false);
    setState(null);
  };
  useEffect(() => () => { pending.current?.abort(); }, []);

  async function start(input: DeckRequest, signal?: AbortSignal): Promise<Result> {
    const old = last.current.get(input.operationId);
    if (pending.current) {
      setBusyNotice(true);
      return fail("İlk setin hazırlanıyor. İkinci istek başlatılmadı.");
    }
    setBusyNotice(false);
    if (old?.status === "ready") {
      setState(old);
      return old;
    }
    const pdf = readPdfDeckCommand(input.message);
    const command = pdf ?? readDeckCommand(input.message);
    const issue = command ? deckIssue(command) : "Kart sayısını ve konuyu söyler misin?";
    const topic = pdf ? (input.documentId ? "Seçili PDF" : null) : command && resolveDeckTopic(command, input.history);
    if (!command || issue || !topic) {
      const result = fail(issue ?? (pdf ? pdfDeckQuestion(pdf) : "Hangi konudan kart hazırlayayım?"));
      setRetryInput(null);
      setState(result);
      return result;
    }
    const controller = new AbortController();
    if (signal?.aborted) return fail("İşlem durduruldu.");
    const stop = () => controller.abort();
    signal?.addEventListener("abort", stop, { once: true });
    const timeout = window.setTimeout(stop, 310_000);
    pending.current = controller;
    setRetryInput(input);
    setState({ status: "loading", kind: command.kind, count: command.count, topic });
    try {
      const result = await requestDeck(input, controller.signal).catch(() => fail(uncertain));
      if (pending.current === controller) {
        last.current.set(input.operationId, result);
        if (last.current.size > 12) last.current.delete(last.current.keys().next().value!);
        setState(result);
      }
      return result;
    } finally {
      signal?.removeEventListener("abort", stop);
      clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
    }
  }

  return {
    state, start, reset, busyNotice,
    retry: state?.status === "error" && state.retryable !== false && retryInput ? () => { void start(retryInput); } : undefined,
    dismiss: state?.status === "loading" ? undefined : () => setState(null),
  };
}
