import "server-only";
import { REALTIME_URL } from "@/lib/ai/realtime-speech";
import { VOICE_STT_LANGUAGE } from "./config";
import { meanTokenProbability } from "./listen-guard";
import { uncertainWords, type SttResult } from "./voice-stt";

export const LIVE_STT = "gpt-live-transcribe";
export const PCM_BYTES_PER_SECOND = 48_000;
const TRANSCRIBE_URL = REALTIME_URL + "?intent=transcription";

export type LiveSttUsage = {
  response?: string; seconds?: number; reported: boolean; outcome: "completed" | "cancelled" | "failed";
};

// One upstream session per utterance. Only the server holds a credential.
// A draft is for the screen only. Never reconstruct a final from deltas.
export function transcribeLive(
  partial: (text: string) => void,
  signal: AbortSignal,
  connect = () => {
    const NativeSocket = globalThis.WebSocket as unknown as new (
      url: string, options: { headers: { Authorization: string } },
    ) => WebSocket;
    if (!process.env.OPENAI_API_KEY) throw new Error("no_transcriber");
    return new NativeSocket(TRANSCRIBE_URL, { headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY } });
  },
  meter?: (usage: LiveSttUsage) => void,
) {
  const socket = connect();
  const waiting: Buffer[] = [];
  let ready = false;
  let sealed = false;
  let stopped = false;
  let bytes = 0;
  let draft = "";
  let item: string | undefined;
  let sent = false;
  let reported: number | undefined;
  let complete!: (result: SttResult | null) => void;
  const result = new Promise<SttResult | null>(resolve => { complete = resolve; });
  const stop = (value: SttResult | null = null) => {
    if (stopped) return;
    stopped = true;
    waiting.length = 0;
    signal.removeEventListener("abort", cancel);
    // Yerel kuyrukta kalmış ses sağlayıcıya gönderilmedi. Yarım bağlantıda
    // gönderilen bayttan ücret veya başarı sonucu türetme.
    if (sent) meter?.({ response: item, seconds: reported ?? value?.seconds, reported: reported !== undefined,
      outcome: value ? "completed" : signal.aborted ? "cancelled" : "failed" });
    complete(value);
    socket.close();
  };
  const cancel = () => stop();
  const send = (payload: object) => {
    if (stopped) return;
    try { socket.send(JSON.stringify(payload)); } catch { stop(); }
  };
  const append = (pcm: Buffer) => {
    send({ type: "input_audio_buffer.append", audio: pcm.toString("base64") });
    if (!stopped) sent = true;
  };
  const commit = () => send({ type: "input_audio_buffer.commit" });
  socket.onopen = () => send({
    type: "session.update",
    session: {
      type: "transcription",
      audio: { input: {
        format: { type: "audio/pcm", rate: 24_000 },
        transcription: { model: LIVE_STT, language: VOICE_STT_LANGUAGE, delay: "low" },
        turn_detection: null,
      } },
      include: ["item.input_audio_transcription.logprobs"],
    },
  });
  socket.onmessage = ({ data }) => {
    if (stopped) return;
    try {
      const event = JSON.parse(String(data));
      switch (event.type) {
        case "session.updated":
          if (ready) return;
          ready = true;
          for (const pcm of waiting.splice(0)) append(pcm);
          if (sealed) commit();
          break;
        case "input_audio_buffer.committed":
          if (!sealed || !event.item_id || item) return stop();
          item = event.item_id;
          break;
        case "conversation.item.input_audio_transcription.delta":
          if (typeof event.delta === "string" && draft.length < 2000) {
            draft += event.delta;
            partial(draft.trim());
          }
          break;
        case "conversation.item.input_audio_transcription.completed": {
          if (!item || item !== event.item_id || typeof event.transcript !== "string") return stop();
          const seconds = event.usage?.seconds;
          if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) reported = seconds;
          const text = event.transcript.trim();
          if (!text || text.length > 2000) return stop();
          stop({
            text, model: LIVE_STT, fallback: false, seconds: bytes / PCM_BYTES_PER_SECOND,
            uncertain: uncertainWords(event.logprobs),
            confidence: meanTokenProbability(event.logprobs ?? null),
          });
          break;
        }
        case "conversation.item.input_audio_transcription.failed":
        case "error":
          stop();
      }
    } catch { stop(); }
  };
  socket.onclose = socket.onerror = cancel;
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  return {
    result,
    push(pcm: Buffer) {
      if (sealed || stopped) return;
      bytes += pcm.length;
      if (ready) append(pcm);
      else waiting.push(pcm);
    },
    finish() {
      if (sealed || stopped) return;
      sealed = true;
      if (ready) commit();
    },
  };
}
