import { createRequire } from "node:module";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const { checkCover } = createRequire(import.meta.url)("../../scripts/mobile/check-cover.cjs") as {
  checkCover: (image: Buffer) => Promise<{ ok: boolean; studio: boolean; accent: number }>;
};

// Ekran görüntüsüne veya cihaz çözünürlüğüne bağımlı olmayan renk ve konum örnekleri.
type Missing = "note" | "formula" | "headline" | "wave" | "action" | "label";
function sample(missing?: Missing, legacy = false) {
  const pixels = Buffer.alloc(120 * 240 * 3, 245);
  function paint(x: number, y: number, width: number, height: number, rgb: number[]) {
    for (let row = y; row < y + height; row++) {
      for (let col = x; col < x + width; col++) pixels.set(rgb, (row * 120 + col) * 3);
    }
  }
  if (missing !== "note") paint(8, 42, 104, 34, [252, 245, 231]);
  if (missing !== "formula") paint(16, 57, 23, 2, [71, 67, 191]);
  if (missing !== "headline") paint(7, 92, 75, 5, [32, 29, 57]);
  if (missing !== "wave") {
    for (let x = 12; x < 108; x += 3) paint(x, 150, 2, 7, [89, 64, 186]);
  }
  if (missing !== "action") paint(7, 196, 106, 17, legacy ? [175, 40, 204] : [36, 30, 63]);
  if (missing !== "label") {
    for (let x = 21; x < 99; x += 4) paint(x, 203, 2, 3, [255, 255, 255]);
  }
  return sharp(pixels, { raw: { width: 120, height: 240, channels: 3 } }).png().toBuffer();
}

describe("temiz mobil açılışın görsel denetimi", () => {
  it("98 C ekranını pembe piksel olmadan yalnız bütün öğeler görünürse kabul eder", async () => {
    expect(await checkCover(await sample())).toMatchObject({ ok: true, studio: true, accent: 0 });
  });

  it.each(["note", "formula", "headline", "wave", "action", "label"] as const)(
    "eksik öğeyi reddeder (%s)", async (missing) => {
      expect((await checkCover(await sample(missing))).ok).toBe(false);
    },
  );

  it("eski parlak düğme için önceki kabul koşullarını korur", async () => {
    expect(await checkCover(await sample(undefined, true))).toMatchObject({ ok: true, studio: false });
  });

  it.each(["#000", "#fff", "#241e3f"])("boş ekranı reddeder (%s)", async (background) => {
    const image = await sharp({ create: { width: 120, height: 240, channels: 3, background } }).png().toBuffer();
    expect((await checkCover(image)).ok).toBe(false);
  });
});
