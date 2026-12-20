import { defineConfig } from "vitest/config";
import { LIVE_MODELS } from "../../src/lib/ai/model-retirement";
import app from "../../vitest.config";

// Yalnız ayrı komutla çalışır. .env.local ve normal testlerin hazırlığı yüklenmez.
export default defineConfig({
  resolve: app.resolve,
  envDir: false,
  test: {
    include: ["tests/live/bilge.live.ts"],
    environment: "node",
    retry: 0,
    testTimeout: 105_000,
    env: {
      OPENAI_LOG: "off",
      // Yedek modelle alınan cevap, asıl modelin çalıştığına kanıt sayılmasın.
      OPENAI_FAILOVER: "off",
      OPENAI_TTS_FALLBACK_MODEL: process.env.OPENAI_TTS_MODEL?.trim() || LIVE_MODELS.speech,
    },
  },
});
