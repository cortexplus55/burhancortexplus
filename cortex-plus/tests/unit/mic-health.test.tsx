// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRealtimeTutor, type CaptureFactory } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient } from "./helpers/voice-client";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function microphone(initial = "running", frames = true) {
  const view = makeVoiceClient();
  const track = Object.assign(view.track, { readyState: "live", muted: false });
  const audio = { state: initial, resume: vi.fn(async () => { audio.state = "running"; }) };
  const createCapture: CaptureFactory = (input) => {
    const capture = view.deps.createCapture!(input);
    if (frames) capture?.core.process(new Float32Array(640), view.clock.now);
    return capture;
  };
  const deps = { ...view.deps, createCapture, createAudioContext: () => audio as unknown as AudioContext };
  const { result } = renderHook(() => useRealtimeTutor({ deps }));
  const start = async () => { await act(async () => { await result.current.start(); }); };
  const state = () => result.current.getListeningState?.();
  return { view, audio, track, result, start, state };
}

it("ses bağlamı uyanmazsa ilk dakikayı başlatmaz ve geçici oturumu kapatır", async () => {
  const { view, audio, track, start, result } = microphone("suspended");
  audio.resume.mockImplementation(async () => { throw new Error("izin gerekli"); });
  await start();
  expect(result.current.problem).toBe("mic_missing");
  expect(view.calls.some(c => c.url.endsWith("/connected"))).toBe(false);
  expect(view.calls.find(c => c.url.endsWith("/end"))?.body?.connected).toBe(false);
  expect(view.turns()).toHaveLength(0);
  expect(track.stop).toHaveBeenCalledTimes(1);
});

it("açık görünüp hiç kare göndermeyen ses yolunda kredi başlamaz", async () => {
  const { view, start, result } = microphone("running", false);
  await start();
  expect(result.current.problem).toBe("mic_missing");
  expect(view.calls.some(c => c.url.endsWith("/connected"))).toBe(false);
  expect(view.capture().closed).toBe(true);
});

it("ilk kare beklenirken vazgeçildiğinde eski izin ikinci oturumu etkilemez", async () => {
  const view = makeVoiceClient();
  const pending = Promise.withResolvers<void>();
  const deps = {
    ...view.deps,
    sleep: () => pending.promise,
    createAudioContext: () => ({ state: "running" }) as AudioContext,
  };
  const { result } = renderHook(() => useRealtimeTutor({ deps }));
  let first!: Promise<void>;
  await act(async () => { first = result.current.start(); });
  expect(view.calls).toHaveLength(1);
  act(() => result.current.stop());
  let second!: Promise<void>;
  await act(async () => { second = result.current.start(); });
  view.capture().core.process(new Float32Array(640), 0);
  await act(async () => {
    pending.resolve();
    await Promise.all([first, second]);
  });
  expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
  expect(view.capture().closed).toBe(false);
});

it("açılıştaki kredi reddini mikrofon hatasına çevirmez", async () => {
  const view = makeVoiceClient({ create: { ok: false, code: "INSUFFICIENT_CREDITS", message: "Yetersiz" }, createStatus: 402 });
  const deps = { ...view.deps, createAudioContext: () => ({ state: "suspended" }) as AudioContext };
  const { result } = renderHook(() => useRealtimeTutor({ deps }));
  await act(async () => { await result.current.start(); });
  expect(result.current.problem).toBe("credits");
  expect(view.calls).toHaveLength(1);
});

it("hediye hakkı bağlantıda kaybolduğunda kendiliğinden kredili başlatmaz", async () => {
  const view = makeVoiceClient({ connected: { ok: false, code: "gift_unavailable" }, connectedStatus: 409 });
  const { result } = renderHook(() => useRealtimeTutor({ deps: view.deps, gift: true }));
  await act(async () => { await result.current.start(); });
  expect(result.current.problem).toBe("gift_unavailable");
  expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  expect(view.calls.some(c => c.body?.gift === false)).toBe(false);
  expect(view.turns()).toHaveLength(0);
});

it("biten mikrofon izinde oturum bile açılmaz", async () => {
  const { view, track, start, result } = microphone();
  track.readyState = "ended";
  await start();
  expect(result.current.problem).toBe("mic_missing");
  expect(view.calls).toHaveLength(0);
  expect(track.stop).toHaveBeenCalledTimes(1);
});

it("kesintiyi, sessizliği ve sözü ayırır, aynı bağlantıda döner ve kapalı mikrofonu açmaz", async () => {
  const { view, audio, track, result, start, state } = microphone("interrupted");
  await start();
  expect(audio.resume).toHaveBeenCalledTimes(1);
  act(() => view.sink.end());
  expect(state()).toBe("quiet");
  view.clock.now = 2_100;
  expect(state()).toBe("unavailable");
  view.capture().core.process(new Float32Array(640), view.clock.now);
  expect(state()).toBe("quiet");
  act(() => {
    for (const level of [0.14, 0.22, 0.15, 0.26, 0.09]) {
      view.clock.now += 40;
      view.capture().core.process(new Float32Array(640).fill(level), view.clock.now);
    }
  });
  expect(state()).toBe("speech");
  track.muted = true;
  expect(state()).toBe("unavailable");
  track.muted = false;
  act(() => result.current.toggleMute());
  audio.state = "suspended";
  act(() => result.current.retryMicrophone?.());
  expect(audio.resume).toHaveBeenCalledTimes(1);
  expect(track.enabled).toBe(false);
  act(() => result.current.toggleMute());
  expect(audio.resume).toHaveBeenCalledTimes(2);
  expect(state()).toBe("quiet");
  expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  act(() => result.current.stop());
  audio.state = "suspended";
  act(() => result.current.retryMicrophone?.());
  expect(audio.resume).toHaveBeenCalledTimes(2);
  expect(state()).toBe("unavailable");
});

it("geçici kesintiyi kendisi düzeltir, kalıcı kesintide yeni dakika başlatmadan kapanır", async () => {
  vi.useFakeTimers();
  const { view, audio, track, result, start, state } = microphone();
  await start();
  audio.state = "interrupted";
  act(() => { vi.advanceTimersByTime(250); });
  expect(audio.resume).toHaveBeenCalledTimes(1);
  expect(state()).toBe("quiet");
  act(() => { vi.advanceTimersByTime(250); });
  track.muted = true;
  act(() => { vi.advanceTimersByTime(250); });
  expect(state()).toBe("unavailable");
  view.clock.now = 8_500;
  await act(async () => { vi.advanceTimersByTime(60_000); });
  expect(result.current.problem).toBe("mic_missing");
  expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
  expect(view.calls.some(c => c.url.endsWith("/tick"))).toBe(false);
  expect(track.stop).toHaveBeenCalledTimes(1);
});
