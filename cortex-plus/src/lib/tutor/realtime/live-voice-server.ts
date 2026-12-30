import "server-only";
import type { WebSocket as Peer, RawData } from "ws";
import { z } from "zod";
import { asksForPdfDeck, explanationDeckMessage, readDeckCommand, readPodcastCommand, unclearDeckRequest, unclearPodcastRequest } from "@/lib/tutor/deck-intent";
import { turnWindowOpen, voiceActivity, voiceWallExpired } from "./billing";
import { LIVE_STT, PCM_BYTES_PER_SECOND, transcribeLive, type LiveSttUsage } from "./live-transcription";
import type { RealtimeSessionState } from "./store";
import { voiceDelivery } from "./voice-delivery";
import { normalizeTurnSpeed } from "./voice-prefs";
import { runVoiceTurn, type VoiceTurnDeps } from "./voice-turn";
import { liveSpeechSchema } from "./voice-turn-request";
import { VOICE_HISTORY_TURN_CHARS, type RealtimeActivityResponse } from "./config";

type Context = {
  authorizeReply?: (sessionId: string, signal: AbortSignal, phase: "check" | "deliver") => Promise<RealtimeActivityResponse>;
  session: (id: string, purpose: "listen" | "reply") => Promise<RealtimeSessionState | null>;
  engine: (state: RealtimeSessionState) => Promise<{ deps: VoiceTurnDeps; flushUsage: () => Promise<void>;
    meterLive?: (usage: LiveSttUsage) => void }>;
  transcribe?: typeof transcribeLive;
};

// One authenticated connection, one utterance. No audio, text or credential
// in URLs, logs or shared storage. On failure the browser still has the WAV.
export function serveLiveVoice(peer: Peer, ctx: Context): Promise<void> {
  const abort = new AbortController();
  const { signal } = abort;
  let resolve!: () => void;
  const done = new Promise<void>(finish => { resolve = finish; });
  let timer: ReturnType<typeof setTimeout>;
  let started = 0;
  let bytes = 0;
  let frames = 0;
  let sealed = false;
  let processing = false;
  let state: RealtimeSessionState | null = null;
  let sessionId: string | undefined;
  let request: ReturnType<typeof liveSpeechSchema.parse> | undefined;
  let engine: Awaited<ReturnType<Context["engine"]>> | undefined;
  let transcriber: ReturnType<typeof transcribeLive> | undefined;
  const buffered: Buffer[] = [];
  const close = () => {
    if (signal.aborted) return;
    clearTimeout(timer);
    abort.abort();
    buffered.length = 0;
    if (peer.readyState === 1) peer.close();
    if (!processing) {
      if (engine && transcriber) void engine.flushUsage().then(resolve, resolve);
      else resolve();
    }
  };
  const deadline = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(close, ms);
  };
  const write = (event: unknown) => {
    if (signal.aborted) return;
    if (peer.readyState !== 1 || peer.bufferedAmount > 3_000_000) return close();
    try { peer.send(JSON.stringify(event)); } catch { close(); }
  };
  // Socket preparation is not a paid question. A sealed utterance requires a new,
  // active server snapshot before it can generate an answer.
  const allowed = (current: RealtimeSessionState, reply: boolean) => {
    const now = Date.now();
    if (!current.activity) return turnWindowOpen({ connectedAt: current.connectedAt, minutes: current.minutes.length, now });
    return current.connectedAt !== null && !voiceWallExpired(current.connectedAt, now)
      && (!reply || voiceActivity(current.activity, current.minutes.length, now).active);
  };
  const answer = async () => {
    if (!request || !transcriber || !engine || !state || signal.aborted || processing) return;
    processing = true;
    const delivery = voiceDelivery(request.opus, write);
    const { deps, flushUsage } = engine;
    try {
      const at = Date.now();
      transcriber.finish();
      // Overlap the output socket handshake with recognition and access
      // revalidation. No text or audio generation until after screening.
      deps.prepareVoice?.(signal);
      const { metered, sessionId } = request;
      const authorize = ctx.authorizeReply;
      if (metered && !authorize) return;
      const [speech, current] = await Promise.all([transcriber.result, ctx.session(sessionId, metered ? "listen" : "reply")]);
      if (signal.aborted || !speech || !current || !allowed(current, !metered)) return;
      // Commands with a credit impact still need the file recognizer's
      // word-level confidence checks. Let the client replay the original WAV.
      if (readPodcastCommand(speech.text) || explanationDeckMessage(speech.text) || readDeckCommand(speech.text) || asksForPdfDeck(speech.text) || unclearDeckRequest(speech.text) || unclearPodcastRequest(speech.text)) {
        deps.usage({ kind: "stt", model: LIVE_STT, tokensIn: Math.max(1, Math.round(speech.seconds * 3)), tokensOut: 0 });
        return;
      }
      deps.log("voice_live_ready", { waitMs: Date.now() - at, frames, bytes });
      deadline(55_000);
      await runVoiceTurn({
        kind: "speech", audioParts: [], liveSpeech: speech, priorText: [], imageDataUrl: null,
        history: request.history.map(t => ({ role: t.role, text: t.text.slice(0, VOICE_HISTORY_TURN_CHARS) })),
        source: current.source,
        pointedStep: request.pointedStep,
        speed: normalizeTurnSpeed(request.speed), voice: current.voice ?? "",
        knownLevel: current.knownLevel,
        instructions: current.instructions ?? "", seedHistory: current.seedHistory ?? [], greeting: "", stream: true,
      }, {
        ...deps, filler: async () => null,
        ...(metered && authorize ? {
          authorizeReply: (signal: AbortSignal, phase: "check" | "deliver") => authorize(sessionId, signal, phase),
        } : {}),
      }, delivery.send, signal);
    } finally {
      delivery.close();
      close();
      try { await flushUsage(); } finally { resolve(); }
    }
  };
  const open = async (id: string) => {
    state = await ctx.session(id, "listen");
    if (signal.aborted || !state || !allowed(state, false)) return close();
    engine = await ctx.engine(state);
    if (signal.aborted) return;
    transcriber = (ctx.transcribe ?? transcribeLive)(text => write({ t: "draft", text }), signal, undefined, engine.meterLive);
    void transcriber.result.then(result => { if (!result) close(); });
    for (const part of buffered.splice(0)) transcriber.push(part);
    if (sealed) await answer();
  };

  deadline(15_000);
  peer.on("close", close);
  peer.on("error", close);
  peer.on("message", (data: RawData, binary: boolean) => {
    if (signal.aborted) return;
    if (sealed || !Buffer.isBuffer(data)) return close();
    if (!sessionId) {
      if (binary || data.length !== 36) return close();
      const id = z.string().uuid().safeParse(data.toString());
      if (!id.success) return close();
      sessionId = id.data;
      void open(sessionId).catch(close);
      return;
    }
    if (!request) {
      if (binary || data.length > 80_000) return close();
      try { request = liveSpeechSchema.parse(JSON.parse(data.toString())); } catch { return close(); }
      if (request.sessionId !== sessionId) return close();
      started = Date.now();
      deadline(48_000);
      return;
    }
    if (!binary) {
      if (data.toString() !== "seal" || bytes < PCM_BYTES_PER_SECOND / 10) return close();
      sealed = true;
      deadline(4_000);
      if (transcriber) void answer().catch(close);
      return;
    }
    bytes += data.length;
    frames++;
    // Bound queued audio, message count, duration and untrusted upload rate.
    const seconds = Math.min(46, 3 + (Date.now() - started) / 1000);
    if (frames > 1400 || !data.length || data.length % 2 || data.length > 64_000 ||
        bytes > seconds * PCM_BYTES_PER_SECOND || (state && !allowed(state, false))) return close();
    if (transcriber) transcriber.push(data);
    else buffered.push(data);
  });
  return done;
}
