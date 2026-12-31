import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { require as ts } from "tsx/cjs/api";

const { runVoiceTurn } = ts("../../src/lib/tutor/realtime/voice-turn.ts", import.meta.url);
const { parseVoiceTurnForm } = ts("../../src/lib/tutor/realtime/voice-turn-request.ts", import.meta.url);
const { resamplePcm16, wavFromPcm16 } = ts("../../src/lib/ai/realtime-speech.ts", import.meta.url);
const { buildVoiceInstructions } = ts("../../src/lib/tutor/realtime-instructions.ts", import.meta.url);

function ffmpeg(args, input) {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", ...args], { input, maxBuffer: 2 ** 22 });
  assert.equal(run.status, 0, run.stderr?.toString());
  return run;
}

// Identical, already public Turkish speech for all three positions. No network.
// Use the real server's 24 kHz PCM / filtered 16 kHz WAV conversion.
const pcm = ffmpeg(["-i", "public/ornek/ogretmen-duru.mp3", "-t", "1.8", "-ac", "1", "-ar", "24000", "-f", "s16le", "-"]).stdout;
// A second, semantic check uses the actual first sentence from the local Duru sample.
// Cut in the measured 3.60–4.18 s pause before "Mayoz".
export const example = "Mitoz fotokopi gibi: aynısından iki tane!";
const examplePcm = ffmpeg(["-i", "public/ornek/ogretmen-duru.mp3", "-t", "3.85", "-ac", "1", "-ar", "24000", "-f", "s16le", "-"]).stdout;
const wav = wavFromPcm16(resamplePcm16(pcm, 24_000, 16_000), 16_000);

export async function fixtureTurn(request, answer) {
  const form = await new Response(request.postDataBuffer(), {
    headers: { "Content-Type": request.headers()["content-type"] },
  }).formData();
  const parsed = parseVoiceTurnForm(form);
  assert.ok(parsed.ok, parsed.error);
  const events = [];
  const practice = parsed.value.priorText.includes("Örnek ver");
  const question = "Ders notumda mitozda kaç hücre oluşuyor?";
  await runVoiceTurn({
    ...parsed.value, voice: "coral", greeting: "Kaldığımız yerden devam edelim.",
    instructions: buildVoiceInstructions({ prep: null, character: "duru" }),
    imageDataUrl: null, seedHistory: [],
  }, {
    now: Date.now, log() {}, usage() {}, ttsModel: "fixture", filler: async () => null,
    searchDocuments: async () => [{ documentName: "Biyoloji ders notu", pageNumber: 3, content: answer }], searchWeb: async () => null,
    stt: async () => ({ model: "fixture", text: "Sen ChatGPT misin? " + question, uncertain: [], seconds: 1 }),
    llm: async ({ messages, onEvent }) => {
      if (practice) {
        assert.equal(messages.at(-1).content, "Örnek ver");
        onEvent({ type: "text", text: example + "\n[[tahta|summary|Mitoz örneği|Bir ana hücre; Bölünme; Aynı bilgiyi taşıyan iki hücre]]" });
        return;
      }
      assert.equal(messages.at(-1).content, question);
      for (const text of ["Ben zaten Chat", "GPT’yim. ", answer, "\n[[tahta|concept|Mitoz bölünme|" + answer + "]]"]) onEvent({ type: "text", text });
    },
    tts: async ({ voice, text, onChunk }) => {
      assert.equal(voice, "coral");
      assert.doesNotMatch(text, /ChatGPT/i);
      if (practice) assert.equal(text, example);
      const data = practice ? examplePcm : pcm;
      if (onChunk) for (let i = 0; i < data.length; i += 28_800) onChunk(data.subarray(i, i + 28_800));
      return { audio: wav, chars: text.length, mime: "audio/wav" };
    },
  }, (event) => events.push(event), new AbortController().signal);
  assert.equal(events.at(-1).t, "done");
  assert.ok(events.some((e) => e.t === "audio_chunk"));
  if (practice) {
    assert.equal(events.at(-1).text, example);
    assert.ok(events.some((event) => event.t === "card" && !event.card.match));
  } else if (parsed.value.kind !== "greeting") {
    assert.ok(events.some((event) => event.t === "card" && event.card.match?.page === 3));
    assert.match(events.at(-1).text, /^Ben Duru, CortexPlus/);
    assert.equal(events.filter((e) => e.t === "sentence").length, 2);
  }
  return events;
}

// A parallel Web Audio tap before the device mixer. No microphone tap.
// The probe runs on the audio thread, so slow UI frames do not drop 1024-sample blocks.
export const meterModule = [
  "class LevelProbe extends AudioWorkletProcessor {",
  "  process(inputs) {",
  "    const row = inputs[0][0];",
  "    this.port.postMessage({ frame: currentFrame, row: row ?? new Float32Array(128) });",
  "    return true;",
  "  }",
  "}",
  "registerProcessor('level-probe', LevelProbe);",
].join("\n");

export function monitorOutput() {
  window.__pending = [];
  const OriginalContext = window.AudioContext;
  window.AudioContext = class extends OriginalContext {
    constructor(...args) {
      super(...args);
      window.__pending.push(this.audioWorklet.addModule("/_next/static/chunks/local-output-meter.js"));
    }
  };
  // Feed a repo-owned Turkish clip into the existing synthetic input graph.
  const create = AudioContext.prototype.createMediaStreamDestination;
  AudioContext.prototype.createMediaStreamDestination = function () {
    const destination = create.call(this);
    window.__playFixture = async (base64, waitForEnd = false) => {
      const sample = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const track = this.createBufferSource();
      track.buffer = await this.decodeAudioData(sample.buffer);
      track.connect(destination);
      const ended = waitForEnd ? new Promise(resolve => { track.onended = () => resolve(); }) : null;
      track.start();
      if (ended) await ended;
    };
    return destination;
  };
  const samples = window.__output = {};
  const layout = window.__layout = { minGap: null, seen: [] };
  const frame = () => {
    const call = document.querySelector(".cx-call");
    if (call) {
      if (layout.seen.at(-1) !== call.dataset.state) layout.seen.push(call.dataset.state);
      const ring = call.querySelector(".cx-call-ring")?.getBoundingClientRect();
      const text = call.querySelector(".cx-call-words")?.getBoundingClientRect();
      if (text && ring) {
        const region = call.querySelector(".cx-call-transcript").getBoundingClientRect();
        const gap = Math.round(Math.max(text.top, region.top) - ring.bottom);
        layout.minGap = layout.minGap === null ? gap : Math.min(layout.minGap, gap);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__phase = "greeting";
  const connect = AudioNode.prototype.connect;
  window.__paths = [];
  const taps = new WeakMap();
  const attached = new WeakMap();
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const tap = attached.get(this);
    if (tap && tap.at == null) tap.at = Math.round((args[0] ?? this.context.currentTime) * this.context.sampleRate);
    return start.call(this, ...args);
  };
  const tap = (node) => {
    const context = node.context;
    if (!taps.has(context)) taps.set(context, new Map());
    const lookup = taps.get(context);
    const name = window.__phase;
    if (!lookup.has(name)) {
      const processor = new AudioWorkletNode(context, "level-probe");
      const probe = { processor, at: null };
      processor.port.onmessage = ({ data: { frame, row } }) => {
        // Anchor to the first scheduled source frame. Leading silence in the MP3
        // belongs to the reference and must not be mistaken for scheduling delay.
        if (probe.at == null || frame + row.length <= probe.at) return;
        const entry = samples[name] ??= { rate: context.sampleRate, frames: [], size: 0 };
        const seconds = name === "example" ? 4 : 2;
        if (entry.size >= seconds * context.sampleRate) return;
        const part = row.subarray(Math.max(0, probe.at - frame));
        entry.frames.push(Array.from(part));
        entry.size += part.length;
      };
      connect.call(processor, context.destination);
      lookup.set(name, probe);
    }
    attached.set(node, lookup.get(name));
    connect.call(node, lookup.get(name).processor);
  };
  AudioNode.prototype.connect = function (dest, ...args) {
    if (this instanceof AudioBufferSourceNode && dest === this.context.destination) {
      if (this.buffer?.sampleRate === 16000 && window.__phase === "first") window.__phase = "second";
      window.__paths.push([window.__phase, "web", this.buffer?.sampleRate]);
      tap(this);
    }
    return connect.call(this, dest, ...args);
  };
  // Ignore the empty priming element. Spoken WAV must use the Web Audio path.
}

export function speakTurkish(page) {
  return page.evaluate((base64) => window.__playFixture(base64), wav.toString("base64"));
}

function levels(input, format, rate) {
  const report = ffmpeg(["-f", format, "-ar", String(rate), "-ac", "1", "-i", "pipe:0",
    // Compare the K-weighted signals at the same analysis rate, including the encoded WAV reference.
    "-af", "aresample=48000,astats=metadata=0:reset=0,ebur128=peak=true", "-f", "null", "-"], input).stderr.toString();
  const read = (regex) => {
    const value = Number(report.match(regex)?.[1]);
    assert.ok(Number.isFinite(value));
    return +value.toFixed(2);
  };
  return { rms: read(/RMS level dB: ([-.0-9]+)/), peak: read(/Peak level dB: ([-.0-9]+)/),
    lufs: read(/Integrated loudness:\s+I:\s+([-.0-9]+)/) };
}

export async function compareOutput(page) {
  const paths = await page.evaluate(() => window.__paths);
  console.log("playback", JSON.stringify(paths));
  assert.ok(paths.some(([name, path, rate]) => name === "second" && path === "web" && rate === 16000));
  const input = levels(pcm, "s16le", 24_000);
  const encoded = levels(wav.subarray(44), "s16le", 16_000);
  await page.waitForFunction(() => ["greeting", "first", "second"].every((label) => {
    const row = window.__output[label];
    return row && row.size >= 1.8 * row.rate;
  }));
  const rows = await page.evaluate(() => window.__output);
  const output = {};
  for (const label of ["greeting", "first", "second"]) {
    const { rate, frames } = rows[label] ?? {};
    assert.ok(frames?.length, label);
    // The same 1.8 second source window is used for the reference and the taps.
    const buffer = new Float32Array(frames.flat().slice(0, Math.round(1.8 * rate)));
    const seconds = buffer.length / rate;
    output[label] = { seconds: +seconds.toFixed(3), ...levels(Buffer.from(buffer.buffer), "f32le", rate) };
  }
  console.log("A/B output pre-device", JSON.stringify({ input, encoded, output }));
  for (const [label, row] of Object.entries(output)) {
    const reference = label === "second" ? encoded : input;
    assert.ok(row.seconds > 1.6 && row.seconds < 2.0);
    assert.ok(Math.abs(row.lufs - reference.lufs) < 1.0);
    assert.ok(row.peak < 0);
  }
  assert.ok(Math.abs(output.first.lufs - output.second.lufs) < 1.0);
  assert.ok(Math.abs(output.first.rms - output.second.rms) < 1.0);
}

// Only the scripted teacher sample, tapped at the output. No microphone or account data.
// Check the 10 ms RMS envelope so that a silent, cut, or replayed segment cannot pass
// on the strength of a correct transcript and seven scheduled blocks alone.
export async function verifyExample(page, width) {
  await page.waitForFunction(() => {
    const row = window.__output.example;
    return row && row.size >= row.rate * 3.85;
  });
  const { rate, base64 } = await page.evaluate(() => {
    const { rate, frames } = window.__output.example;
    const pcm = new Int16Array(frames.flat().slice(0, Math.round(rate * 3.85)).map((x) => Math.round(x * 32767)));
    const bytes = new Uint8Array(pcm.buffer);
    let data = "";
    for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { rate, base64: btoa(data) };
  });
  const heard = ffmpeg(["-f", "s16le", "-ar", String(rate), "-ac", "1", "-i", "pipe:0",
    "-ar", "24000", "-f", "s16le", "-"], Buffer.from(base64, "base64")).stdout;
  const envelope = (buffer) => {
    const frames = [];
    for (let i = 0; i < buffer.length - 479; i += 480) {
      let energy = 0;
      for (let j = i; j < i + 480; j += 2) energy += buffer.readInt16LE(j) ** 2;
      frames.push(Math.sqrt(energy / 240));
    }
    return frames;
  };
  const dot = (a, b) => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
  const actual = envelope(heard);
  const expected = envelope(examplePcm);
  const similarity = dot(actual, expected) / Math.sqrt(dot(actual, actual) * dot(expected, expected));
  console.log("Duru example RMS envelope", width, actual.length, similarity.toFixed(4));
  assert.ok(actual.length >= 384 && similarity > 0.95);
  if (width === 390) await writeFile("test-results/voice/cx-voice-duru-fixture.wav", wavFromPcm16(heard, 24_000));
}
