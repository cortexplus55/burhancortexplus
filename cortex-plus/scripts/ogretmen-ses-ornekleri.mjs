#!/usr/bin/env node
/*
  Öğretmen karakterlerinin ses örnekleri (10 Aralık 2026, PR-3). Yerel, tek seferlik betik; canlı harcama (Burhan'ın
  onayı: toplam en çok 5 $). Çalıştırma (cortex-plus klasöründe):

    npx tsx scripts/ogretmen-ses-ornekleri.mjs

  Ne yapar:
  1. Her karakter için 1-3 aday ses dener (seslendirme modeli OPENAI_TTS_MODEL, yoksa gpt-realtime-2.1-mini, Realtime ile;
     ses adları OpenAI belgesinden: alloy, ash, ballad, coral, echo, fable, nova, onyx, sage, shimmer, verse, marin,
     cedar). Bilge varsayılan karakterdir ve bugünkü sesi (`marin`) değişmez; yalnız onun örneği üretilir.
  2. Her adayı Türkçe yazıya döktürür (gpt-transcribe) ve örnek metinle kelime kelime karşılaştırır: tanıma hatası
     ne kadar azsa telaffuz o kadar anlaşılır sayılır (kulakla dinlemenin yerine geçmez; son söz Burhan'da).
  3. En az hatalı adayı seçer (eşitlikte listedeki sıra: OpenAI'nin kalite önerisi önce). Süre en çok 8 sn, boyut en
     çok 150 KB olmalı; aşan aday seçilmez.
  4. Seçilenleri public/ornek/ogretmen-<id>.wav'a, ölçüleri public/ornek/ogretmen-ornekleri.json'a, bütün adayları ve
     ölçümü docs/delivery/ses-adaylari/ klasörüne yazar.

  Anahtar .env.local'dan okunur; hiçbir yere yazılmaz.
*/
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { TEACHER_CHARACTERS } from "../src/lib/teacher/characters.ts";
import { REALTIME_SPEECH_MODEL, speakRealtime } from "./lib/realtime-tts.mjs";

const ROOT = process.cwd();
const CANDIDATES = { aras: ["cedar", "ash", "echo"], bilge: ["marin"], duru: ["coral", "shimmer", "sage"] };
const MAX_MS = 8000;
/** G6: çıktı WAV (24 kHz, saniyede 48 KB); 8 sn ~384 KB. */
const MAX_BYTES = 400 * 1024;
/** Yaklaşık fiyatlar (OpenAI fiyat sayfası; yalnız harcama tahmini için): seslendirme dakika ~0,015 $, yazıya döküm 0,006 $. */
const TTS_USD_PER_MIN = 0.015;
const STT_USD_PER_MIN = 0.006;

function env(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = readFileSync(path.join(ROOT, ".env.local"), "utf8")
      .split(/\r?\n/)
      .find((row) => row.startsWith(`${name}=`));
    return line ? line.slice(name.length + 1).trim().replace(/^"|"$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

const KEY = env("OPENAI_API_KEY");
if (!KEY) {
  console.error("OPENAI_API_KEY yok (.env.local).");
  process.exit(1);
}
const TTS_MODEL = env("OPENAI_TTS_MODEL") || REALTIME_SPEECH_MODEL;
const STT_MODEL = "gpt-transcribe";
if (/^(gpt-4o|tts-1)/i.test(TTS_MODEL)) {
  console.error(`OPENAI_TTS_MODEL=${TTS_MODEL} emekli; model-retirement.ts'deki karşılığını yazın.`);
  process.exit(1);
}

const words = (text) =>
  text
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Kelime hata oranı (düzenleme uzaklığı / kelime sayısı). */
function wordErrorRate(expected, heard) {
  const a = words(expected);
  const b = words(heard);
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return a.length ? row[b.length] / a.length : 0;
}

async function transcribe(audio) {
  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/wav" }), "ornek.wav");
  form.append("model", STT_MODEL);
  form.append("language", "tr");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}` },
    body: form,
  });
  if (!response.ok) throw new Error(`yazıya döküm: ${response.status} ${await response.text()}`);
  const body = await response.json();
  return String(body.text ?? "").trim();
}

const outDir = path.join(ROOT, "docs/delivery/ses-adaylari");
mkdirSync(outDir, { recursive: true });
let seconds = 0;
const measurements = [];
const chosen = [];

for (const character of TEACHER_CHARACTERS) {
  const rows = [];
  for (const voice of CANDIDATES[character.id]) {
    const spoken = await speakRealtime({ apiKey: KEY, model: TTS_MODEL, voice, text: character.sample, style: character.speechInstructions });
    const audio = spoken.wav;
    const durationMs = spoken.durationMs;
    seconds += durationMs / 1000;
    const heard = await transcribe(audio);
    const wer = wordErrorRate(character.sample, heard);
    const file = `ogretmen-${character.id}-${voice}.wav`;
    writeFileSync(path.join(outDir, file), audio);
    const row = { character: character.id, voice, file, durationMs, bytes: audio.length, heard, wer: Number(wer.toFixed(3)) };
    rows.push(row);
    measurements.push(row);
    console.log(`${character.name.padEnd(6)} ${voice.padEnd(8)} ${(durationMs / 1000).toFixed(2)} sn  ${(audio.length / 1024).toFixed(0)} KB  hata %${(wer * 100).toFixed(0)}  «${heard}»`);
  }
  const fit = rows.filter((row) => row.durationMs > 0 && row.durationMs <= MAX_MS && row.bytes <= MAX_BYTES);
  const best = [...fit].sort((x, y) => x.wer - y.wer)[0];
  if (!best) {
    console.error(`${character.name}: sınırlara (8 sn, 150 KB) uyan aday yok; örnek metni kısaltın.`);
    process.exit(1);
  }
  const audio = readFileSync(path.join(outDir, best.file));
  // G6: yeni çıktı WAV; characters.ts'deki sampleAudio .wav'a çevrilmeden ekrandaki örnek değişmez.
  const target = character.sampleAudio.replace(/\.mp3$/, ".wav");
  writeFileSync(path.join(ROOT, `public${target}`), audio);
  if (target !== character.sampleAudio) console.log(`  ${character.id}: public${target} yazıldı; characters.ts sampleAudio'yu bu dosyaya çevirin.`);
  chosen.push({ id: character.id, voice: best.voice, text: character.sample, durationMs: best.durationMs, bytes: best.bytes });
}

writeFileSync(path.join(ROOT, "public/ornek/ogretmen-ornekleri.json"), `${JSON.stringify(chosen, null, 2)}\n`);
const usd = (seconds / 60) * (TTS_USD_PER_MIN + STT_USD_PER_MIN);
writeFileSync(
  path.join(outDir, "olcum.json"),
  `${JSON.stringify({ model: TTS_MODEL, transcribeModel: STT_MODEL, estimatedUsd: Number(usd.toFixed(4)), measurements, chosen }, null, 2)}\n`,
);
console.log("\nSeçilen:", chosen.map((row) => `${row.id}=${row.voice}`).join(", "));
console.log(`Toplam ses ${seconds.toFixed(1)} sn, tahmini harcama ~${usd.toFixed(3)} $`);
