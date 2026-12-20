import "server-only";
import OpusScript from "opusscript";
import type { VoiceTurnEvent } from "./config";

type Write = (event: VoiceTurnEvent) => void;
type SentenceAudio = Extract<VoiceTurnEvent, { t: "audio" }>;
const BITRATE = 24_000;

// Only shorten a near-silent prefix on the first 24 kHz block. Leave
// 80 ms before even a quiet consonant. Never trim pauses inside speech.
function firstSpeechBlock(pcm: Buffer) {
  const keep = 80 * 24;
  let at = 0;
  while (at < keep + 400 * 24 && at * 2 + 1 < pcm.length && Math.abs(pcm.readInt16LE(at * 2)) <= 32) at++;
  return at > keep ? pcm.subarray((at - keep) * 2) : pcm;
}

// One encoder per sentence. Bound the first line of NDJSON even if the
// provider sends a whole second of audio in a single message.
class SpeechEncoder {
  private readonly codec: OpusScript;
  private tail = Buffer.alloc(0);
  private readonly frame: number;
  private first = true;

  constructor(private readonly index: number, rate: 16000 | 24000, private readonly write: Write) {
    this.frame = rate / 50;
    this.codec = new OpusScript(rate, 1, OpusScript.Application.AUDIO);
    try {
      this.codec.setBitrate(BITRATE);
    } catch (error) {
      this.close();
      throw error;
    }
  }

  push(data: Buffer, last = false) {
    const size = 2 * this.frame;
    // Drain the Opus lookahead and pad only the last 20 ms frame.
    const length = this.tail.length + data.length;
    const bytes = last
      ? Buffer.concat([this.tail, data, Buffer.alloc(Math.ceil((length + size / 2) / size) * size - length)])
      : this.tail.length ? Buffer.concat([this.tail, data]) : data;
    let offset = 0;
    let packets: string[] = [];
    while (offset + size <= bytes.length) {
      packets.push(this.codec.encode(bytes.subarray(offset, offset + size), this.frame).toString("base64"));
      offset += size;
      if (packets.length >= (this.first ? 2 : 6) || offset + size > bytes.length) {
        this.write({ t: "opus", index: this.index, packets });
        packets = [];
        this.first = false;
      }
    }
    this.tail = Buffer.from(bytes.subarray(offset));
  }

  close() {
    this.codec.delete();
  }
}

// Only accept our mono PCM16 WAV envelope. Unknown formats travel unchanged.
function wav(audio: SentenceAudio) {
  if (!audio.audio || audio.mime !== "audio/wav") return null;
  const bytes = Buffer.from(audio.audio, "base64");
  if (bytes.length <= 44 || bytes.length % 2 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 16) !== "WAVEfmt " || bytes.readUInt32LE(16) !== 16 ||
      bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 || bytes.readUInt16LE(34) !== 16 ||
      bytes.toString("ascii", 36, 40) !== "data" || bytes.readUInt32LE(40) !== bytes.length - 44) return null;
  const rate = bytes.readUInt32LE(24);
  if (rate !== 16_000 && rate !== 24_000) return null;
  return { rate, pcm: bytes.subarray(44) } as const;
}

export function voiceDelivery(requested: boolean, output: Write) {
  let opus = requested;
  let current: SpeechEncoder | null = null;
  let next = 0;
  const waiting = new Map<number, SentenceAudio>();
  const started = Date.now();
  let firstWriteMs: number | null = null;
  let firstBytes = 0;
  let audioBytes = 0;
  let packed = false;
  const write: Write = event => {
    if (event.t === "opus" || event.t === "audio_chunk" || (event.t === "audio" && event.audio)) {
      const bytes = Buffer.byteLength(JSON.stringify(event)) + 1;
      if (firstWriteMs === null) {
        firstBytes = bytes;
        firstWriteMs = Date.now() - started;
      }
      if (event.t === "opus") packed = true;
      audioBytes += bytes;
    }
    output(event);
  };
  const encoder = (index: number, rate: 16000 | 24000) => {
    try {
      return new SpeechEncoder(index, rate, write);
    } catch {
      opus = false;
      console.warn("voice_opus_unavailable");
      return null;
    }
  };
  const release = () => {
    current?.close();
    current = null;
  };
  const complete = (event: SentenceAudio) => {
    const clip = opus && !current ? wav(event) : null;
    if (clip) current = encoder(event.index, clip.rate);
    if (!current) return write(event);
    try {
      current.push(clip?.pcm ?? Buffer.alloc(0), true);
      write({ t: "audio", index: event.index, mime: "audio/opus", streamed: true, failed: event.failed });
    } finally {
      release();
    }
  };
  const send: Write = event => {
    if (event.t === "audio_chunk") {
      const raw = Buffer.from(event.pcm, "base64");
      const data = requested && event.index === 0 && firstWriteMs === null ? firstSpeechBlock(raw) : raw;
      if (opus && !current) current = encoder(event.index, 24_000);
      if (current) return current.push(data);
      for (let i = 0; i < data.length; i += 1920) {
        write({ ...event, pcm: data.subarray(i, i + 1920).toString("base64") });
      }
      return;
    }
    if (event.t !== "audio") return write(event);
    // Only sentence zero streams from the provider. Never put a whole WAV
    // from a later, faster job ahead of it. Text and board events stay live.
    waiting.set(event.index, event);
    while (waiting.has(next)) {
      const audio = waiting.get(next)!;
      waiting.delete(next++);
      complete(audio);
    }
  };
  return {
    send,
    close() {
      release();
      waiting.clear();
      if (audioBytes) console.info("voice_delivery", { packed, firstWriteMs, firstBytes, audioBytes });
    },
  };
}
