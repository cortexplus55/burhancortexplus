import { acceptsOpus } from "./voice-opus-client";
import type { VoiceHistoryTurn } from "../realtime-instructions";

export type ListeningTurn = {
  audio: (pcm: Uint8Array, quietMs: number) => void;
  response: (signal: AbortSignal) => Promise<Response | null>;
  cancel: () => void;
};

// The socket is opened while the mic is idle, but no audio is sent until
// the local detector has heard speech. A socket has exactly one consumer.
export function openListener(endpoint: string, sessionId: string): WebSocket | null {
  if (typeof WebSocket === "undefined" || typeof location === "undefined" || location.protocol !== "https:") return null;
  try {
    const url = new URL(endpoint + "/listen", location.href);
    if (url.origin !== location.origin) return null;
    url.protocol = "wss:";
    const peer = new WebSocket(url);
    // Complete access checks and negotiate the upstream connection before
    // the first word. No audio or history is part of this handshake.
    peer.addEventListener("open", () => {
      if (peer.readyState === 1) peer.send(sessionId);
    }, { once: true });
    return peer;
  } catch { return null; }
}

type ListenOptions = {
  metered?: boolean;
  sessionId: string;
  history: VoiceHistoryTurn[];
  pointedStep?: string;
  speed: number;
  draft: (text: string | null) => void;
};

export function beginListening(peer: WebSocket, options: ListenOptions): ListeningTurn {
  const encoder = new TextEncoder();
  const waiting: (string | Uint8Array)[] = [];
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { controller = c; } });
  let resolve!: (value: Response | null) => void;
  const first = new Promise<Response | null>(ready => { resolve = ready; });
  let initialized = false;
  let sealed = false;
  let superseded = false;
  let published = false;
  let closed = false;
  let sentBytes = 0;
  let hasEvents = false;
  let active: AbortSignal | undefined;
  const cancel = () => {
    if (closed) return;
    closed = true;
    active?.removeEventListener("abort", cancel);
    waiting.length = 0;
    if (!published) options.draft(null);
    resolve(null);
    try { controller.close(); } catch { /* consumer already cancelled */ }
    peer.close();
  };
  const send = (data: string | Uint8Array) => {
    if (closed) return;
    if (!initialized || peer.readyState === 0) {
      waiting.push(data);
      return;
    }
    if (peer.readyState !== 1 || peer.bufferedAmount > 512_000) return cancel();
    try { peer.send(data as string | Uint8Array<ArrayBuffer>); } catch { cancel(); }
  };
  const flush = () => {
    if (!initialized || peer.readyState !== 1) return;
    for (const data of waiting.splice(0)) send(data);
  };
  peer.onopen = flush;
  peer.onerror = peer.onclose = cancel;
  peer.onmessage = ({ data }) => {
    if (closed || typeof data !== "string") return;
    try {
      const event = JSON.parse(data);
      if (event.t === "draft") {
        if (!published && typeof event.text === "string") options.draft(event.text);
        return;
      }
      if (!sealed) return cancel();
      // Buffer events without a reader until local end-of-speech. No
      // transcript, card, command, sound or preview can escape early.
      controller.enqueue(encoder.encode(data + "\n"));
      if (!hasEvents) {
        hasEvents = true;
        resolve(new Response(body, { headers: { "Content-Type": "application/x-ndjson" } }));
      }
      if (event.t === "done" || event.t === "error") cancel();
    } catch { cancel(); }
  };
  void Promise.resolve(acceptsOpus()).then(opus => {
    if (closed) return;
    initialized = true;
    waiting.unshift(JSON.stringify({ sessionId: options.sessionId, history: options.history, pointedStep: options.pointedStep,
      speed: options.speed, opus, metered: options.metered || undefined }));
    flush();
  }).catch(cancel);
  const seal = () => {
    if (closed || sealed) return;
    sealed = true;
    send("seal");
  };
  return {
    audio(pcm, quietMs) {
      // A new syllable invalidates the entire tentative answer. The normal
      // WAV includes both sides of this pause and remains authoritative.
      if (sealed) {
        if (quietMs === 0) {
          superseded = true;
          cancel();
        }
        return;
      }
      if (closed) return;
      sentBytes += pcm.byteLength;
      if (sentBytes > 46 * 48_000) return cancel();
      send(pcm);
      // Give a short opening phrase time to continue. The rolling buffer
      // includes ~450 ms of pre-roll. This never shortens the VAD window.
      const voicedMs = sentBytes / 48 - quietMs - 450;
      // A tentative gap can still be cancelled while the learner continues.
      // Only the final response() may submit a question for paid generation.
      if (!options.metered && quietMs >= (voicedMs < 550 ? 380 : 165)) seal();
    },
    async response(signal) {
      if (superseded || signal.aborted) { cancel(); return null; }
      options.draft(null);
      published = true;
      if (!closed) {
        active = signal;
        active.addEventListener("abort", cancel, { once: true });
        seal();
      }
      const timer = setTimeout(cancel, 1700);
      try { return await first; } finally { clearTimeout(timer); }
    },
    cancel,
  };
}
