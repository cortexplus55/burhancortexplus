import { vi } from "vitest";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { CaptureCore, type CaptureCallbacks } from "@/lib/tutor/realtime/voice-capture";
import type { PlaybackHandlers, PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import type { RealtimeClientDeps } from "@/lib/tutor/realtime/use-realtime-tutor";

/*
  Canlı sesli öğretmenin istemci testleri için ortak sahte bağımlılıklar (yazı tabanlı ses motoru, 4 Aralık 2026):
  mikrofon izi, gerçek `CaptureCore` (test sözü doğrudan bildirir ya da kare besler), elle bitirilen çalıcı ve oturum
  uçlarını (açılış, /connected, /tick, /end, /turn) taklit eden fetch. /turn NDJSON olay akışı döner.
*/

export const AUDIO_B64 = "AAAA";

export type TurnRequest = {
  kind: string;
  speed: string;
  audio: number;
  image: boolean;
  priorText: string[];
  history: { role: string; text: string }[];
};

export type Call = { url: string; body: Record<string, unknown> | null; turn?: TurnRequest; signal?: AbortSignal | null };

export type VoiceClientOptions = {
  create?: Record<string, unknown>;
  createStatus?: number;
  micError?: string;
  connected?: Record<string, unknown>;
  connectedStatus?: number;
  tick?: Record<string, unknown>;
  tickStatus?: number;
  endSaved?: boolean;
  /** Tur cevabı: olay listesi ya da HTTP durumu ile gövde. Verilmezse varsayılan selam / cevap. */
  turn?: (request: TurnRequest, index: number) => VoiceTurnEvent[] | { status: number; body: Record<string, unknown> } | "network" | undefined;
};

export function speechReply(text: string, answer: string): VoiceTurnEvent[] {
  return [
    { t: "stt", text, uncertain: [], model: "gpt-4o-transcribe", fallback: false },
    { t: "status", status: "answering" },
    { t: "sentence", index: 0, text: answer },
    { t: "audio", index: 0, audio: AUDIO_B64, mime: "audio/mpeg" },
    { t: "done", text: answer },
  ];
}

export function greetingReply(text = "Merhaba! Ne sormak istersin?"): VoiceTurnEvent[] {
  return [
    { t: "sentence", index: 0, text },
    { t: "audio", index: 0, audio: AUDIO_B64, mime: "audio/mpeg" },
    { t: "done", text },
  ];
}

/** Çalıcı: her klip kendiliğinden (ya da `autoStart` kapalıyken `start()` ile) başlar; test `end()` ile bitirir. */
export class FakeSink implements PlaybackSink {
  plays: { rate: number; handlers: PlaybackHandlers; stopped: boolean; started: boolean }[] = [];
  autoStart = true;
  durationMs = 400;
  play(_clip: unknown, rate: number, handlers: PlaybackHandlers) {
    const entry = { rate, handlers, stopped: false, started: false };
    this.plays.push(entry);
    queueMicrotask(() => {
      if (entry.stopped || entry.started || !this.autoStart) return;
      entry.started = true;
      handlers.onStart(this.durationMs);
    });
    return () => {
      entry.stopped = true;
    };
  }
  /** Bekleyen klibi başlatır (süre ms). */
  start(durationMs = this.durationMs) {
    const current = [...this.plays].reverse().find((entry) => !entry.stopped && !entry.started);
    if (!current) return;
    current.started = true;
    current.handlers.onStart(durationMs);
  }
  /** Çalan klibi bitirir. */
  end() {
    const current = [...this.plays].reverse().find((entry) => !entry.stopped);
    if (!current) return;
    current.stopped = true;
    current.handlers.onEnd();
  }
  get stoppedCount() {
    return this.plays.filter((entry) => entry.stopped).length;
  }
}

export function makeVoiceClient(options: VoiceClientOptions = {}) {
  const calls: Call[] = [];
  const track = { enabled: true, stop: vi.fn() };
  const clock = { now: 0 };
  const sink = new FakeSink();
  const captures: { core: CaptureCore; callbacks: CaptureCallbacks; closed: boolean }[] = [];
  let turnIndex = 0;

  const turnResponse = (request: TurnRequest): Response => {
    const index = turnIndex;
    turnIndex += 1;
    const scripted = options.turn?.(request, index);
    if (scripted === "network") throw new TypeError("network");
    if (scripted && !Array.isArray(scripted)) {
      return new Response(JSON.stringify(scripted.body), { status: scripted.status, headers: { "Content-Type": "application/json" } });
    }
    const events =
      scripted ?? (request.kind === "greeting" ? greetingReply() : speechReply("Öğrencinin sorusu", "Öğretmenin cevabı."));
    return new Response(events.map((event) => JSON.stringify(event)).join("\n") + "\n", {
      headers: { "Content-Type": "application/x-ndjson" },
    });
  };

  const deps: Partial<RealtimeClientDeps> = {
    now: () => clock.now,
    getUserMedia: vi.fn(async () => {
      if (options.micError) throw Object.assign(new Error("x"), { name: options.micError });
      return { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
    }),
    createAudioContext: () => null,
    createCapture: ({ callbacks }) => {
      const core = new CaptureCore(16_000, callbacks);
      const entry = { core, callbacks, closed: false };
      captures.push(entry);
      return {
        core,
        close: () => {
          entry.closed = true;
        },
      };
    },
    createSink: () => sink,
    prime: vi.fn(),
    sleep: async () => undefined,
    fetch: vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const path = String(url);
      if (init?.body instanceof FormData) {
        const form = init.body;
        const turn: TurnRequest = {
          kind: String(form.get("kind")),
          speed: String(form.get("speed")),
          audio: form.getAll("audio").length,
          image: form.has("image"),
          priorText: JSON.parse(String(form.get("priorText") ?? "[]")) as string[],
          history: JSON.parse(String(form.get("history") ?? "[]")) as { role: string; text: string }[],
        };
        calls.push({ url: path, body: null, turn, signal: init.signal ?? null });
        return turnResponse(turn);
      }
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      calls.push({ url: path, body });
      if (path.endsWith("/end")) {
        return new Response(JSON.stringify({ ok: true, conversationId: "conv-9", seconds: 10, chargedMinutes: 1, saved: options.endSaved ?? true }));
      }
      if (path.endsWith("/connected")) {
        return new Response(
          JSON.stringify(options.connected ?? { ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true }),
          { status: options.connectedStatus ?? 200 },
        );
      }
      if (path.endsWith("/tick")) {
        return new Response(
          JSON.stringify(options.tick ?? { ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true }),
          { status: options.tickStatus ?? 200 },
        );
      }
      return new Response(
        JSON.stringify(
          options.create ?? {
            ok: true,
            sessionId: "s-1",
            access: "paid",
            minuteSeconds: 60,
            minuteCredits: 15,
            warnSeconds: 15,
            maxSeconds: 1800,
            tickLeadSeconds: 0,
            boardCardMax: 6,
          },
        ),
        { status: options.createStatus ?? 200 },
      );
    }) as unknown as typeof fetch,
  };

  const capture = () => captures[captures.length - 1]!;
  return {
    deps,
    calls,
    track,
    clock,
    sink,
    captures,
    capture,
    turns: () => calls.filter((call) => call.turn).map((call) => call.turn!),
    /** Öğrenci bir söz söyledi (VAD başladı ve bitti). */
    say: (durationMs = 900) => {
      const entry = capture();
      const startedAt = clock.now;
      entry.callbacks.onSpeechStart(startedAt);
      clock.now += durationMs;
      entry.callbacks.onSegment({
        wav: new Uint8Array(64),
        startedAt,
        endedAt: clock.now,
        durationMs,
        source: "vad",
      });
    },
  };
}
