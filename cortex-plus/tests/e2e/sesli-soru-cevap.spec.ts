import { expect, test } from "@playwright/test";

const question = "Yerli para değer kaybettiğinde, yabancı alıcılar için yerli ürünlerin fiyatı nasıl değişir?";
const source = "[[kaynak:Makroekonomi PDF Notu (Bölüm 1–6).txt|1|sayfa|/dokumanlar/ornek?page=1#belge-onizleme]]";

test.describe("Sesli soru-cevap", { tag: ["@public"] }, () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [411, 803], [430, 932]]) {
    test(`soru, komut ve puansız bitiş · ${width}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        // Bilinen süreli sessiz seslendirme. Gerçek cihaz, mikrofon veya harici ses kullanmaz.
        Object.defineProperty(window, "speechSynthesis", {
          value: {
            cancel() {},
            getVoices: () => [{ lang: "tr-TR", name: "Test", localService: true, voiceURI: "test" }],
            speak: (utterance: { onend: () => void }) => setTimeout(() => utterance.onend(), 50),
          },
        });
        Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
      });
      let turns = 0;
      await page.route("**/api/learning/speech", route => route.fulfill({ status: 403, json: {} }));
      await page.route("**/api/learning/exam-prep/voice", route => {
        const body = route.request().postDataJSON();
        expect(body.kind).toBe("qa");
        turns += 1;
        const last = body.messages.at(-1)?.content;
        return route.fulfill({ json: last === "Tamam, devam et."
          ? { reply: question, repeated: true }
          : { reply: last ? "Fiyat düşer. **Net ihracat** bundan nasıl etkilenir?" : question, source },
        });
      });
      await page.goto("/e2e/egitmene-sor?tur=sesli");
      const log = page.getByRole("log", { name: "Konuşma geçmişi" });
      const input = page.getByLabel("Cevabını yaz");
      const finish = page.getByRole("button", { name: "Bitir", exact: true });
      await expect(log).toContainText(question);
      await expect(page.getByRole("button", { name: "Konuş", exact: true })).toBeVisible();
      await expect(input).toBeInViewport({ ratio: .98 });
      await expect(finish).toBeInViewport({ ratio: .98 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: testInfo.outputPath("soru-" + width + ".png") });
      expect(turns).toBe(1);
      for (const text of ["Tamam, devam et.", "Yabancılar için ucuzlar."]) {
        await input.fill(text);
        await page.getByRole("button", { name: "Gönder", exact: true }).click();
        await expect(page.getByRole("button", { name: "Konuş", exact: true })).toBeVisible();
        await expect(log).toContainText(text);
        if (turns === 2) {
          await expect(page.getByText("Aynı sorudayız. Henüz yanıt vermedin.")).toBeVisible();
          await expect(log).not.toContainText(/doğru/i);
        }
      }
      expect(turns).toBe(3);
      await expect(log).toContainText("Net ihracat bundan nasıl etkilenir?");
      await expect(log).not.toContainText("**");
      const fit = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth,
        y: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(fit.x).toBeLessThanOrEqual(1);
      expect(fit.y).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath("yanit-" + width + ".png") });
      await finish.click();
      await expect(page.getByText("Sesli alıştırma doğruluk puanını değiştirmez.")).toBeVisible();
      await expect(page.getByText("%100")).toHaveCount(0);
    });
  }
});
