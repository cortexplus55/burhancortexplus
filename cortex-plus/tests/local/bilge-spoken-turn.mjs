// node --conditions=react-server tests/local/bilge-spoken-turn.mjs
// Offline: real Turkish input & Bilge recordings, capture/transport/queue and
// Opus encoding/decoding. ASR, model, synthesizer and device outputs are fixtures.
// A successful run measures samples before the DAC. It cannot certify a phone.
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import OpusScript from "opusscript";
import { require as ts } from "tsx/cjs/api";

const load = name => ts("../../src/lib/tutor/realtime/" + name + ".ts", import.meta.url);
const { CaptureCore } = load("voice-capture");
const { VoiceConversation } = load("voice-conversation");
const { parseVoiceTurnForm } = load("voice-turn-request");
const { runVoiceTurn } = load("voice-turn");
const { voiceDelivery } = load("voice-delivery");
const { elementSink, primeVoiceEngine } = load("voice-playback");
const { wavFromPcm16 } = ts("../../src/lib/ai/realtime-speech.ts", import.meta.url);
const roster = JSON.parse(readFileSync("public/ornek/ogretmen-ornekleri.json", "utf8"));
const bilge = roster.find(item => item.id === "bilge");
const student = roster.find(item => item.id === "duru");

// Cut both utterances in the silence after the first complete sentence.
const clip = (item, seconds, format, hz) => execFileSync("ffmpeg", ["-loglevel", "error", "-nostdin",
  "-i", "public/ornek/ogretmen-" + item.id + ".mp3", "-t", String(seconds), "-ac", "1", "-ar", String(hz),
  "-f", format, "-"]);
const input = clip(student, 3.85, "f32le", 48_000);
const microphone = new Float32Array(input.buffer, input.byteOffset, input.byteLength / 4);
const reply = clip(bilge, 3.75, "s16le", 24_000);
const answer = bilge.text.split(". ")[0] + ".";
const heard = student.text.split("! ")[0] + "!";

const db = pcm => {
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2;
  return 10 * Math.log10(sum / (pcm.length / 2));
};

// A phone advertising Opus but supporting only the required float conversion.
// Decode the actual packets with libopus. No hard-coded decoded samples.
globalThis.EncodedAudioChunk = class { constructor({ data }) { this.data = data; } };
globalThis.AudioDecoder = class {
  static async isConfigSupported() { return { supported: true }; }
  constructor({ output }) { this.output = output; }
  configure() {
    this.codec = new OpusScript(48000, 1, OpusScript.Application.AUDIO);
    this.state = "configured";
  }
  decode({ data }) {
    const bytes = this.codec.decode(Buffer.from(data));
    this.output({
      sampleRate: 48000, numberOfChannels: 1, numberOfFrames: bytes.length / 2, close() {},
      copyTo(to, { format }) {
        assert.equal(format, "f32-planar");
        for (let i = 0; i < to.length; i++) to[i] = bytes.readInt16LE(i * 2) / 32768;
      },
    });
  }
  async flush() {}
  close() { this.state = "closed"; this.codec.delete(); }
};

// Block the first Web Audio buffer and measure the actual backup WAV.
globalThis.window = { AudioContext: class {
  state = "running";
  createBuffer() { throw new Error("output unavailable"); }
  createBufferSource() { throw new Error("output unavailable"); }
} };
const played = [];
globalThis.Audio = class {
  paused = true;
  async play() {
    if (!this.onplaying) return; // touch to unlock playback
    const wav = Buffer.from(await resolveObjectURL(this.src).arrayBuffer());
    this.duration = (wav.length - 44) / wav.readUInt32LE(28);
    played.push({ rate: wav.readUInt32LE(24), seconds: this.duration, dbfs: db(wav.subarray(44)) });
    this.onplaying();
    this.onended();
  }
};
primeVoiceEngine();

async function check(mode, useOpus) {
  const messages = [];
  let calls = 0;
  let segments = 0;
  let recognizedDb = null;
  let error;
  const start = played.length;
  const chat = new VoiceConversation({
    sessionId: crypto.randomUUID(), endpoint: "/fixture", streamAudio: true, now: Date.now, speed: () => 1,
    sink: elementSink(), callbacks: { status() {}, card() {}, echo() {}, wake() {}, retrying() {}, researching() {},
      transcript() {}, notice(m) { if (m) messages.push(m); }, fatal(m) { messages.push(m); } },
    fetch: async (_, { body, signal }) => {
      calls++;
      const delivery = voiceDelivery(useOpus, event => events.push(event));
      const events = [];
      try {
        const parsed = parseVoiceTurnForm(body);
        assert.ok(parsed.ok);
        const request = parsed.value;
        assert.equal(request.kind, "speech");
        assert.equal(request.audioParts.length, 1);
        assert.deepEqual(request.priorText, []);
        assert.equal(Boolean(request.opus), useOpus);
        await runVoiceTurn({ ...request, voice: bilge.voice, greeting: "", instructions: "", seedHistory: [], imageDataUrl: null }, {
          now: Date.now, usage() {}, log() {}, ttsModel: "fixture", filler: async () => null,
          searchDocuments: async () => [], searchWeb: async () => null,
          stt: async file => {
            const wav = Buffer.from(await file.arrayBuffer());
            recognizedDb = db(wav.subarray(44));
            assert.ok(recognizedDb > -42);
            return { text: heard, uncertain: [], model: "fixture", seconds: (wav.length - 44) / 32000 };
          },
          llm: async ({ messages, onEvent }) => {
            assert.equal(messages.at(-1).content, heard);
            onEvent({ type: "text", text: answer });
          },
          tts: async ({ text, voice, onChunk }) => {
            assert.equal(voice, "marin");
            assert.equal(text, answer);
            for (let i = 0; i < reply.length; i += 9600) onChunk(reply.subarray(i, i + 9600));
            return { audio: wavFromPcm16(reply, 24000), mime: "audio/wav", chars: text.length };
          },
        }, delivery.send, signal);
        assert.equal(events.at(-1)?.t, "done");
        assert.ok(events.some(event => event.t === (useOpus ? "opus" : "audio_chunk")));
        return new Response(events.map(e => JSON.stringify(e)).join("\n"));
      } catch (e) { error = e; throw e; } finally { delivery.close(); }
    },
  });
  try {
    const capture = new CaptureCore(48000, {
      onSpeechStart: at => chat.speechStart(at),
      onSegment: segment => { segments++; chat.segment(segment); },
    });
    capture.setMode(mode);
    let at = 0;
    const feed = samples => { at += samples.length / 48; capture.process(samples, at); };
    feed(new Float32Array(24000));
    if (mode === "ptt") capture.pressStart(at);
    for (let i = 0; i < microphone.length; i += 960) feed(microphone.subarray(i, i + 960));
    if (mode === "ptt") capture.pressEnd(at);
    for (let i = 0; i < 100; i++) feed(new Float32Array(960));
    for (let i = 0; i < 200 && chat.busy && !error; i++) await wait(10);
    if (error) throw error;
    assert.equal(segments, 1);
    assert.equal(calls, 1);
    assert.equal(chat.busy, false);
    assert.deepEqual(messages, []);
    assert.equal(played.length - start, 1);
    const output = played[start];
    assert.equal(output.rate, useOpus ? 48000 : 24000);
    assert.ok(Math.abs(output.seconds - 3.75) < 0.05 && Math.abs(output.dbfs - db(reply)) < 4);
    console.log("PASS", mode, { segments, calls, inputDbfs: recognizedDb, output });
  } finally { chat.close(); }
}

await check("vad", true);
delete globalThis.AudioDecoder;
await check("ptt", false);
