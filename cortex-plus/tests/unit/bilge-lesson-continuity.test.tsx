// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VoiceDeckOffer } from "@/components/chat/realtime/voice-deck-offer";
import { CREDIT_COSTS } from "@/lib/credits/config";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import { runVoiceTurn, type VoiceTurnInput } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import type { VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";
import { makeVoiceClient } from "./helpers/voice-client";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Ses sağlayıcıları ve ağ taklit edilir. Aynı örnek cevabı farklı geçmişlerle gerçek tur motorundan geçir.
async function speak(text: string, answer: string, input: Partial<VoiceTurnInput>) {
  const events: VoiceTurnEvent[] = [], spoken: string[] = [];
  await runVoiceTurn({
    kind: "speech", greeting: "", instructions: "Ders", speed: 1, voice: "marin",
    source: { mode: "general", documentIds: [] }, history: [], seedHistory: [], priorText: [],
    audioParts: [new File(["örnek"], "test.wav")], imageDataUrl: null, ...input,
  }, {
    now: Date.now, usage() {}, log() {}, ttsModel: "test",
    stt: async () => ({ text, uncertain: [], seconds: 1, model: "test", fallback: false }),
    filler: async () => null, searchDocuments: async () => [], searchWeb: async () => null,
    llm: async ({ onEvent }) => {
      for (const part of answer.match(/.{1,7}/gu) ?? []) onEvent({ type: "text", text: part });
    },
    tts: async ({ text }) => {
      spoken.push(text);
      return { chars: text.length, audio: Buffer.from([1, 2]) };
    },
  }, event => events.push(event), new AbortController().signal);
  return { spoken: spoken.join(" "), events };
}

it("4.7 · aynı dersi alan iki öğrencinin kavrama kontrolleri sıra değişse de karışmaz", async () => {
  const intro = "Yoğunluk birim hacimdeki kütledir. Örneğin aynı şişede daha çok kütle varsa yoğunluk artar.";
  const check = "Kütle sabitken hacim iki katına çıkarsa yoğunluk nasıl değişir?";
  const candidate = [intro, "Anladın mı?", check, "Peki neden?"].join(" ");
  for (const pair of [[true, false], [false, true]]) {
    await Promise.all(pair.map(async mastered => {
      const history: VoiceHistoryTurn[] = [{ role: "assistant", text: "Sabit hacimde kütle artarsa yoğunluk ne olur?" }];
      const first = mastered ? "Yoğunluk artar çünkü aynı hacimde daha fazla kütle var." : "Sanırım artar.";
      const feedback = await speak(first, "Doğru, hacim sabitken kütleyle birlikte artar.", { history });
      history.push({ role: "user", text: first }, { role: "assistant", text: feedback.spoken });
      const next = await speak("Yoğunluğu anlat.", candidate, { history });
      const expected = mastered ? intro : intro + " " + check;
      expect(next.spoken).toBe(expected);
      expect(next.events.at(-1)).toMatchObject({ t: "done", text: expected });
      expect(next.events.filter(e => e.t === "sentence").map(e => e.text).join(" ")).toBe(expected);
      expect(next.events.filter(e => e.t === "card").some(e => e.card.body.includes("?"))).toBe(false);
    }));
  }
});

const pdf = "00000000-0000-4000-8000-000000000011";
it.each([false, true])("K015/K078 · bas konuş sonrası aynı oturumda derse dönüş, PDF iptali %s", async cancel => {
  vi.useFakeTimers({ now: 1_000_000 });
  const message = cancel ? "Bu PDF’den, beş kart hazırla." : "Anlamadım, bir de beş kart hazırla.";
  const explanation = "İki üssü üç, üç tane ikinin çarpımıdır.";
  const source = cancel ? { mode: "only" as const, documentIds: [pdf], documentNames: { [pdf]: "Üsler.pdf" } } : undefined;
  const pending: DeckRequest[] = [], calls: FormData[] = [];
  const client = makeVoiceClient();
  const mockFetch = client.deps.fetch!;
  client.deps.now = Date.now;
  client.deps.fetch = async (url, init) => {
    const form = init?.body;
    if (!(form instanceof FormData) || form.get("kind") !== "speech") return mockFetch(url, init);
    calls.push(form);
    const { events } = await speak(calls.length === 1 ? message : "Devam edelim.", explanation, {
      source, deckOperationId: String(form.get("deckOperationId")), audioParts: form.getAll("audio") as File[],
      history: JSON.parse(String(form.get("history"))), seedHistory: [{ role: "user", text: "Üslü sayıları anlat." }],
    });
    return new Response(events.map(e => JSON.stringify(e)).join("\n") + "\n", {
      headers: { "Content-Type": "application/x-ndjson" },
    });
  };
  const cards = Array.from({ length: 5 }, (_, i) => ({ front: "Soru " + i, back: "Cevap " + i }));
  const submit = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    kind: "flashcards", topic: "Üslü sayılar", setId: "set", credits: CREDIT_COSTS.flashcards, cards,
  }));
  vi.stubGlobal("fetch", submit);
  const { result } = renderHook(() => ({
    tutor: useRealtimeTutor({ deps: client.deps, pushToTalk: true, documentId: cancel ? pdf : undefined,
      onDeckRequest: request => { pending.push(request); } }),
    decks: useTeacherDeck(),
  }));
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  await act(async () => { await result.current.tutor.start(); await vi.advanceTimersByTimeAsync(0); });
  act(() => client.sink.end());
  const ask = async () => {
    await act(async () => {
      result.current.tutor.holdToTalk();
      vi.advanceTimersByTime(600);
      client.capture().core.process(new Float32Array(9600).fill(.1), Date.now());
      result.current.tutor.releaseTalk();
      await vi.advanceTimersByTimeAsync(350);
    });
    expect(client.track.enabled).toBe(false);
    act(() => client.sink.end());
  };
  await ask();
  expect(calls).toHaveLength(1);
  expect(calls[0].getAll("audio")).toHaveLength(1);
  expect(pending).toHaveLength(1);
  expect(pending[0].operationId).toBe(calls[0].get("deckOperationId"));
  expect(pending[0].documentId).toBe(cancel ? pdf : undefined);
  render(<VoiceDeckOffer request={pending[0]} balance={10} onDecision={request => {
    if (request) void result.current.decks.start(request);
  }} />);
  expect(submit).not.toHaveBeenCalled();
  const confirm = screen.getByRole("button", { name: /5 kart hazırla/ });
  await act(async () => {
    fireEvent.click(cancel ? screen.getByRole("button", { name: "Vazgeç" }) : confirm);
    fireEvent.click(confirm);
  });
  if (cancel) {
    expect(submit).not.toHaveBeenCalled();
    expect(result.current.decks.state).toBeNull();
  } else {
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0][0]).toBe("/api/tutor/study-deck");
    expect(JSON.parse(String(submit.mock.calls[0][1].body))).toMatchObject({
      operationId: pending[0].operationId, approvedCredits: CREDIT_COSTS.flashcards, message: "beş kart hazırla.",
    });
    expect(result.current.decks.state).toMatchObject({ status: "ready", deck: { cards } });
  }
  await ask();
  expect(calls).toHaveLength(2);
  expect(calls[1].get("sessionId")).toBe(calls[0].get("sessionId"));
  expect(calls[1].get("deckOperationId")).not.toBe(calls[0].get("deckOperationId"));
  const history = JSON.parse(String(calls[1].get("history")));
  expect(history).toContainEqual({ role: "user", text: message });
  if (!cancel) expect(history).toContainEqual({ role: "assistant", text: explanation });
  expect(pending).toHaveLength(1);
  expect(client.deps.getUserMedia).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledTimes(cancel ? 0 : 1);
});
