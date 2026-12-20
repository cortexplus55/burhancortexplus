// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { UseRealtimeTutorOptions } from "@/lib/tutor/realtime/use-realtime-tutor";
import { VoiceCheck } from "@/app/admin/ses-deneyi/voice-check";

const demo = vi.hoisted(() => ({
  status: "idle",
  options: {} as UseRealtimeTutorOptions,
  stop: vi.fn(),
  play: vi.fn(),
  close: vi.fn(async () => {}),
  release: vi.fn(),
}));

vi.mock("@/components/chat/realtime/realtime-call-screen", () => ({ RealtimeCallScreen: () => null }));
vi.mock("@/lib/tutor/realtime/use-realtime-tutor", () => ({
  useRealtimeTutor: (options: UseRealtimeTutorOptions) => {
    demo.options = options;
    return {
      status: demo.status, access: "founder", cards: [], stop: demo.stop,
      start: () => options.deps!.getUserMedia!({ audio: true }),
    };
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.useRealTimers();
  demo.status = "idle";
});

function setup(url: string) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://demo.invalid");
  const request = vi.fn().mockResolvedValueOnce(Response.json({ parts: [{ url }] })).mockResolvedValueOnce(new Response("wav"));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("OfflineAudioContext", class {
    async decodeAudioData() { return { duration: 3 }; }
  });
  vi.stubGlobal("AudioContext", class {
    currentTime = 1;
    close = demo.close;
    async resume() {}
    createConstantSource() { return { offset: { value: 1 }, start() {}, connect() {} }; }
    createBufferSource() { return { start: demo.play, connect() {} }; }
    createMediaStreamDestination() { return { stream: { getTracks: () => [{ stop: demo.release }] } }; }
  });
  const view = render(<VoiceCheck />);
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Soru sesini hazırla"));
  return { view, request };
}

it("başka kaynaktan ses indirmez ve oturumu açmaz", async () => {
  const { request } = setup("https://other.invalid/clip");
  expect(await screen.findByText(/Görüşme açılmadı/)).toBeTruthy();
  expect(request).toHaveBeenCalledOnce();
  expect(screen.queryByText("Sesli deneyi başlat")).toBeNull();
});

it("sanal mikrofon yalnızca selamdan sonra bir kez konuşur, süre dolunca kapanır", async () => {
  const { view } = setup("https://demo.invalid/clip");
  const button = await screen.findByText("Sesli deneyi başlat");
  vi.useFakeTimers();
  fireEvent.click(button);
  demo.status = "speaking";
  act(() => demo.options.onSessionVoice?.("marin"));
  expect(demo.play).not.toHaveBeenCalled();
  demo.status = "listening";
  view.rerender(<VoiceCheck />);
  demo.status = "thinking";
  view.rerender(<VoiceCheck />);
  demo.status = "listening";
  view.rerender(<VoiceCheck />);
  expect(demo.play).toHaveBeenCalledOnce();
  act(() => { vi.advanceTimersByTime(50_000); });
  expect(demo.stop).toHaveBeenCalledOnce();
  view.unmount();
  expect(demo.close).toHaveBeenCalledOnce();
  expect(demo.release).toHaveBeenCalledOnce();
});
