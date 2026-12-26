// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import * as liveInput from "@/lib/tutor/realtime/live-voice-client";
import { CaptureCore, type CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import { makeVoiceClient } from "./helpers/voice-client";

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function session(onSpeech?: (init?: RequestInit) => Promise<void>) {
  const client = makeVoiceClient();
  client.deps.now = () => Date.now();
  const fetcher = client.deps.fetch!;
  client.deps.fetch = async (url, init) => {
    if (init?.body instanceof FormData && init.body.get("kind") === "speech") await onSpeech?.(init);
    return fetcher(url, init);
  };
  const trackEvents = new EventTarget();
  Object.assign(client.track, {
    addEventListener: trackEvents.addEventListener.bind(trackEvents),
    removeEventListener: trackEvents.removeEventListener.bind(trackEvents),
  });
  const create = client.deps.createCapture!;
  const micOnDuringSetup: boolean[] = [];
  client.deps.createCapture = args => {
    micOnDuringSetup.push(client.track.enabled);
    return create(args);
  };
  const pause = vi.fn(), resume = vi.fn();
  Object.assign(client.sink, { pause, resume });
  const { result } = renderHook(() => useRealtimeTutor({ deps: client.deps, pushToTalk: true }));
  await act(async () => { await result.current.start(); await vi.advanceTimersByTimeAsync(0); });
  expect(result.current.status).toBe("speaking");
  expect(micOnDuringSetup).toEqual([false]);
  expect(client.track.enabled).toBe(false);
  const speak = (ms: number, level = .1) => {
    vi.advanceTimersByTime(ms);
    client.capture().core.process(new Float32Array(ms * 16).fill(level), Date.now());
  };
  return { client, trackEvents, result, pause, resume, speak };
}

it.each(["vazgeç", "son hece", "odak", "aygıt", "sessizlik", "dokunuş", "tık"])(
  "bas-konuşta %s sırasında gönderim yok, Bilge aynı cümleden devam eder",
  async event => {
    const { client, trackEvents, result, pause, resume, speak } = await session();
    act(() => client.capture().core.process(new Float32Array(6400).fill(.7), Date.now()));
    expect(result.current.readLevels().input).toBe(0);
    expect(pause).not.toHaveBeenCalled();
    act(() => result.current.holdToTalk());
    expect(result.current.talkHeld).toBe(true);
    expect(client.track.enabled).toBe(true);
    expect(pause).toHaveBeenCalledOnce();
    await act(async () => {
      if (event === "tık") {
        speak(350, 0);
        speak(15);
      } else speak(event === "dokunuş" ? 100 : 400, event === "sessizlik" ? 0 : .1);
      if (event === "son hece") result.current.releaseTalk();
      if (event === "odak") window.dispatchEvent(new Event("blur"));
      else if (event === "aygıt") trackEvents.dispatchEvent(new Event("mute"));
      else if (event === "vazgeç" || event === "son hece") result.current.cancelTalk?.();
      else result.current.releaseTalk();
      await vi.advanceTimersByTimeAsync(500);
      result.current.releaseTalk();
      result.current.cancelTalk?.();
    });
    expect(client.track.enabled).toBe(false);
    expect(result.current.talkHeld).toBe(false);
    expect(result.current.status).toBe("speaking");
    expect(resume).toHaveBeenCalledOnce();
    expect(client.sink.plays).toHaveLength(1);
    expect(client.sink.stoppedCount).toBe(0);
    expect(client.turns().map(t => t.kind)).toEqual(["greeting"]);
  },
);

it("kilitli basış sürerken ağ isteği yok, gönderirken bir ses gider ve mikrofon kapanır", async () => {
  const { client, result, speak } = await session();
  act(() => { result.current.holdToTalk(); speak(6000); });
  expect(client.turns()).toHaveLength(1);
  expect(result.current.talkHeld).toBe(true);
  expect(client.track.enabled).toBe(true);
  await act(async () => {
    result.current.releaseTalk();
    result.current.releaseTalk();
    await vi.advanceTimersByTimeAsync(260);
  });
  expect(client.track.enabled).toBe(false);
  expect(client.turns().map(t => t.audio)).toEqual([0, 1]);
  expect(client.sink.stoppedCount).toBe(1);
  expect(client.sink.plays).toHaveLength(2);
});

it("yanıtı henüz gelmeyen sesli soruyu yanlış ikinci basış kaybettirmez", async () => {
  let unblock!: () => void;
  const gate = new Promise<void>(resolve => { unblock = resolve; });
  let signal: AbortSignal | undefined;
  const { client, result, speak } = await session(async init => {
    signal = init?.signal ?? undefined;
    await gate;
  });
  act(() => client.sink.end());
  await act(async () => {
    result.current.holdToTalk();
    speak(500);
    result.current.releaseTalk();
    await vi.advanceTimersByTimeAsync(260);
  });
  expect(result.current.status).toBe("thinking");
  act(() => { result.current.holdToTalk(); result.current.cancelTalk?.(); });
  expect(signal?.aborted).toBe(false);
  await act(async () => { unblock(); await vi.advanceTimersByTimeAsync(20); });
  expect(result.current.status).toBe("speaking");
  expect(client.turns().map(t => t.kind)).toEqual(["greeting", "speech"]);
});

it("kayda yalnız basış ile son hece arasındaki örnekler girer, ses önceden akmaz", () => {
  const clips: CapturedSegment[] = [];
  const live = vi.fn();
  const core = new CaptureCore(16_000, { onSpeechStart() {}, onSegment: s => clips.push(s), onSpeechAudio: live });
  core.setMode("ptt");
  core.pressStart(150);
  const first = new Float32Array(16 * 250).fill(.1);
  first.fill(.8, 0, 16 * 150);
  core.process(first, 250);
  core.process(new Float32Array(16 * 300).fill(.1), 550);
  core.pressEnd(550);
  const last = new Float32Array(16 * 250).fill(.1);
  last.fill(.8, 16 * 150);
  core.process(last, 800);
  expect(live).not.toHaveBeenCalled();
  expect(clips).toHaveLength(1);
  expect(clips[0].durationMs).toBe(550);
  expect(clips[0].wav.length).toBe(44 + 550 * 16 * 2);
  const samples = new Int16Array(clips[0].wav.buffer, 44);
  expect(Math.max(...samples)).toBeLessThanOrEqual(14000);
  expect(core.inputLevel).toBe(0);
});

it("bas-konuşta canlı dinleme bağlantısı yok, eller serbest seçilirse açılır ve geri dönünce kapanır", async () => {
  const close = vi.fn();
  const open = vi.spyOn(liveInput, "openListener").mockReturnValue({ close, readyState: 1 } as unknown as WebSocket);
  const { client, result } = await session();
  expect(open).not.toHaveBeenCalled();
  act(() => result.current.setPushToTalk(false));
  expect(client.track.enabled).toBe(true);
  act(() => client.sink.end());
  expect(open).toHaveBeenCalledOnce();
  act(() => result.current.setPushToTalk(true));
  expect(client.track.enabled).toBe(false);
  expect(close).toHaveBeenCalledOnce();
  expect(client.deps.getUserMedia).toHaveBeenCalledOnce();
});

it("kayıt kilitliyken basış sınırını aşmaz ve süre sonunda tek kez gönderir", async () => {
  const { client, result, speak } = await session();
  act(() => { client.sink.end(); result.current.holdToTalk(); speak(500); });
  await act(async () => { await vi.advanceTimersByTimeAsync(44_499); });
  expect(client.track.enabled).toBe(true);
  expect(client.turns()).toHaveLength(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(result.current.talkHeld).toBe(false);
  expect(client.track.enabled).toBe(false);
  act(() => result.current.releaseTalk());
  expect(client.turns().map(t => t.audio)).toEqual([0, 1]);
});
