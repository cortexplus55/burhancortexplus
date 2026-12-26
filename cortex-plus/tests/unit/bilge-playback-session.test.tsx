// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import { lessonBoard } from "@/lib/tutor/realtime/live-board";
import { quantityStep, writtenSteps } from "@/lib/tutor/realtime/lesson-visual";
import { makeVoiceClient, speechReply, type VoiceClientOptions } from "./helpers/voice-client";

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function wait(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

async function connection(options?: VoiceClientOptions) {
  const client = makeVoiceClient(options);
  client.deps.now = () => Date.now();
  const pause = vi.fn(), resume = vi.fn();
  Object.assign(client.sink, { pause, resume });
  const { result } = renderHook(() => useRealtimeTutor({ deps: client.deps }));
  await act(async () => { await result.current.start(); });
  await wait(0);
  expect(result.current.status).toBe("speaking");
  expect(result.current.canReplay).toBe(true);
  const calls = (name: string) => client.calls.filter(call => call.url.endsWith("/" + name));
  return { client, result, calls, pause, resume };
}

it("tekrar ve duraklatma tek oturumda kalır, ödeme süresi işlendiğinde bir kez dakika istenir", async () => {
  const { client, result, calls, pause, resume } = await connection();
  await wait(20_000);
  act(() => { result.current.togglePause?.(); });
  expect(result.current.paused).toBe(true);
  expect(client.track.enabled).toBe(true);
  expect(pause).toHaveBeenCalledOnce();
  await wait(40_000);
  expect(result.current.elapsed).toBe(60);
  expect(result.current.paidMinutes).toBe(2);
  expect(result.current.paused).toBe(true);
  expect(calls("tick")).toHaveLength(1);
  expect(calls("tick")[0]?.body?.minute).toBe(2);
  act(() => { result.current.togglePause?.(); });
  expect(resume).toHaveBeenCalledOnce();
  expect(result.current.status).toBe("speaking");
  await act(async () => { expect(result.current.replay?.()).toBe(true); });
  expect(client.sink.plays).toHaveLength(2);
  expect(calls("connected")).toHaveLength(1);
  expect(client.turns()).toHaveLength(1);
  await act(async () => { result.current.stop(); });
  expect(calls("end")).toHaveLength(1);
  expect(result.current.canReplay).toBe(false);
  expect(result.current.replay?.()).toBe(false);
});

it("duraklatma bakiye uyarısını ve kredi bittiğinde temiz kapanışı engellemez", async () => {
  const { client, result, calls } = await connection({
    connected: { ok: true, minute: 1, paidSeconds: 60, balance: 10, nextAffordable: false },
    tick: { ok: false, code: "INSUFFICIENT_CREDITS", required: 15, available: 10, deficit: 5 },
    tickStatus: 402,
  });
  await wait(15_500);
  act(() => { result.current.togglePause?.(); });
  await wait(29_500);
  expect(result.current.lowCredit).toBe(true);
  expect(result.current.paused).toBe(true);
  await wait(15_000);
  expect(result.current.endReason).toBe("quota");
  expect(result.current.paused).toBe(false);
  expect(result.current.replay?.()).toBe(false);
  expect(calls("tick")).toHaveLength(1);
  expect(calls("end")).toHaveLength(1);
  expect(client.track.stop).toHaveBeenCalledOnce();
});

it("hediyede süre dolduğunda bekletilen ses silinir ve hiçbir dakika talebi çıkmaz", async () => {
  const { result, calls } = await connection({
    connected: { ok: true, minute: 1, paidSeconds: 60, balance: 10, nextAffordable: false, giftSeconds: 30 },
  });
  act(() => { result.current.togglePause?.(); });
  await wait(15_000);
  expect(result.current.giftEnding).toBe(true);
  await wait(15_000);
  expect(result.current.endReason).toBe("gift");
  expect(result.current.togglePause?.()).toBe(false);
  expect(result.current.replay?.()).toBe(false);
  expect(calls("tick")).toHaveLength(0);
  expect(calls("end")).toHaveLength(1);
});

it("geçerli konuşma yokken bekletilen ses sessizlik sayacını kilitlemez", async () => {
  const { result, calls } = await connection();
  act(() => { result.current.togglePause?.(); });
  await wait(45_000);
  expect(result.current.idleWarning).toBe(true);
  await wait(15_000);
  expect(result.current.endReason).toBe("idle");
  expect(result.current.replay?.()).toBe(false);
  expect(calls("tick")).toHaveLength(0);
  expect(calls("end")).toHaveLength(1);
});

it.each([true, false])("kesilen söz dökümde kesinleşir, sonuç sadece ses tamamlanınca açılır · kesildi %s", async interrupted => {
  const question = "Üslü sayıları anlat.";
  const reply = speechReply(question, "Dört tane üç yazalım. İşlemi sırayla tamamlayalım. Sonuç seksen bir.");
  reply.splice(-1, 0, { t: "card", card: { kind: "formula", title: "Üslü sayılar", body: "$3^4=81$" } });
  const client = makeVoiceClient({ turn: turn => turn.kind === "speech" ? reply : undefined });
  client.deps.now = () => Date.now();
  client.sink.durationMs = 4_000;
  let call = { lines: EMPTY_CALL_LINES, userIds: [] as string[] };
  const { result } = renderHook(() => useRealtimeTutor({
    deps: client.deps,
    onTranscript: update => { call = applyCallUpdate(call.lines, update, call.userIds); },
  }));
  await act(async () => { await result.current.start(); });
  await wait(0);
  act(() => { client.sink.end(); });
  await act(async () => { result.current.sendText(question); });
  await wait(800);
  const board = () => lessonBoard(call.lines, result.current.cards.at(-1) ?? null)!;
  expect(board().card?.kind).toBe("formula");
  expect(quantityStep(board(), "power")).toBe(1);
  act(() => { if (interrupted) result.current.interrupt(); else client.sink.end(); });
  expect(call.lines.recent?.at(-1)).toMatchObject({ role: "assistant", final: true });
  expect(board().complete).toBe(!interrupted);
  expect(quantityStep(board(), "power")).toBe(interrupted ? 1 : 3);
  expect(writtenSteps(board(), ["Başlangıç", "Sonuç"])).toBe(interrupted ? 1 : 2);
  await act(async () => { result.current.stop(); });
});
