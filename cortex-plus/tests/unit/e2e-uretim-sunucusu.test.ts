import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 20 Kasım 2026: #714'ten sonra CI'daki e2e işi üç koşu üst üste "The hosted runner lost communication with the
 * server" ile düştü. Sebep test değil makineydi: 12 GB belleğe izin verilen geliştirme sunucusu iki Chromium
 * işçisiyle 16 GB'lık makineyi boğuyordu. CI'da e2e artık üretim derlemesine karşı koşar.
 */
// Ortamı test seçer. Gerçek .env dosyası ve test hesabı okunmamalı.
vi.mock("@next/env", () => ({ loadEnvConfig: () => undefined }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("e2e sunucusu", () => {
  const config = readFileSync("playwright.config.ts", "utf8");

  const build = "npx next build && npx next start -p 3005";
  const dev = "npx next dev -p 3005";
  it.each([
    ["true", "", "", build],
    ["true", "1", "", build],
    ["true", "", "/e2e/fotosentez", build],
    ["true", "1", "/e2e/ana-ekran", build],
    ["true", "1", "/e2e/fotosentez", dev],
    ["", "", "", dev],
  ])("sunucu seçimi · CI=%s galeri=%s ekran=%s", async (ci, gallery, route, command) => {
    vi.stubEnv("CI", ci);
    vi.stubEnv("GALERI_YAKALAMA", gallery);
    vi.stubEnv("GALERI_EKRAN", route);
    vi.stubEnv("E2E_BASE_URL", "");
    const { default: options } = await import("../../playwright.config");
    expect(options.webServer).toMatchObject({ command, reuseExistingServer: !ci });
  });

  it("derlemeye yeter süre ve bellek; geliştirme sunucusunun 12 GB sınırı yok", () => {
    expect(config).toContain("timeout: process.env.CI ? 900000 : 120000,");
    expect(config).toContain('NODE_OPTIONS: "--max-old-space-size=6144"');
    expect(config).not.toContain("--max-old-space-size=12288");
  });

  it("fikstür sayfaları derlemede de açık (E2E_FIXTURE webServer ortamında)", () => {
    expect(config).toMatch(/env:\s*\{[\s\S]*E2E_FIXTURE: "1"/);
  });
});
