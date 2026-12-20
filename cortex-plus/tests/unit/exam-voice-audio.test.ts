import { afterEach, expect, it, vi } from "vitest";
import { speakFromServer, startRecording } from "@/lib/learning/voice-recorder";

afterEach(() => { vi.unstubAllGlobals(); });

it("ses hatası veya iptal, dinleme sırasını başlatan doğal bitiş değildir", async () => {
  const end = vi.fn(), failed = vi.fn(), pause = vi.fn();
  const audio = { play: async () => {}, pause, removeAttribute: vi.fn(), src: "",
    onended: null as null | (() => void), onerror: null as null | (() => void) };
  vi.stubGlobal("Audio", function () { return audio; });
  vi.stubGlobal("fetch", async () => Response.json({ parts: [{ url: "/a" }, { url: "/b" }] }));
  for (const mode of ["failed", "aborted", "complete"]) {
    const signal = new AbortController();
    await speakFromServer("İki bölüm", "ada", end, signal.signal, failed);
    expect(audio.src).toBe("/a");
    audio.onended?.();
    expect(audio.src).toBe("/b");
    const late = audio.onended;
    if (mode === "failed") audio.onerror?.();
    if (mode === "aborted") signal.abort();
    late?.();
    late?.();
    expect(end).toHaveBeenCalledTimes(mode === "complete" ? 1 : 0);
  }
  expect(failed).toHaveBeenCalledTimes(1);
  expect(pause).toHaveBeenCalledTimes(3);
});

it("kayıt açılamazsa alınmış mikrofonu serbest bırakır", async () => {
  const stop = vi.fn();
  class Broken { constructor() { throw new Error("unsupported"); } }
  vi.stubGlobal("window", { MediaRecorder: Broken });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
  vi.stubGlobal("MediaRecorder", Broken);
  expect(await startRecording()).toBeNull();
  expect(stop).toHaveBeenCalledTimes(1);
});
