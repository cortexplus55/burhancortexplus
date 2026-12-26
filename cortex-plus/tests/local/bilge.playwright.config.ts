import { defineConfig } from "@playwright/test";

// Çalıştırma (ffmpeg ve Chromium gerekir), cortex-plus klasöründen
// NODE_OPTIONS=--conditions=react-server npx playwright test -c tests/local/bilge.playwright.config.ts
// Model çağrılmaz. Sunucu bir test hesabı veya üretim anahtarı kullanmaz.
const baseURL = "http://127.0.0.1:3689";
export default defineConfig({
  testDir: ".",
  testMatch: "bilge-web-audio.spec.mjs",
  timeout: 120_000,
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    browserName: "chromium",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH },
    navigationTimeout: 90_000,
  },
  webServer: {
    cwd: process.cwd(),
    command: "node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3689",
    url: baseURL + "/e2e/sesli-gorusme?baslat=0",
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NODE_OPTIONS: "",
      NEXT_TELEMETRY_DISABLED: "1",
      E2E_FIXTURE: "1",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb-e2e-local-only",
    },
  },
});
