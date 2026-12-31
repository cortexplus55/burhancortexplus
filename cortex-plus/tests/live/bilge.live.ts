/**
 * Node 22+, ayrıca izole işin ayrı onaylı tek kullanımlık BILGE_RUN_GRANT dosyası gerekir.
 * RUN_BILGE_LIVE=1 npm exec --offline -- vitest run --config tests/live/bilge.config.ts
 * SAVE_BILGE_WAV=1 yalnız doğrulanan öğretmen sesini test-results/ altına yazar.
 * POST /api/tutor/realtime-session/turn içindeki ders akışını sınar. Yerel oturum
 * ve taşıma kullanılır. Üretim hesabı, mikrofon, kredi ve oturum açma test edilmez.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { afterAll, beforeAll, it } from "vitest";
import { claimGrant, type BilgeBudget } from "./bilge-budget";
import { runBilgeTurn } from "./bilge-harness";

let budget: BilgeBudget;
beforeAll(() => {
  if (process.env.RUN_BILGE_LIVE !== "1" || !process.env.OPENAI_API_KEY?.trim()) throw new Error("bilge_live_disabled");
  budget = claimGrant(process.env.BILGE_RUN_GRANT, process.env.RUN_BILGE_PEDAGOGY === "1" ? 6 : 1);
});

afterAll(async () => {
  if (!budget) return;
  await mkdir("test-results", { recursive: true, mode: 0o700 });
  await writeFile("test-results/bilge-usage-" + Date.now() + ".json",
    JSON.stringify({ plan: budget.plan, state: budget.state, calls: budget.usage }, null, 2), { flag: "wx", mode: 0o600 });
});

it("Bilge | gerçek OpenAI ile Türkçe soru, ders yanıtı ve sesin yeniden dökümü", async () => {
  if (process.env.RUN_BILGE_LIVE !== "1" || !process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("RUN_BILGE_LIVE=1 ve izole işte OPENAI_API_KEY gerekli.");
  }
  const { id, wav, summary } = await budget.turn(0, () => runBilgeTurn());
  console.info("bilge_live", summary);
  if (process.env.SAVE_BILGE_WAV === "1") {
    await mkdir("test-results", { recursive: true, mode: 0o700 });
    await writeFile(`test-results/bilge-${id}.wav`, wav, { flag: "wx", mode: 0o600 });
  }
});

// Additional paid test. Requires both flags, at most five model turns, no
// parallelism and no retry. This measures stream events, not device playback.
it.skipIf(process.env.RUN_BILGE_PEDAGOGY !== "1")("Bilge | 10.3 · üç anlatım, bağımsız örnek ve gerekçeli yanıt", async () => {
  if (process.env.RUN_BILGE_LIVE !== "1" || !process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("RUN_BILGE_LIVE=1 ve izole işte OPENAI_API_KEY gerekli.");
  }
  const { runPedagogy } = await import("./bilge-pedagogy");
  const report = await runPedagogy(trial => budget.turn(1 + trial!.history.length / 2, () => runBilgeTurn(trial)));
  await mkdir("test-results", { recursive: true, mode: 0o700 });
  await writeFile("test-results/bilge-pedagogy-" + Date.now() + ".json", JSON.stringify(report, null, 2), { flag:"wx", mode:0o600 });
  if (!report.passed) throw new Error("bilge_pedagogy_failed");
}, 480_000);
