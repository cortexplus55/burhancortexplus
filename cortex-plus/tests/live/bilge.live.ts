/**
 * Node 22+, cortex-plus dizini, izole işin OPENAI_API_KEY sırrı ile:
 * RUN_BILGE_LIVE=1 npm exec --offline -- vitest run --config tests/live/bilge.config.ts
 * SAVE_BILGE_WAV=1 yalnız doğrulanan öğretmen sesini test-results/ altına yazar.
 * POST /api/tutor/realtime-session/turn içindeki ders akışını sınar. Yerel oturum
 * ve taşıma kullanılır. Üretim hesabı, mikrofon, kredi ve oturum açma test edilmez.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { it } from "vitest";
import { runBilgeTurn } from "./bilge-harness";

it("Bilge | gerçek OpenAI ile Türkçe soru, ders yanıtı ve sesin yeniden dökümü", async () => {
  if (process.env.RUN_BILGE_LIVE !== "1" || !process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("RUN_BILGE_LIVE=1 ve izole işte OPENAI_API_KEY gerekli.");
  }
  const { id, wav, summary } = await runBilgeTurn();
  console.info("bilge_live", summary);
  if (process.env.SAVE_BILGE_WAV === "1") {
    await mkdir("test-results", { recursive: true, mode: 0o700 });
    await writeFile(`test-results/bilge-${id}.wav`, wav, { flag: "wx", mode: 0o600 });
  }
});
