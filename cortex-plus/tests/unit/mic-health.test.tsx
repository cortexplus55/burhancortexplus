// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRealtimeTutor, type CaptureFactory } from "@/lib/tutor/realtime/use-realtime-tutor";
import { createBrowserCapture } from "@/lib/tutor/realtime/voice-capture";
import { makeVoiceClient } from "./helpers/voice-client";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Gerçek Web Audio bağdaştırıcısını kullan. Yalnız ses kartını ve saatini taklit et.
async function browserMic() {
  vi.useFakeTimers();
  const view = makeVoiceClient();
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const processors: Array<ReturnType<typeof node> & { onaudioprocess: ((event: AudioProcessingEvent) => void) | null }> = [];
  const createSource = vi.fn(node);
  const context = {
    sampleRate: 16_000, state: "running", destination: node(), resume: vi.fn(),
    createMediaStreamSource: createSource,
    createScriptProcessor: () => {
      const processor = { ...node(), onaudioprocess: null };
      processors.push(processor);
      return processor;
    },
    createGain: () => ({ ...node(), gain: { value: 1 } }),
  } as unknown as AudioContext;
  const frame = (level = 0) => processors.at(-1)!.onaudioprocess!({
    inputBuffer: { getChannelData: () => new Float32Array(2048).fill(level) },
  } as unknown as AudioProcessingEvent);
  const createCapture: CaptureFactory = ({ stream, callbacks, now }) => createBrowserCapture(context, stream, callbacks, now);
  const deps = { ...view.deps, createCapture, createAudioContext: () => context, sleep: async () => frame() };
  const { result } = renderHook(() => useRealtimeTutor({ deps }));
  await act(async () => { await result.current.start(); });
  act(() => view.sink.end());
  return { view, result, processors, createSource, frame, context };
}

it("mobil ses bağlamı uyandığında kareler dönmediyse aynı girişe bir kez yeniden bağlanır", async () => {
  const { view, result, processors, context, frame } = await browserMic();
  Object.assign(context, { state: "interrupted" });
  view.clock.now = 2_100;
  await act(async () => { vi.advanceTimersByTime(250); });
  expect(context.resume).toHaveBeenCalledOnce();
  expect(processors).toHaveLength(1);
  Object.assign(context, { state: "running" });
  act(() => { vi.advanceTimersByTime(500); });
  expect(processors).toHaveLength(2);
  expect(result.current.getListeningState?.()).toBe("unavailable");
  act(frame);
  expect(result.current.getListeningState?.()).toBe("quiet");
  expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
  expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  expect(view.track.stop).not.toHaveBeenCalled();
});

it("bas-konuşun son hecesi beklenirken yazıyla araya girilirse yalnız yazılı soru gider", async () => {
  const { view, result, frame } = await browserMic();
  act(() => result.current.setPushToTalk(true));
  act(() => result.current.holdToTalk());
  view.clock.now = 450;
  act(() => {
    frame(0.12);
    result.current.releaseTalk();
  });
  await act(async () => {
    expect(result.current.sendText("Örnek ver")).toBe(true);
  });
  expect(view.track.enabled).toBe(false);
  expect(result.current.talkHeld).toBe(false);
  view.clock.now = 800;
  await act(async () => { vi.advanceTimersByTime(400); });
  expect(view.turns().map(t => [t.kind, t.audio])).toEqual([["greeting", 0], ["speech", 0]]);
  expect(view.turns()[1]!.priorText).toEqual(["Örnek ver"]);
});

it("çalışır görünen ses yolu takılınca aynı mikrofonu bağlar ve yeni kareyi bekler", async () => {
  const { view, result, processors, createSource, frame } = await browserMic();
  const retry = () => result.current.retryMicrophone?.();
  const old = processors[0]!.onaudioprocess!;
  act(retry);
  expect(processors).toHaveLength(1);
  view.clock.now = 2_100;
  expect(result.current.getListeningState?.()).toBe("unavailable");
  act(() => { retry(); retry(); });
  expect(processors).toHaveLength(2);
  expect(processors[0]!.disconnect).toHaveBeenCalledOnce();
  expect(processors[0]!.onaudioprocess).toBeNull();
  expect(createSource.mock.calls[1]).toEqual(createSource.mock.calls[0]);
  // Kuyrukta kalmış eski bir olay yeni bağlantının kanıtı değildir.
  old({ inputBuffer: { getChannelData: () => new Float32Array(2048) } } as unknown as AudioProcessingEvent);
  expect(result.current.getListeningState?.()).toBe("unavailable");
  act(frame);
  expect(result.current.getListeningState?.()).toBe("quiet");
  expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
  expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
  expect(result.current.paidMinutes).toBe(1);
  act(() => result.current.stop());
  act(retry);
  expect(processors).toHaveLength(2);
  expect(processors[1]!.disconnect).toHaveBeenCalledOnce();
  expect(view.track.stop).toHaveBeenCalledOnce();
});

it("otomatik onarım başarısız olursa eski ses yolunu korur ve süreyi uzatmaz", async () => {
  const { view, result, processors, createSource } = await browserMic();
  createSource.mockImplementationOnce(() => { throw new Error("meşgul"); });
  view.clock.now = 2_100;
  act(() => { vi.advanceTimersByTime(250); });
  expect(createSource).toHaveBeenCalledTimes(2);
  expect(processors[0]!.disconnect).not.toHaveBeenCalled();
  expect(result.current.getListeningState?.()).toBe("unavailable");
  view.clock.now = 4_300;
  act(() => result.current.retryMicrophone?.());
  expect(processors).toHaveLength(2);
  view.clock.now = 10_200;
  await act(async () => { vi.advanceTimersByTime(250); });
  expect(result.current.problem).toBe("mic_missing");
  expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
  expect(view.calls.some(c => c.url.endsWith("/tick"))).toBe(false);
  expect(view.track.stop).toHaveBeenCalledOnce();
});

it("sessize alınmış veya bas-konuşta bekleyen mikrofonu yeniden bağlamaz", async () => {
  const { view, result, processors } = await browserMic();
  act(() => result.current.toggleMute());
  view.clock.now = 2_500;
  act(() => result.current.retryMicrophone?.());
  act(() => result.current.setPushToTalk(true));
  view.clock.now = 5_000;
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(view.track.enabled).toBe(false);
  expect(processors).toHaveLength(1);
  expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
});

it("bas-konuşa dokunurken cihaz sesi kesilirse yarım bir söz yollamaz", async () => {
  const { view, result } = await browserMic();
  act(() => result.current.setPushToTalk(true));
  Object.assign(view.track, { muted: true });
  act(() => result.current.holdToTalk());
  expect(result.current.talkHeld).toBe(false);
  expect(view.track.enabled).toBe(false);
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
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

it("ilk ses başlamadan mikrofon biterse duyulmamış cümle hata mesajını örtmez", async () => {
  vi.useFakeTimers();
  const { view, track, result, start } = microphone();
  await start();
  act(() => view.sink.end());
  view.sink.autoStart = false;
  await act(async () => { view.say(); });
  expect(result.current.answerPreview).toBe("Öğretmenin cevabı.");
  track.readyState = "ended";
  await act(async () => { vi.advanceTimersByTime(250); });
  expect(result.current.problem).toBe("mic_missing");
  expect(result.current.answerPreview).toBeNull();
  expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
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

it("eller serbest arka planda yarım sözü siler, dönüşte öğrenci açana kadar dinlemez", async () => {
  const { view, track, result, start, state } = microphone();
  const visibility = vi.spyOn(document, "visibilityState", "get");
  const change = (value: DocumentVisibilityState) => {
    visibility.mockReturnValue(value);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  };
  try {
    await start();
    act(() => view.sink.end());
    const frame = (level: number) => {
      view.clock.now += 40;
      view.capture().core.process(new Float32Array(640).fill(level), view.clock.now);
    };
    act(() => { [0.14, 0.22, 0.15, 0.26, 0.09].forEach(frame); });
    expect(state()).toBe("speech");
    change("hidden");
    change("hidden");
    act(() => result.current.toggleMute());
    expect(track.enabled).toBe(false);
    expect(view.capture().core.speaking).toBe(false);
    act(() => { for (let i = 0; i < 40; i++) frame(i < 10 ? 0.2 : 0); });
    change("visible");
    expect(track.enabled).toBe(false);
    expect(result.current.muted).toBe(true);
    expect(result.current.pushToTalk).toBe(false);
    expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
    act(() => result.current.toggleMute());
    expect(track.enabled).toBe(true);
    expect(state()).toBe("quiet");
    expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
  } finally {
    visibility.mockRestore();
  }
});

it.each(["basılı", "son hece"])("uygulama arka plana geçince yarım bas-konuş kaydı gönderilmez (%s)", async phase => {
  const { view, result, frame } = await browserMic();
  const state = vi.spyOn(document, "visibilityState", "get");
  try {
    act(() => result.current.setPushToTalk(true));
    act(() => result.current.holdToTalk());
    view.clock.now = 500;
    act(() => {
      frame(0.12);
      if (phase === "son hece") result.current.releaseTalk();
    });
    expect(view.track.enabled).toBe(true);

    state.mockReturnValue("hidden");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(view.track.enabled).toBe(false);
    expect(result.current.talkHeld).toBe(false);
    view.clock.now = 900;
    await act(async () => {
      result.current.releaseTalk();
      result.current.holdToTalk();
      frame(0.12);
      vi.advanceTimersByTime(400);
    });
    expect(view.track.enabled).toBe(false);
    state.mockReturnValue("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(view.track.enabled).toBe(false);
    expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);

    // Dönüşte yalnız yeni basışı işle, mevcut görüşmenin dakikasını yeniden başlatma.
    act(() => result.current.holdToTalk());
    view.clock.now = 1_400;
    await act(async () => {
      frame(0.12);
      result.current.releaseTalk();
      vi.advanceTimersByTime(400);
    });
    expect(view.track.enabled).toBe(false);
    expect(view.turns().map(t => t.kind)).toEqual(["greeting", "speech"]);
    expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
  } finally {
    state.mockRestore();
  }
});

it("mikrofon kesikken peş peşe basışlar kaydı yeniden açmaz", async () => {
  const { view, result } = await browserMic();
  act(() => result.current.setPushToTalk(true));
  Object.assign(view.track, { muted: true });
  act(() => { result.current.holdToTalk(); result.current.holdToTalk(); });
  expect(result.current.talkHeld).toBe(false);
  expect(view.track.enabled).toBe(false);
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
});
