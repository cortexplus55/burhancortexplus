import assert from "node:assert/strict";
import { example, verifyExample, fixtureTurn, monitorOutput, compareOutput, speakTurkish } from "./voice-levels.mjs";
import { fakeMicInit, parseTurn, ndjson } from "../e2e/voice-fake.ts";

// The real /ogretmen page, React hook, VAD, playback queue and transcript UI.
// Session, authorization backend and audio/turn responses are synthetic.
export async function voiceEntry(context, page, denied) {
  let opens = 0;
  let connections = 0;
  const ends = [];
  const turns = [];
  const answer = "Mitoz sonucunda iki hücre oluşur.";
  const width = page.viewportSize().width;
  const shot = (part) => page.screenshot({ path: "test-results/voice/cx-voice-" + part + "-" + width + ".png" });
  const button = (name) => page.locator(".cx-call").getByRole("button", { name, exact: typeof name === "string" });
  const micRequests = () => page.evaluate(() => window.__voiceMic.requests);
  const controls = async () => {
    const small = await page.locator(".cx-call button:visible").evaluateAll((nodes) =>
      nodes.filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width < 44 || rect.height < 44 || rect.bottom > innerHeight + 1;
      }).map((node) => node.textContent));
    assert.deepEqual(small, []);
  };
  if (denied) {
    await page.addInitScript(() => {
      window.__voiceMic = { requests: 0 };
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true, value: { getUserMedia: async () => {
          window.__voiceMic.requests++;
          throw new DOMException("denied", "NotAllowedError");
        } },
      });
    });
  } else {
    await page.addInitScript(fakeMicInit);
    await page.addInitScript(monitorOutput);
  }
  await context.route("http://127.0.0.1:3178/api/tutor/realtime-session**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/end")) {
      ends.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true, seconds: 8, chargedMinutes: 1, saved: true, conversationId: null } });
    }
    if (path.endsWith("/connected")) {
      connections++;
      return route.fulfill({ json: { ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true } });
    }
    if (path.endsWith("/turn")) {
      const turn = parseTurn(route);
      turns.push(turn);
      await page.evaluate(() => Promise.all(window.__pending));
      return route.fulfill(ndjson(await fixtureTurn(route.request(), answer)));
    }
    if (!path.endsWith("/realtime-session")) return route.abort();
    assert.equal(route.request().postDataJSON().voice, "coral");
    opens++;
    return route.fulfill({ json: { ok: true, sessionId: "00000000-0000-4000-8000-0000000000aa",
      voice: "coral", access: "paid", minuteSeconds: 60, minuteCredits: 15, warnSeconds: 15,
      maxSeconds: 1800, tickLeadSeconds: 0, boardCardMax: 6 } });
  });
  return async () => {
    await page.getByRole("button", { name: "Reddet", exact: true }).first().click();
    await page.getByRole("button", { name: "Konuş", exact: true }).first().click();
    await page.getByText("Duru ile konuş").waitFor();
    await page.getByText("15 kredi / dk", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await controls();
    if (denied) {
      await button("Yazıyla devam et").click();
      await page.locator("textarea:visible").first().waitFor();
      await page.getByRole("button", { name: "Konuş", exact: true }).first().click();
      await page.getByText("Duru ile konuş").waitFor();
    } else {
      if (width === 360) await page.emulateMedia({ reducedMotion: "reduce" });
      if (width === 390) {
        for (const size of [375, 768, 1280, width]) {
          await page.setViewportSize({ width: size, height: 800 });
          await controls();
          await shot("preview" + size);
        }
      }
      const fonts = await page.evaluate(() => {
        const family = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
        return { title: family(".cx-call-preview h2"), cost: family(".cx-call-cost span"),
          loaded: Array.from(document.fonts).filter((font) => font.status === "loaded").map((font) => font.family) };
      });
      console.log("preview fonts", fonts);
      assert.match(fonts.title, /Figtree/);
      assert.match(fonts.cost, /JetBrains Mono/);
      await shot("00");
    }
    assert.equal(await micRequests(), 0);
    assert.equal(opens + connections + turns.length, 0);
    await button("Konuşmaya başla").click();
    if (denied) {
      await page.getByText(/Mikrofon izni verilmedi/).first().waitFor();
      assert.equal(await micRequests(), 1);
      await page.getByRole("button", { name: "Kapat", exact: true }).last().click();
      assert.equal(opens + connections + turns.length, 0);
    } else {
      await page.locator('.cx-call[data-state="listening"]').waitFor();
      await page.waitForFunction(() => window.__output.greeting?.frames.length > 60);
      await page.locator('.cx-call[data-state="listening"]').waitFor();
      await page.evaluate(() => { window.__phase = "first"; });
      await speakTurkish(page);
      await page.locator(".cx-call-words-read").filter({ hasText: "Ben Duru" }).waitFor();
      await button("Sohbet · Tahtayı kapat").waitFor();
      await controls();
      await shot("01");
      console.log("transcript clearance", await page.evaluate(() => {
        const ring = document.querySelector(".cx-call-ring").getBoundingClientRect();
        const words = document.querySelector(".cx-call-words").getBoundingClientRect();
        return Math.round(words.top - ring.bottom);
      }));
      await page.locator(".cx-call-words").filter({ hasText: answer }).waitFor();
      await page.locator('.cx-call[data-state="listening"]').waitFor();
      await shot("listening");
      const layout = await page.evaluate(() => window.__layout);
      console.log("layout", JSON.stringify(layout));
      assert.ok(layout.minGap !== null && layout.minGap >= 0);
      assert.ok(layout.seen.indexOf("speaking") < layout.seen.indexOf("listening"));
      await page.locator(".cx-call-last-answer").filter({ hasText: answer }).waitFor();
      await compareOutput(page);
      const count = turns.length;
      await button("Sohbet · Tahtayı kapat").click();
      const source = button(/Kaynağı ve tahtayı gör/);
      await source.click();
      await page.getByText("Eşleşen belge · Biyoloji ders notu · s. 3").waitFor();
      await controls();
      await page.keyboard.press("Escape");
      assert.equal(await source.evaluate((node) => node === document.activeElement), true);
      assert.equal(await page.locator(".cx-call-board").count(), 0);
      assert.equal(turns.length, count);
      // Draft belongs to the same bar even when the full-screen portal closes.
      await button("Yazarak sor").click();
      const draft = page.getByPlaceholder("Öğretmenine yaz…");
      await draft.fill("Taslak sorum");
      await draft.press("Escape");
      await page.getByRole("button", { name: "Tam ekrana dön" }).click();
      await page.evaluate(() => { window.__phase = "example"; });
      await button("Örnek ver").click();
      const topic = button(/Tahtayı aç/).filter({ hasText: "Mitoz örneği" });
      await page.locator(".cx-call-board-title").filter({ hasText: "Mitoz örneği" }).waitFor();
      await page.waitForFunction(() => window.__output.example?.frames.length > 10);

      await page.locator('.cx-call[data-state="speaking"] .cx-call-board').waitFor();
      assert.equal(await page.locator(".cx-call-match").count(), 0);
      await controls();
      await page.locator(".cx-call-words-read").filter({ hasText: "Mitoz" }).waitFor();
      await shot("03");
      const transcript = page.locator(".cx-call-transcript");
      assert.ok(await transcript.evaluate((node) => {
        const last = node.querySelector(".cx-call-words").getBoundingClientRect();
        return last.bottom <= node.getBoundingClientRect().bottom + 1 && last.bottom > node.getBoundingClientRect().top;
      }));
      await button("Sohbet · Tahtayı kapat").click();
      await page.locator(".cx-call-last-answer").filter({ hasText: example }).waitFor();
      assert.equal(await page.evaluate(() => window.__paths.filter(([phase]) => phase === "example").length), 7);
      await verifyExample(page, width);
      assert.equal(turns.length, count + 1);
      assert.equal(ends.length, 0);
      assert.equal(await micRequests(), 1);
      // Deliberate manual reading position must survive both toggles and a narrow viewport.
      await page.setViewportSize({ width, height: 610 });
      await page.waitForFunction(() => {
        const log = document.querySelector(".cx-call-transcript");
        return log.scrollHeight > log.clientHeight + 40;
      });
      await transcript.evaluate((node) => {
        node.scrollTop = 19;
        node.dispatchEvent(new Event("scroll"));
      });
      await topic.click();
      await button("Sohbet · Tahtayı kapat").click();
      assert.equal(await transcript.evaluate((node) => node.scrollTop), 19);
      await page.setViewportSize({ width, height: 800 });
      await button("Yazarak sor").click();
      assert.equal(await draft.inputValue(), "Taslak sorum");
      await draft.press("Escape");
      await page.getByRole("button", { name: "Tam ekrana dön" }).click();
      await page.locator(".cx-call-last-answer").filter({ hasText: example }).waitFor();
      console.log("PASS preflight, controls, source, Esc, draft, Duru example and board continuity", width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.getByRole("button", { name: "Görüşmeyi bitir" }).click();
      await page.locator("textarea:visible").first().waitFor();
      assert.equal(opens, 1);
      assert.equal(connections, 1);
      assert.equal(turns.filter((turn) => turn.kind === "speech" && turn.audioParts > 0).length, 1);
      assert.equal(ends.length, 1);
      assert.ok(ends[0].turns.some((t) => t.role === "assistant" && t.text.includes(answer)));
      assert.equal(ends[0].turns.filter((turn) => turn.text === example).length, 1);
      assert.doesNotMatch(JSON.stringify(ends[0]), /Biyoloji ders notu|Taslak sorum/);
      assert.doesNotMatch(JSON.stringify(ends[0].turns.filter((t) => t.role === "assistant")), /ChatGPT/i);
    }
    const box = page.locator("textarea:visible").first();
    await box.fill("Yazıyla devam edelim");
    assert.equal(await box.inputValue(), "Yazıyla devam edelim");
    console.log("PASS /ogretmen", page.viewportSize().width, denied ? "denied mic, zero sessions, text" :
      "Turkish fixture mic, multipart, real turn, mock STT/LLM/TTS, transcript, end once, text");
  };
}
