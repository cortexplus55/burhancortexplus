// Run with Playwright (testDir tests/local, NODE_OPTIONS=--conditions=react-server)
// against a loopback-only Next fixture. Nothing from the user or a cloud account.
// Uses actual Turkish recordings, PCM/Opus delivery, browser decoder and speaker
// mix. The voice service and mic hardware are fixtures. No typed input.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { require as ts } from "tsx/cjs/api";
import { meterModule, monitorOutput } from "./voice-levels.mjs";

const { voiceDelivery } = ts("../../src/lib/tutor/realtime/voice-delivery.ts", import.meta.url);
const { parseVoiceTurnForm } = ts("../../src/lib/tutor/realtime/voice-turn-request.ts", import.meta.url);
const { wavFromPcm16 } = ts("../../src/lib/ai/realtime-speech.ts", import.meta.url);
// Chromium can request a worklet outside page.route. Use the same isolated
// Next fixture path as student-route.mjs and leave existing files untouched.
const probe = ".next/static/chunks/local-output-meter.js";
let installed = false;
test.beforeAll(() => {
  writeFileSync(probe, meterModule, { flag: "wx" });
  installed = true;
});
test.afterAll(() => { if (installed) unlinkSync(probe); });
const roster = JSON.parse(readFileSync("public/ornek/ogretmen-ornekleri.json", "utf8"));
const bilge = roster.find(item => item.id === "bilge");
const heard = roster.find(item => item.id === "duru").text.split("! ")[0] + "!";
const [answer, greeting] = bilge.text.split(/(?<=\.) /);
const hz = 24_000;
const ffmpeg = (args, input) => execFileSync("ffmpeg", ["-loglevel", "error", "-nostdin", ...args,
  "-ac", "1", "-ar", String(hz), "-f", "s16le", "-"], { input });
const clip = (id, start, time) => ffmpeg(["-i", "public/ornek/ogretmen-" + id + ".mp3", "-ss", String(start), "-t", String(time)]);
const microphone = wavFromPcm16(clip("duru", 0, 3.85), hz).toString("base64");
const opening = clip("bilge", 3.85, 2.30);
const reply = clip("bilge", 0, 3.75);

function recordedTurn(speech, opus) {
  const events = [];
  const result = voiceDelivery(opus, e => events.push(e));
  const text = speech ? answer : greeting;
  const data = speech ? reply : opening;
  try {
    if (speech) result.send({ t: "stt", text: heard, uncertain: [], model: "fixture", fallback: false });
    result.send({ t: "sentence", index: 0, text });
    for (let at = 0; at < data.length; at += 9600) {
      result.send({ t: "audio_chunk", index: 0, pcm: data.subarray(at, at + 9600).toString("base64") });
    }
    result.send({ t: "audio", index: 0, streamed: true, mime: "audio/wav" });
    result.send({ t: "done", text });
  } finally { result.close(); }
  expect(events.some(e => e.t === (opus ? "opus" : "audio_chunk"))).toBe(true);
  return events.map(e => JSON.stringify(e)).join("\n") + "\n";
}

function energy(data) {
  let sum = 0;
  for (let i = 0; i < data.length; i += 2) sum += data.readInt16LE(i) ** 2;
  return Math.sqrt(sum * 2 / data.length) / 32768;
}
const db = pcm => 20 * Math.log10(energy(pcm));
const envelope = data => Array.from({ length: Math.floor(data.length / 480) },
  (_, i) => energy(data.subarray(480 * i, 480 * (i + 1))));
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * (b[i] ?? 0), 0);

for (const [width, opus] of [[360, true], [390, false]]) {
  test("Bilge konuşma çıkışı " + width + " px " + (opus ? "Opus" : "PCM"), async ({ page, baseURL }, info) => {
    expect(new URL(baseURL).hostname).toBe("127.0.0.1");
    await page.setViewportSize({ width, height: width === 360 ? 800 : 844 });
    const turns = [];
    const activity = [];
    let since = null, activeMs = 0;
    await page.addInitScript(monitorOutput);
    await page.addInitScript((useOpus) => {
      if (!useOpus) Object.defineProperty(window, "AudioDecoder", { value: undefined });
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
        async getUserMedia() {
          const context = new AudioContext();
          await context.resume();
          return context.createMediaStreamDestination().stream;
        },
      } });
    }, opus);
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== new URL(baseURL).origin) return route.abort();
      const path = url.pathname;
      if (path.endsWith("/local-output-meter.js")) return route.fulfill({ contentType: "text/javascript", body: meterModule });
      if (!path.startsWith("/api/")) return route.continue();
      if (!path.startsWith("/api/e2e/realtime-session/")) return route.abort();
      if (path.endsWith("/end")) return route.fulfill({ json: { ok: true, seconds: 14, saved: true, conversationId: null } });
      if (path.endsWith("/connected")) return route.fulfill({ json: { ok: true, minute: 0, paidSeconds: 0, balance: 100, nextAffordable: true } });
      if (path.endsWith("/activity")) {
        const { active, sequence } = req.postDataJSON();
        activity.push(active);
        if (since !== null) activeMs += Date.now() - since;
        since = active ? Date.now() : null;
        return route.fulfill({ json: { ok: true, activeBilling: true, active, sequence, activeMs,
          minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true } });
      }
      if (path.endsWith("/turn")) {
        const form = await new Response(req.postDataBuffer(), { headers: { "Content-Type": req.headers()["content-type"] } }).formData();
        const parsed = parseVoiceTurnForm(form);
        expect(parsed.ok).toBe(true);
        const { kind, audioParts, priorText, opus: compressed } = parsed.value;
        expect(priorText).toEqual([]);
        expect(Boolean(compressed)).toBe(opus);
        turns.push(kind);
        if (kind === "speech") {
          expect(audioParts).toHaveLength(1);
          const wav = Buffer.from(await audioParts[0].arrayBuffer());
          expect(db(wav.subarray(44))).toBeGreaterThan(-42);
        }
        await page.evaluate(() => Promise.all(window.__pending));
        return route.fulfill({ contentType: "application/x-ndjson", body: recordedTurn(kind === "speech", opus) });
      }
      return route.fulfill({ json: { ok: true, sessionId: "00000000-0000-4000-8000-0000000000aa",
        voice: "marin", activeBilling: true, access: "paid", minuteSeconds: 60, minuteCredits: 15, warnSeconds: 15,
        maxSeconds: 1800, tickLeadSeconds: 0, boardCardMax: 6 } });
    });
    await page.goto("/e2e/sesli-gorusme?baslat=0");
    await page.getByRole("button", { name: "Konuşmaya başla" }).click();
    const ready = page.locator('.cx-call[data-state="listening"]');
    await expect(ready).toBeVisible({ timeout: 15000 });
    // Varsayılan Bas Konuş. Kayıt tek başına tur açmamalı.
    const mic = page.getByRole("button", { name: "Basılı tut ve konuş" });
    await expect(mic).toBeVisible();
    await expect(ready.locator("[data-call-clock]")).toContainText("Kredi durdu");
    expect(activity).toEqual([]);
    const box = await mic.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(mic).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(async data => {
      window.__phase = "example";
      await window.__playFixture(data, true);
    }, microphone);
    await page.mouse.up();
    await page.waitForFunction(() => {
      const output = window.__output.example;
      return output && output.size >= 3.85 * output.rate;
    }, undefined, { timeout: 25000 });
    await expect(ready).toBeVisible();
    expect(turns).toEqual(["greeting", "speech"]);
    await expect.poll(() => activity.at(-1)).toBe(false);
    expect(activity).toContain(true);
    const recorded = await page.evaluate(() => {
      const { rate, frames } = window.__output.example;
      const pcm = new Int16Array(frames.flat().slice(0, Math.round(rate * 3.85))
        .map(x => Math.min(32767, Math.max(-32768, Math.round(x * 32768)))));
      const raw = new Uint8Array(pcm.buffer);
      let binary = "";
      for (let i = 0; i < raw.length; i += 8192) binary += String.fromCharCode(...raw.subarray(i, i + 8192));
      return { rate, bytes: btoa(binary), rates: [...new Set(window.__paths.filter(r => r[0] === "example").map(r => r[2]))] };
    });
    expect(recorded.rates).toEqual([opus ? 48000 : hz]);
    const played = ffmpeg(["-f", "s16le", "-ar", String(recorded.rate), "-ac", "1", "-i", "pipe:0"], Buffer.from(recorded.bytes, "base64"));
    writeFileSync(info.outputPath("bilge-" + width + ".wav"), wavFromPcm16(played, hz));
    const expected = envelope(reply);
    const actual = envelope(played);
    // The codec introduces a few ms of lookahead. Bound the lag at 40 ms.
    const score = Math.max(...[0, 1, 2, 3, 4].map(shift => dot(expected, actual.slice(shift)) /
      Math.sqrt(dot(expected, expected) * dot(actual, actual))));
    console.log({ width, opus, seconds: played.length / (hz * 2), dbfs: db(played), reference: db(reply), score, turns });
    expect(Math.abs(db(played) - db(reply))).toBeLessThan(2);
    expect(score).toBeGreaterThan(0.90);
    await page.getByRole("button", { name: "Görüşmeyi bitir", exact: true }).click();
  });
}
