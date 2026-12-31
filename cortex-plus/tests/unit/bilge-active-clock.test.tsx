// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeVoiceClient } from "./helpers/voice-client";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import { parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { memoryStore } from "@/lib/tutor/realtime/store";
import {
  authorizeVoiceReply, createVoiceSession, connectRealtimeSession, loadVoiceTurnState, endRealtimeSession, setRealtimeActivity,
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
  const speech = { text: "Üslü sayıları anlat.", delay: 0, fail: false, renewDelay: 0 };
  const events: VoiceTurnEvent[] = [];
  const engine: VoiceTurnDeps = {
    now: Date.now, log: vi.fn(), usage: vi.fn(), ttsModel: "test",
    stt: vi.fn(async () => ({text:speech.text, uncertain:[], seconds:1, model:"local", fallback:false})),
    llm: vi.fn<VoiceTurnDeps["llm"]>(async ({onEvent}) => {
      if (speech.delay) await new Promise(resolve => setTimeout(resolve, speech.delay));
      if (speech.fail) throw Error("offline");
      onEvent({type:"text", text:"Dört tane üçü çarpalım."});
    }),
    tts: vi.fn(async () => ({audio:Buffer.alloc(32), chars:20})), filler: async () => null,
    searchDocuments: async () => [], searchWeb: async () => null,
  };
  client.deps.now = Date.now;
  const sink = Object.assign(client.sink, { pause:vi.fn(), resume:vi.fn() });
  const ended = vi.fn();
  client.deps.fetch = async (url, init) => {
    const path = String(url);
    if (init?.body instanceof FormData) {
      const parsed = parseVoiceTurnForm(init.body);
      if (!parsed.ok) throw new Error(parsed.error);
      const {sessionId, kind, metered, history, audioParts, priorText} = parsed.value;
      const state = await loadVoiceTurnState(server, {userId,sessionId,
        purpose:kind === "greeting" ? "greeting" : metered ? "listen" : "reply" });
      if (!state.ok) return Response.json(state.outcome.body, {status:state.outcome.status});
      if (kind === "greeting") return post(url, init);
      const output: VoiceTurnEvent[] = [];
      await runVoiceTurn({
        kind, history, audioParts, priorText, speed:1, voice:"marin", instructions:"", greeting:"", seedHistory:[], imageDataUrl:null,
      }, { ...engine, authorizeReply:(signal,phase) => authorizeVoiceReply(service,server,userId,sessionId,signal,phase) },
      event => output.push(event), init.signal!);
      events.push(...output);
      return new Response(output.map(event => JSON.stringify(event)).join("\n"));
    }
    const body = JSON.parse(String(init?.body));
    if (path.endsWith("/activity")) {
      activity.push(body);
      if (speech.renewDelay && charged.length && body.active) await new Promise(resolve => setTimeout(resolve, speech.renewDelay));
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
  const say = async (text:string) => {
    speech.text = text;
    act(() => { client.say(); });
    await advance(0);
  };
  return {result,client,charged,activity,ended,ask,endAudio,speech,engine,say,events,sink,
    spendElsewhere: () => { balance = 0; }};
}

it("ilk söz bir komut, sessizlik ya da tanınmayan ses ise dakika açılmaz", async () => {
  const {result,charged,activity,endAudio,say,engine} = await lesson();
  await endAudio();
  for (const word of ["Dur.", "Devam et.", "Son cümleyi tekrar et.", "", "zz"]) await say(word);
  expect(engine.stt).toHaveBeenCalledTimes(5);
  expect(engine.llm).not.toHaveBeenCalled();
  expect(engine.tts).not.toHaveBeenCalled();
  expect(charged).toEqual([]);
  expect(activity).toEqual([]);
  expect(result.current.elapsed).toBe(0);
});

it("öğretmen yanıt veremezse ilk dakika kesilmez", async () => {
  const {charged,activity,ask,speech,engine,endAudio,events} = await lesson();
  await endAudio();
  speech.fail = true;
  await ask();
  expect(engine.llm).toHaveBeenCalledTimes(2);
  expect(events.at(-1)).toMatchObject({t:"error",code:"llm_failed"});
  expect(charged).toEqual([]);
  expect(activity).toEqual([]);
});

it("üretim sırasında bakiye biterse metin, tahta ve ücretli ses çıkmaz", async () => {
  const {result,charged,activity,ask,speech,engine,endAudio,events,spendElsewhere} = await lesson();
  await endAudio();
  speech.delay = 1_000;
  await ask();
  expect(engine.llm).toHaveBeenCalledTimes(1);
  spendElsewhere();
  await advance(1_000);
  expect(engine.tts).not.toHaveBeenCalled();
  expect(events.some(event => ["sentence","card","prepared","audio"].includes(event.t))).toBe(false);
  expect(events.at(-1)).toMatchObject({t:"error",code:"quota"});
  expect(result.current.endReason).toBe("quota");
  expect(charged).toEqual([]);
  expect(activity).toEqual([]);
});

it("yanıt beklemek ve 59. saniyede sesle duraklatmak ücretli süreye eklenmez", async () => {
  const {result,charged,activity,ask,endAudio,speech,say} = await lesson();
  await endAudio();
  speech.delay = 10_000;
  await ask();
  await advance(9_900);
  expect(result.current.elapsed).toBe(0);
  expect(charged).toHaveLength(0);
  await advance(100);
  await advance(59_000);
  await say("Bilge, dur!");
  expect(result.current.paused).toBe(true);
  await advance(120_000);
  expect(result.current.elapsed).toBe(59);
  expect(activity.map(a => a.active)).toEqual([true,false]);
  await say("Devam et");
  expect(result.current.paused).toBe(false);
  await endAudio();
  await ask();
  await advance(9_900);
  expect(charged).toHaveLength(1);
  expect(result.current.elapsed).toBe(59);
  await advance(1_100);
  expect(charged).toHaveLength(2);
});

it("yeni dakika onayı gecikince öğretmen durur, yalnız onaydan sonra sürer", async () => {
  const {sink,charged,ask,speech,endAudio} = await lesson();
  await endAudio();
  await ask();
  speech.renewDelay = 2_000;
  await advance(60_000);
  expect(sink.pause).toHaveBeenCalledTimes(1);
  await advance(1_999);
  expect(charged).toHaveLength(1);
  expect(sink.resume).not.toHaveBeenCalled();
  await advance(1);
  expect(charged).toHaveLength(2);
  expect(sink.resume).toHaveBeenCalledTimes(1);
});

it("bir cümlenin içindeki ses akışı 59. saniyede takılınca bekleme yeni dakika açmaz", async () => {
  const {result,sink,charged,ask,endAudio} = await lesson();
  await endAudio();
  await ask();
  await advance(59_000);
  const playback = sink.plays.at(-1)!.handlers;
  act(() => { playback.onBuffering!(true); });
  await advance(10_000);
  expect(charged).toHaveLength(1);
  expect(result.current.elapsed).toBe(59);
  act(() => { playback.onBuffering!(false); });
  await advance(1_000);
  expect(charged).toHaveLength(2);
});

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

it("K055 · aynı pratikte iki dakika düşünme, hız seçimi ve yerel kelime tekrarı yeni dakika açmaz", async () => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on");
  try {
    const {rememberWords, readWords, clearWords} = await import("@/lib/lab/practice-words");
    const {result,charged,endAudio,engine,events} = await lesson();
    await endAudio();
    expect(charged).toHaveLength(0);
    act(()=>{result.current.sendText("İngilizce havalimanı diyaloğu yapalım");});
    await advance(2_000);
    await endAudio();
    expect(engine.llm).not.toHaveBeenCalled();
    expect(events).toContainEqual(expect.objectContaining({t:"done",text:"May I see your passport and ticket, please?"}));
    expect(charged).toHaveLength(1);
    expect(result.current.credits).toBe(45);
    const elapsed=result.current.elapsed;
    act(()=>result.current.setSpeed(0.9));
    await advance(120_000);
    expect(result.current.elapsed).toBe(elapsed);
    const reply="İngilizce “cloud”, Türkçede “bulut” demek. İngilizce “rain”, Türkçede “yağmur” demek.";
    expect(rememberWords("practice","İngilizce",reply)).toBe(2);
    expect(rememberWords("practice","İngilizce",reply)).toBe(2);
    expect(readWords("practice")).toHaveLength(2);
    expect(readWords("other")).toEqual([]);
    clearWords("practice");
    expect(charged).toHaveLength(1);
    expect(result.current.credits).toBe(45);
  } finally { vi.unstubAllEnvs(); }
});
