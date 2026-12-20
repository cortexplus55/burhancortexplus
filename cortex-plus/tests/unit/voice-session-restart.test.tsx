// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient } from "./helpers/voice-client";

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("önceki izin isteğinin geç reddi yeni görüşmenin mikrofonunu kapatmaz", async () => {
  const view = makeVoiceClient();
  const first = Promise.withResolvers<MediaStream>();
  let calls = 0;
  const deps = {
    ...view.deps,
    getUserMedia: (constraints: MediaStreamConstraints) =>
      ++calls === 1 ? first.promise : view.deps.getUserMedia!(constraints),
  };
  const { result } = renderHook(() => useRealtimeTutor({ deps }));
  let initial!: Promise<void>;
  act(() => { initial = result.current.start(); });
  act(() => result.current.stop());
  await act(async () => { await result.current.start(); });
  await act(async () => {
    first.reject(new DOMException("iptal", "NotAllowedError"));
    await initial;
  });
  expect(result.current.problem).toBeNull();
  expect(view.capture().closed).toBe(false);
  expect(view.track.enabled).toBe(true);
  expect(view.track.stop).not.toHaveBeenCalled();
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
});

it("eski oturumun bağlantı reddi ve eski mikrofon olayları yeni dersi etkilemez", async () => {
  const view = makeVoiceClient();
  const first = Promise.withResolvers<Response>();
  let connections = 0;
  const request: typeof fetch = (url, init) =>
    String(url).endsWith("/connected") && ++connections === 1 ? first.promise : view.deps.fetch!(url, init);
  const { result } = renderHook(() => useRealtimeTutor({ deps: { ...view.deps, fetch: request } }));
  let initial!: Promise<void>;
  await act(async () => { initial = result.current.start(); });
  expect(connections).toBe(1);
  expect(view.track.enabled).toBe(false);
  const old = view.capture().callbacks;
  act(() => result.current.stop());
  await act(async () => { await result.current.start(); });
  await act(async () => {
    old.onSpeechStart(0);
    old.onSegment({ wav: new Uint8Array(2), startedAt: 0, endedAt: 700, durationMs: 700, source: "vad" });
    first.resolve(Response.json({ ok: false, code: "session_gone" }, { status: 409 }));
    await initial;
  });
  expect(result.current.problem).toBeNull();
  expect(view.capture().closed).toBe(false);
  expect(view.track.enabled).toBe(true);
  expect(view.turns().map(t => t.kind)).toEqual(["greeting"]);
  expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
});
