// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeVoiceClient } from "./helpers/voice-client";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import { memoryStore } from "@/lib/tutor/realtime/store";
import {
  createVoiceSession, connectRealtimeSession, loadVoiceTurnState, endRealtimeSession, setRealtimeActivity,
  type RealtimeDeps,
} from "@/lib/tutor/realtime/session";

vi.mock("server-only", () => ({}));
beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

// The hook, activation checks, expiry, close and server pricing are real. Replace the network,
// media, authentication, persistence and currency with deterministic test doubles.
async function lesson(options: { ptt?: boolean; balance?: number; loseAck?: boolean } = {}) {
  const client = makeVoiceClient();
  const activity: { sequence: number; active: boolean }[] = [];
  const charged: string[] = [];
  let balance = options.balance ?? 60;
  const userId = "11111111-1111-4111-8111-111111111111";
  const service = {} as SupabaseClient;
  const server: RealtimeDeps = {
    store: memoryStore(), now: Date.now, apiKey: "local-test", schedule: () => {}, sleep: async () => {},
    newId: () => "22222222-2222-4222-8222-222222222222",
    access: async () => ({kind:"paid"}), balance: async () => balance,
    charge: async (_, {key}) => {
      if (balance < 15) return {ok:false,error:"INSUFFICIENT_CREDITS",available:balance};
      charged.push(key);
      balance -= 15;
      return {ok:true, alreadyProcessed:false, charged:15, exempt:false, fromPeriod:15, fromBonus:0, balance};
    },
    refund: async () => ({ok:true, refunded:15}),
    loadContext: async () => ({ instructions:"", greeting:"Merhaba!", seedHistory:[], conversationId:null, prepId:null }),
    saveConversation: async () => null,
  };
  const post = client.deps.fetch!;
  client.deps.now = Date.now;
  Object.assign(client.sink, { pause:vi.fn(), resume:vi.fn() });
  const ended = vi.fn();
  client.deps.fetch = async (url, init) => {
    const path = String(url);
    if (init?.body instanceof FormData) {
      const state = await loadVoiceTurnState(server, { userId, sessionId:String(init.body.get("sessionId")),
        purpose: init.body.get("kind") === "greeting" ? "greeting" : "reply" });
      if (!state.ok) return Response.json(state.outcome.body, {status:state.outcome.status});
      return post(url, init);
    }
    const body = JSON.parse(String(init?.body));
    if (path.endsWith("/activity")) {
      activity.push(body);
      const result = await setRealtimeActivity(service,server,{userId,body});
      if (options.loseAck && activity.length === 1) throw Error("lost acknowledgement");
      return Response.json(result.body, {status:result.status});
    }
    const result = path.endsWith("/connected") ? await connectRealtimeSession(service,server,{userId,body})
      : path.endsWith("/end") ? await endRealtimeSession(service,server,{userId,body})
      : path.endsWith("/tick") ? (() => { throw Error("unexpected wall clock tick"); })()
      : await createVoiceSession(service,server,{userId,body});
    return Response.json(result.body, {status:result.status});
  };
  const {result} = renderHook(() => useRealtimeTutor({deps:client.deps,pushToTalk:options.ptt ?? true,onEnded:ended}));
  await act(async () => { await result.current.start(); });
  await advance(0);
  expect(result.current.activeBilling).toBe(true);
  expect(result.current.paidMinutes).toBe(0);
  expect(result.current.status).toBe("speaking");
  const endAudio = async () => { act(() => client.sink.end()); await advance(0); };
  const ask = async () => { act(() => { result.current.sendText("Üslü sayıları anlat."); }); await advance(0); };
  return {result,client,charged,activity,ended,ask,endAudio};
}

it("karşılama, uzun düşünme, iptal ve sessiz çıkış krediyi değiştirmez", async () => {
  const {result,charged,client,activity,ended,endAudio} = await lesson();
  await advance(12_000);
  await endAudio();
  act(() => { result.current.holdToTalk(); });
  await advance(500);
  act(() => { result.current.cancelTalk?.(); });
  await advance(120_000);
  expect(client.track.enabled).toBe(false);
  expect(result.current.status).toBe("listening");
  expect(result.current.elapsed).toBe(0);
  expect(result.current.billingPaused).toBe(true);
  await act(async () => { result.current.stop(); });
  expect(charged).toEqual([]);
  expect(activity).toEqual([]);
  expect(ended).toHaveBeenCalledWith(expect.objectContaining({ seconds:0 }));
});

it("20 sn ders + 2 dk bekleme + 40 sn ders yalnız etkin dakika sınırını geçer", async () => {
  const {result,charged,activity,ask,endAudio,ended} = await lesson({loseAck:true});
  await endAudio();
  await ask();
  expect(activity.map(a => a.sequence)).toEqual([1,1]);
  expect(charged).toHaveLength(1);
  expect(result.current.credits).toBe(45);
  await advance(20_000);
  await endAudio();
  await advance(120_000);
  expect(result.current.elapsed).toBe(20);
  expect(result.current.credits).toBe(45);
  expect(activity.at(-1)?.active).toBe(false);
  await ask();
  await advance(39_750);
  expect(result.current.elapsed).toBe(59);
  expect(charged).toHaveLength(1);
  await advance(250);
  expect(result.current.elapsed).toBe(60);
  expect(charged).toHaveLength(2);
  expect(result.current.credits).toBe(30);
  await endAudio();
  await advance(65_000);
  await act(async () => { result.current.stop(); });
  expect(ended).toHaveBeenCalledWith(expect.objectContaining({seconds:60}));
});

it.each([true,false])("duraklatma ve tekrar dinleme etkin süreye eklenmez, bas konuş %s", async ptt => {
  const {result,charged,ask,endAudio} = await lesson({ptt});
  await endAudio();
  await ask();
  await advance(30_000);
  act(() => { result.current.togglePause?.(); });
  await advance(40_000);
  expect(result.current.elapsed).toBe(30);
  expect(result.current.billingPaused).toBe(true);
  expect(charged).toHaveLength(1);
  act(() => { result.current.togglePause?.(); });
  await advance(5_000);
  await endAudio();
  act(() => { expect(result.current.replay?.()).toBe(true); });
  await advance(8_000);
  expect(result.current.elapsed).toBe(35);
  await endAudio();
  expect(result.current.billingPaused).toBe(true);
  expect(charged).toHaveLength(1);
});

it.each([true, false])("59. saniyede bitmemiş cümleyi tekrarlamak yeni dakika açmaz, mola %s", async paused => {
  const {result,charged,ask,endAudio,activity} = await lesson();
  await endAudio();
  await ask();
  await advance(59_000);
  if (paused) act(() => { result.current.togglePause?.(); });
  act(() => { expect(result.current.replay?.()).toBe(true); });
  await advance(8_000);
  expect(result.current.elapsed).toBe(59);
  expect(result.current.billingPaused).toBe(true);
  await endAudio();
  expect(charged).toHaveLength(1);
  expect(activity.map(item => item.active)).toEqual([true, false]);
  await ask();
  await advance(1_000);
  expect(charged).toHaveLength(2);
});

it("son dakika beklerken tükenmez, gerçekten tükendiğinde bakiyeyi eksiye düşürmez", async () => {
  const {result,charged,ask,endAudio} = await lesson({balance:15});
  await endAudio();
  await ask();
  await advance(50_000);
  expect(result.current.lowCredit).toBe(true);
  await endAudio();
  await advance(100_000);
  expect(result.current.lowCredit).toBe(false);
  expect(result.current.elapsed).toBe(50);
  await ask();
  await advance(10_000);
  expect(charged).toHaveLength(1);
  expect(result.current.endReason).toBe("quota");
});
