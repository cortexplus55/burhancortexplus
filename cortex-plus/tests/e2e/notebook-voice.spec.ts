import { expect, test, type Page } from "@playwright/test";

type Utterance = {
  text: string;
  rate: number;
  voice: SpeechSynthesisVoice;
  onstart(): void;
  onboundary(event: { name: string; charIndex: number }): void;
  onend(): void;
};

declare global {
  interface Window {
    notebookSpeech: { text: string; rate: number; word: (index: number) => void; end: () => void }[];
  }
}

// Gerçek cihaz sesi gerekmez. İptal edilen isteğin olaylarını da sonradan gönderebiliriz.
function installSpeech() {
  localStorage.setItem("cp:ders:gorunum", "defter");
  window.notebookSpeech = [];
  const voice = { name: "Tolga", lang: "tr-TR", localService: true, default: true, voiceURI: "tr-test" };
  let active: Utterance | null = null;
  const synth = Object.assign(new EventTarget(), {
    pending: false, paused: false,
    getVoices: () => [voice],
    cancel() { active = null; },
    speak(item: Utterance) {
      if (item.voice !== voice || active) throw new Error("Ses seçimi veya sıra hatalı");
      active = item;
      const { text, rate, onboundary, onend } = item;
      window.notebookSpeech.push({
        text, rate,
        word: (index) => onboundary({ name: "word", charIndex: index }),
        end: () => {
          if (active === item) active = null;
          onend();
        },
      });
      item.onstart();
    },
  });
  Object.defineProperty(synth, "speaking", { get: () => active !== null });
  Object.defineProperties(window, {
    speechSynthesis: { configurable: true, value: synth },
    SpeechSynthesisUtterance: { configurable: true, value: class {
      text: string;
      constructor(text: string) { this.text = text; }
    } },
  });
}

async function openLesson(page: Page) {
  await page.clock.install();
  await page.addInitScript(installSpeech);
  await page.goto("/e2e/canli-defter?mobil=1&gecis=1");
  await page.getByRole("button", { name: "Derse başla" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Kök dışına çıkarma", level: 1 })).toBeVisible();
  await page.locator(".als-top .lw-voice-start").click();
  await expect(page.locator(".als-body .lw-phrase").first()).toBeVisible();
  await expect(page.locator(".lw-pen.is-on, .lw-spoken")).toHaveCount(0);
}

async function fits(page: Page) {
  const overflow = await page.evaluate(() => [document.documentElement, document.querySelector(".als-top")!]
    .map((el) => el.scrollWidth - el.clientWidth));
  expect(Math.max(...overflow)).toBeLessThanOrEqual(1);
}

for (const width of [360, 390, 430]) {
  test(`Defter ${width} px · kalem yalnız sesin bildirdiği kelimeyi izler @public`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openLesson(page);
    await fits(page);
    const word = page.locator(".als-body .lw.lw-spoken");
    const pen = page.locator(".lw-pen.is-on");
    const pause = page.locator(".lw-voice-pause");
    expect(await page.evaluate(() => window.notebookSpeech[0].text)).toMatch(/^Kökün içindeki sayıyı/);
    await page.clock.runFor(1_200);
    await expect(page.locator(".als-body .lw-phrase").first()).toHaveText("Kökün");
    await expect(page.locator(".lw-spoken, .lw-pen.is-on")).toHaveCount(0);
    await page.evaluate(() => window.notebookSpeech[0].word(0));
    await expect(word).toHaveText("Kökün");
    await expect(pen).toBeInViewport();
    await page.evaluate(() => window.notebookSpeech[0].word("Kökün ".length));
    await page.clock.runFor(1_200);
    await expect(word).toHaveText("içindeki");
    await expect(page.locator(".als-heading .lw-phrase, .als-check .lw-phrase, .als-top .lw-phrase")).toHaveCount(0);

    await pause.click();
    expect(await page.evaluate(() => speechSynthesis.speaking)).toBe(false);
    await pause.click();
    expect(await page.evaluate(() => window.notebookSpeech[1].text)).toMatch(/^içindeki sayıyı/);
    await page.evaluate(() => {
      const [old, resumed] = window.notebookSpeech;
      resumed.word(0);
      old.word("Kökün içindeki ".length);
      old.end();
    });
    await expect(word).toHaveText("içindeki");
    await page.locator(".lw-voice-rate").click();
    expect(await page.evaluate(() => window.notebookSpeech.length)).toBe(2);
    await page.evaluate(() => window.notebookSpeech[1].end());
    expect(await page.evaluate(() => window.notebookSpeech[2].rate)).not.toBe(1);
    await expect(page.locator(".als-body .lw-phrase").first()).toBeVisible();
    await expect(page.locator(".lw-spoken, .lw-pen.is-on")).toHaveCount(0);
    await fits(page);

    await page.locator(".lw-voice-stop").click();
    await page.evaluate(() => { window.notebookSpeech[2].word(0); window.notebookSpeech[2].end(); });
    await expect(page.locator(".lw-phrase, .lw-spoken, .lw-pen.is-on")).toHaveCount(0);
    expect(await page.evaluate(() => [speechSynthesis.speaking, window.notebookSpeech.length])).toEqual([false, 3]);
  });
}

test("Defter · azaltılmış harekette vurgu sürer, sayfa geçişi sesi keser @public", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 800 });
  await openLesson(page);
  await page.evaluate(() => window.notebookSpeech[0].word(0));
  await expect(page.locator(".als-body .lw-spoken")).toHaveText("Kökün");
  await expect(page.locator(".lw-pen.is-on")).toHaveCount(0);
  await page.getByRole("button", { name: /Devam et/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Toplam köke dağılmaz" })).toBeVisible();
  expect(await page.evaluate(() => speechSynthesis.speaking)).toBe(false);
  await page.evaluate(() => { window.notebookSpeech[0].word(6); window.notebookSpeech[0].end(); });
  await expect(page.locator(".lw-phrase, .lw-spoken, .lw-pen.is-on")).toHaveCount(0);
  expect(await page.evaluate(() => window.notebookSpeech.length)).toBe(1);
  await fits(page);
});

test("Defter · konuşma sırasına göre tarih ve açıklama birlikte izlenir @public", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openLesson(page);
  const dates = await page.evaluate(() => {
    const seen: string[] = [];
    for (let i = 0; i < 80 && i < window.notebookSpeech.length; i++) {
      const line = window.notebookSpeech[i];
      line.word(0);
      const active = document.querySelector(".als-timeline .lw-spoken");
      if (active) seen.push(active.textContent ?? "");
      if (line.text === "9 Temmuz 2018") break;
      line.end();
    }
    return seen;
  });
  expect(dates).toEqual([
    "16 Nisan 2017", expect.stringContaining("6771 Sayılı"), "24 Haziran 2018",
    expect.stringContaining("İlk TBMM"), "9 Temmuz 2018",
  ]);
  await expect(page.locator(".als-timeline .lw-spoken")).toBeInViewport();
  await fits(page);
  await testInfo.attach("defter-zaman-360", { body: await page.screenshot(), contentType: "image/png" });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await page.evaluate(() => speechSynthesis.speaking)).toBe(false);
  await expect(page.locator(".lw-phrase, .lw-spoken, .lw-pen.is-on")).toHaveCount(0);
});
