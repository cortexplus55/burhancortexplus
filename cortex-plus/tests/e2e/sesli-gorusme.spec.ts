import { expect, test, type Page } from "@playwright/test";
import { answerEvents, fakeMicInit, handsFreePreference, greetingEvents, ndjson, parseTurn, speak, type TurnInfo } from "./voice-fake";

/*
  Tam ekran sesli görüşme (11 Aralık 2026, T-3), /e2e/sesli-gorusme fikstüründe. Mikrofon sahte osilatör, uçlar
  `page.route` ile karşılanır (OpenAI ve veritabanı yok). Telefonda (360×800, 390×844, uygulama kimliğiyle): dinliyor,
  düşünüyor ve anlatıyor ekranları (görüntüleri), kesme düğmesi öğretmeni durdurur, çipler öğrencinin sözü olarak gider,
  küçült / geri dön görüşmeyi kesmez, Bitir konuşmayı kaydeder. Hediye: süre dolunca temiz bitiş ve "Devam et" kredili
  yeni oturum açar (kesinti onaysız başlamaz). Masaüstünde tam ekran yok.
*/

const GREETING = "Merhaba! Bugün ne çalışmak istersin?";
const HEARD = "Pisagor bağıntısını anlatır mısın?";
const ANSWER =
  "Dik üçgende dik kenarların kareleri toplamı hipotenüsün karesine eşittir. Şimdi bunu küçük bir örnekle görelim ve adım adım ilerleyelim.";
const SUMMARY = { kind: "summary", title: "Pisagor bağıntısı", body: "Dik kenarlar a ve b\nHipotenüs c\n$a^2+b^2=c^2$" };
const SHOTS = process.env.CALL_SHOTS_DIR ?? "";

type Setup = {
  activity: boolean[];
  ended: Record<string, unknown>[];
  created: Record<string, unknown>[];
  turns: (TurnInfo & { body: string })[];
  holdNext: () => void;
  release: () => void;
};

async function setup(page: Page, options: { giftSeconds?: number; power?: boolean; useDefault?: boolean } = {}): Promise<Setup> {
  const activity: boolean[] = [];
  let since: number | null = null;
  let activeMs = 0;
  const ended: Record<string, unknown>[] = [];
  const created: Record<string, unknown>[] = [];
  const turns: (TurnInfo & { body: string })[] = [];
  let release: () => void = () => undefined;
  let hold: Promise<void> | null = null;
  if (!options.useDefault) await page.addInitScript(handsFreePreference);
  await page.addInitScript(fakeMicInit);
  await page.route("**/api/e2e/realtime-session/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/end")) {
      ended.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({ json: { ok: true, conversationId: "conv-e2e", seconds: 12, chargedMinutes: 0, saved: true } });
    }
    if (url.endsWith("/activity") && options.useDefault) {
      const { active, sequence } = route.request().postDataJSON();
      activity.push(active);
      if (since !== null) activeMs += Date.now() - since;
      since = active ? Date.now() : null;
      return route.fulfill({ json: {
        ok: true, activeBilling: true, active, sequence, activeMs,
        minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true,
      } });
    }
    if (url.endsWith("/connected")) {
      return route.fulfill({
        json: {
          ok: true,
          minute: options.useDefault ? 0 : 1,
          paidSeconds: options.useDefault ? 0 : options.giftSeconds ?? 60,
          balance: options.useDefault ? 100 : 85,
          nextAffordable: true,
          ...(options.giftSeconds ? { giftSeconds: options.giftSeconds } : {}),
        },
      });
    }
    if (url.endsWith("/tick")) return route.fulfill({ json: { ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true } });
    if (url.endsWith("/turn")) {
      const body = route.request().postDataBuffer()?.toString("utf8") ?? "";
      const turn = { ...parseTurn(route), body };
      turns.push(turn);
      if (turn.kind === "greeting") return route.fulfill(ndjson(greetingEvents(GREETING)));
      if (hold) await hold;
      // Uzun ses: anlatma ekranı görüntüsü alınabilsin.
      const events = options.power
        ? answerEvents("Üslü sayıları anlat.", "Üç üzeri dört. Dört tane üçü ikişer gruplayalım. Dokuz kere dokuz, seksen bir eder.",
          { kind: "formula", title: "Üslü sayılar", body: "$3^4=3\\times3\\times3\\times3=81$" }, 4_000)
        : answerEvents(HEARD, ANSWER, SUMMARY, 18_000);
      return route.fulfill(ndjson(events));
    }
    created.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      json: {
        ok: true,
        sessionId: "00000000-0000-4000-8000-0000000000aa",
        activeBilling: options.useDefault,
        access: options.giftSeconds ? "gift" : "paid",
        ...(options.giftSeconds ? { giftSeconds: options.giftSeconds } : {}),
        minuteSeconds: 60,
        minuteCredits: 15,
        warnSeconds: 15,
        maxSeconds: options.giftSeconds ?? 1800,
        tickLeadSeconds: 0,
        boardCardMax: 6,
      },
    });
  });
  const setup: Setup = {
    activity,
    ended,
    created,
    turns,
    // Sonraki yanıtı bekleterek öğrencinin ağda geçen süresini ölç.
    holdNext: () => {
      hold = new Promise<void>((resolve) => {
        release = () => {
          hold = null;
          resolve();
        };
      });
    },
    release: () => release(),
  };
  return setup;
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function callTargets(page: Page) {
  const small = await page.$$eval(".cx-call button", (nodes) =>
    nodes
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { name: node.getAttribute("aria-label") ?? node.textContent, width: Math.round(box.width), height: Math.round(box.height) };
      })
      .filter((box) => box.width < 44 || box.height < 44),
  );
  expect(small).toEqual([]);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const APP_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

for (const size of [
  { width: 360, height: 640 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test.describe(`tam ekran görüşme ${size.width}×${size.height}`, () => {
    test.use({ viewport: size, userAgent: APP_UA, hasTouch: true });

    test("dinliyor, düşünüyor, anlatıyor; kesme düğmesi sözü keser; çip; küçült ve Bitir @public", async ({ page }) => {
      const mocks = await setup(page);
      await page.goto("/e2e/sesli-gorusme?baslat=0");
      await page.locator('[data-call-ready="true"]').getByRole("button", { name: "Konuşmaya başla" }).click();
      const call = page.getByRole("dialog", { name: "Sesli görüşme" });
      await expect(call).toBeVisible();
      await expect(call.locator(".cx-call-headline")).toHaveText("Dinliyorum", { timeout: 10_000 });
      await expect(call.locator("[data-call-clock]")).toHaveText(/^\d\d:\d\d · KALAN \d+ DK$/);
      await expect(call.getByText(/^beta$/i)).toHaveCount(0);
      const ring = call.locator(".cx-call-ring");
      await expect.poll(() => ring.evaluate((node) => (node as HTMLElement).offsetWidth)).toBeLessThanOrEqual(24);
      const interrupt = call.getByRole("button", { name: "Sözünü kes" });
      await expect(interrupt).toBeHidden();
      // Alt gezinme gizli, sayfa yana taşmıyor, düğmeler en az 44 px.
      await noOverflow(page);
      await callTargets(page);
      await shot(page, `sesli-gorusme-${size.width}x${size.height}-dinliyor`);

      // Düşünüyor: söz gider, cevap bekletilir.
      mocks.holdNext();
      expect(await speak(page, 700)).toBe(true);
      await expect(call.locator(".cx-call-headline")).toHaveText("Düşünüyorum", { timeout: 10_000 });
      expect(mocks.turns.at(-1)?.audioParts).toBe(1);
      await shot(page, `sesli-gorusme-${size.width}x${size.height}-dusunuyor`);

      // Anlatırken tüm tahta ve sesle ilerleyen altyazı, tek dokunuşla döküm.
      mocks.release();
      await expect(call.locator(".cx-call-headline")).toContainText("anlatıyor", { timeout: 10_000 });
      await expect(call.locator(".cx-call-board")).toBeVisible();
      await expect(call.getByRole("button", { name: "Sohbet · Tahtayı kapat" })).toHaveAttribute("aria-expanded", "true");
      await expect(call.locator(".cx-call-board-kicker")).toHaveText("TAHTA · ÖZET");
      await expect(call.locator(".cx-call-board-list li")).toHaveCount(3);
      await expect(call.locator(".cx-call-board")).not.toContainText("$");
      await expect.poll(() => ring.evaluate((node) => (node as HTMLElement).offsetWidth)).toBeLessThanOrEqual(24);
      await expect(call.getByRole("button", { name: "Örnek ver" })).toBeHidden();
      await expect(call.getByRole("img", { name: /Dik üçgen/ })).toBeVisible();
      await expect(call.locator(".cx-call-question")).toHaveText(HEARD);
      const transcript = call.locator(".cx-call-transcript");
      await expect(transcript).toContainText(HEARD);
      await expect(transcript).toContainText(GREETING);
      await expect(call.locator(".cx-call-words-read")).toBeVisible();
      await expect(call.getByText(GREETING)).toBeHidden();
      await expect(call.locator(".cx-call-words-next")).toBeHidden();
      const board = call.getByRole("complementary", { name: "Ders tahtası" });
      await expect.poll(() => board.evaluate(node => node.clientWidth)).toBe(size.width);
      await expect.poll(() => board.evaluate(node => node.clientHeight)).toBeGreaterThan(size.height * .54);
      await expect.poll(() => transcript.evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight)).toBeLessThan(12);
      await page.evaluate(async () => { await document.fonts.ready; });
      // Görüntüyü hızdan bağımsız olarak ilk tam cümle duyulduğu anda al.
      if (SHOTS) await expect(call.locator(".cx-call-words-read")).toContainText("eşittir.", { timeout: 12_000 });
      const measurements = await call.evaluate(node => {
        const box = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
        const board = box(".cx-call-board");
        const text = box(".cx-call-transcript");
        const footer = box(".cx-call-actions");
        const formula = box(".cx-call-board-formula");
        return { width: board.width, height: board.height, below: text.top - board.bottom,
          captionHeight: text.height, stageHeight: box(".cx-call-stage").height,
          footerGap: footer.top - text.bottom, formulaGap: board.bottom - formula.bottom,
          overflow: node.querySelector(".cx-call-board")!.scrollWidth - board.width };
      });
      console.log("Tahta", size, measurements);
      expect(measurements.overflow).toBeLessThanOrEqual(1);
      expect(measurements.below).toBeGreaterThanOrEqual(-1);
      expect(measurements.below).toBeLessThanOrEqual(16);
      expect(measurements.captionHeight).toBeLessThanOrEqual(56);
      expect(measurements.stageHeight).toBeGreaterThan(size.height * .84);
      expect(measurements.footerGap).toBeGreaterThanOrEqual(0);
      expect(measurements.formulaGap).toBeGreaterThanOrEqual(-1);
      await noOverflow(page);
      await callTargets(page);
      await shot(page, `sesli-gorusme-${size.width}x${size.height}-anlatiyor`);

      // Tahtanın yazısını büyütmek görüşmeyi kapatmaz, yeni bir konuşma başlatmaz.
      await expect(call.locator(".cx-call-board-number")).toHaveText(["1", "2", "3"]);
      const boardTitle = call.locator(".cx-call-board-title");
      const titleSize = () => boardTitle.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
      const initial = await titleSize();
      const turns = mocks.turns.length;
      await call.getByRole("button", { name: "Tahtayı büyüt" }).click();
      expect(await titleSize()).toBeGreaterThan(initial);
      await expect(call.locator(".cx-call-words-read")).toBeVisible();
      await callTargets(page);
      await noOverflow(page);
      await call.getByRole("button", { name: "Tahtayı küçült" }).click();
      expect(await titleSize()).toBe(initial);
      expect(mocks.turns.length).toBe(turns);
      await call.getByRole("button", { name: "Sohbet · Tahtayı kapat" }).click();
      await expect(call.getByText(GREETING)).toBeVisible();
      await expect.poll(() => transcript.evaluate((log) => log.clientHeight)).toBeGreaterThan(110);
      await expect.poll(() => transcript.evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight)).toBeLessThan(12);
      await expect(call.getByRole("button", { name: "Örnek ver" })).toBeVisible();
      await shot(page, `sesli-gorusme-${size.width}x${size.height}-sohbet`);
      await call.getByRole("button", { name: /Tahtayı aç/ }).click();
      await expect(board).toBeVisible();
      expect(mocks.turns.length).toBe(turns);
      if (size.height === 640) {
        await page.setViewportSize({ width: 640, height: 360 });
        await expect.poll(() => board.evaluate(n => n.clientHeight)).toBeGreaterThan(120);
        await expect(board.locator(".cx-call-board-title")).toBeInViewport({ ratio: .99 });
        await expect(board.locator(".cx-call-board-formula")).toBeInViewport({ ratio: .99 });
        await expect.poll(() => board.evaluate(node =>
          node.getBoundingClientRect().bottom - node.querySelector(".cx-call-figure")!.getBoundingClientRect().bottom
        )).toBeGreaterThanOrEqual(0);
        await expect(call.getByRole("button", { name: "Görüşmeyi bitir" })).toBeInViewport();
        await expect(call.locator(".cx-call-words-read")).toBeVisible();
        await noOverflow(page);
        await callTargets(page);
        await shot(page, "sesli-gorusme-640x360-yatay");
        await page.setViewportSize(size);
      }
      await page.keyboard.press("Escape");
      await expect(call.locator(".cx-call-board")).toHaveCount(0);
      await interrupt.click({ timeout: 4500 });
      await expect(call.locator(".cx-call-headline")).toHaveText("Dinliyorum");

      // Çip öğrencinin sözü olarak gider (ses yok, metin var).
      const before = mocks.turns.length;
      await call.getByRole("button", { name: "Örnek ver" }).click();
      await expect.poll(() => mocks.turns.length).toBe(before + 1);
      const chipTurn = mocks.turns[before]!;
      expect(chipTurn.kind).toBe("speech");
      expect(chipTurn.audioParts).toBe(0);
      expect(chipTurn.body).toContain("Örnek ver");

      // Küçült: görüşme sürer (bitiş isteği yok), çubuktan tam ekrana dönülür.
      await call.getByRole("button", { name: "Sohbete küçült" }).click();
      await expect(call).toHaveCount(0);
      expect(mocks.ended).toHaveLength(0);
      await page.getByRole("button", { name: "Tam ekrana dön" }).click();
      await expect(page.getByRole("dialog", { name: "Sesli görüşme" })).toBeVisible();

      // Bitir: konuşma kaydedilir, ekran kapanır.
      await page.getByRole("button", { name: "Görüşmeyi bitir" }).click();
      await expect.poll(() => mocks.ended.length).toBe(1);
      expect(mocks.ended[0]).toMatchObject({ reason: "user" });
      await expect(page.getByRole("dialog", { name: "Sesli görüşme" })).toHaveCount(0);
    });

    test("hediye: süre dolunca temiz bitiş, Devam et kredili yeni oturum açar @public", async ({ page }) => {
      const mocks = await setup(page, { giftSeconds: 4 });
      await page.goto("/e2e/sesli-gorusme?baslat=0&hediye=1");
      await page.locator('[data-call-ready="true"]').getByRole("button", { name: "Konuşmaya başla" }).click();
      await expect.poll(() => mocks.created[0]).toMatchObject({ gift: true });
      const call = page.getByRole("dialog", { name: "Sesli görüşme" });
      await expect(call.locator("[data-call-clock]")).toHaveText(/HEDİYE · 0:0\d$/, { timeout: 10_000 });
      const sheet = page.locator("[data-gift-end]");
      await expect(sheet).toBeVisible({ timeout: 12_000 });
      await expect(sheet).toContainText("Hediye süren bitti");
      await expect.poll(() => mocks.ended.length).toBe(1);
      expect(mocks.ended[0]).toMatchObject({ reason: "gift" });
      await shot(page, `sesli-gorusme-${size.width}x${size.height}-hediye-bitti`);
      await sheet.getByRole("button", { name: "Devam et · dakikası 15 Kredi" }).click();
      await expect.poll(() => mocks.created.length).toBe(2);
      expect(mocks.created[1]).toMatchObject({ gift: false });
    });
  });
}

test.describe("masaüstü", () => {
  test.use({ viewport: { width: 1280, height: 860 } });
  test("1280 px'te tam ekran yok, ince çubuk @public", async ({ page }) => {
    await setup(page);
    await page.goto("/e2e/sesli-gorusme?baslat=0");
    await page.locator('[data-call-ready="true"]').getByRole("button", { name: "Konuşmaya başla" }).click();
    await expect(page.locator("section.cx-rv")).toBeVisible();
    await expect(page.getByText("Eğitmen dinliyor")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("dialog", { name: "Sesli görüşme" })).toHaveCount(0);
  });
});

test.describe("Bilge · işlemle konuş", () => {
  test.use({ viewport: { width: 390, height: 844 }, userAgent: APP_UA, hasTouch: true });
  test("Bilge · büyük yazıda tahta düğmeleri sürenin altında kalmaz @public", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route("**/api/teacher/lesson-memory", route => route.fulfill({ json: { memory: null } }));
    await setup(page, { power: true });
    await page.goto("/e2e/sesli-gorusme?baslat=0");
    await page.locator('[data-call-ready="true"]').getByRole("button", { name: "Konuşmaya başla" }).click();
    const call = page.getByRole("dialog", { name: "Sesli görüşme" });
    await expect(call.locator(".cx-call-headline")).toHaveText("Dinliyorum", { timeout: 12_000 });
    expect(await speak(page, 700)).toBe(true);
    await expect(call.locator('[data-visual="power"]')).toBeVisible({ timeout: 12_000 });
    await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
    const zoom = call.getByRole("button", { name: "Tahtayı büyüt" });
    const closeBoard = call.getByRole("button", { name: "Sohbet · Tahtayı kapat" });
    await zoom.click({ trial: true });
    await closeBoard.click({ trial: true });
    const clock = call.locator(".cx-lesson-meta .cx-call-clock");
    await expect(clock).toBeVisible();
    expect(await clock.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await zoom.click();
    await expect(call.getByRole("button", { name: "Tahtayı küçült" })).toBeVisible();
    await call.getByRole("button", { name: "Tahtayı küçült" }).click();
    await page.setViewportSize({ width: 320, height: 568 });
    await call.locator('[data-visual="power"]').getByRole("button", { name: /9 × 9/ }).click();
    const selection = call.getByRole("group", { name: "Seçilen adım" });
    await expect(selection.locator("b")).toHaveText("9 × 9");
    await expect.poll(() => selection.locator("small,b").evaluateAll(nodes =>
      nodes.length === 2 && nodes.every(n => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1),
    )).toBe(true);
    await selection.getByRole("button", { name: "Burayı anlat" }).click({ trial: true });
    await selection.getByRole("button", { name: "Seçimi kaldır" }).click();
    await expect(selection).toBeHidden();
  });

  test("üslü sayılar, seçim, duraklatma ve araçlar @public", async ({ page }) => {
    await page.route("**/api/teacher/lesson-memory", route => route.fulfill({ json: { memory: null } }));
    const mocks = await setup(page, { power: true });
    await page.goto("/e2e/sesli-gorusme?baslat=0");
    await page.locator('[data-call-ready="true"]').getByRole("button", { name: "Konuşmaya başla" }).click();
    const call = page.getByRole("dialog", { name: "Sesli görüşme" });
    await expect(call.locator(".cx-call-headline")).toHaveText("Dinliyorum", { timeout: 12_000 });
    expect(await speak(page, 700)).toBe(true);
    const chalk = call.locator('[data-visual="power"]');
    await expect(chalk).toBeVisible({ timeout: 12_000 });
    await expect(chalk).not.toContainText("times");
    await call.getByRole("button", { name: "Anlatımı duraklat" }).click();
    await expect(call.getByText(/Görüşme süresi devam ediyor/)).toBeVisible();
    await call.getByRole("button", { name: "Anlatıma devam et" }).click();
    await expect(chalk).toContainText("81", { timeout: 10_000 });
    await callTargets(page);
    // The Next dev indicator covers the bottom-left tools button when running locally.
    await expect(page.locator("nextjs-portal [data-nextjs-dialog]")).toHaveCount(0);
    if (!SHOTS) await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await shot(page, "bilge-390-uslu");
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(call.locator(".cx-call-board-title")).toBeInViewport({ ratio: .99 });
    await expect(chalk.locator(".cx-lv-result")).toBeInViewport({ ratio: .99 });
    await noOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await chalk.getByRole("button", { name: /9 × 9/ }).click();
    await expect(call.getByText("Bu adımı sorabilirsin")).toBeVisible();
    await call.getByRole("button", { name: "Ders araçları" }).click();
    await expect(call.getByRole("button", { name: "Yazarak sor" })).toBeVisible();
    await call.getByRole("button", { name: "Ses ayarları" }).click();
    const settings = call.getByRole("dialog", { name: "Ses ayarları" });
    await expect(settings).toBeInViewport({ ratio: .99 });
    const memory = settings.getByRole("button", { name: "Ders hafızasına izin ver" });
    await expect(memory).toBeHidden();
    await settings.getByText("Ders hafızası ve yazılı geçmiş").click();
    await expect(memory).toBeVisible();
    await memory.scrollIntoViewIfNeeded();
    await expect(memory).toBeInViewport({ ratio: .99 });
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await call.getByRole("button", { name: "Araçları kapat" }).click();
    await call.getByRole("button", { name: "Burayı anlat" }).click();
    await expect.poll(() => mocks.turns.at(-1)?.body).toContain('name="pointedStep"');
    expect(mocks.turns.at(-1)?.body).toContain("9 × 9");
    await noOverflow(page);
    await call.getByRole("button", { name: "Görüşmeyi bitir" }).click();
  });
});

test.describe("Bilge · bas-konuş", () => {
  test.use({ viewport: { width: 360, height: 640 }, userAgent: APP_UA, hasTouch: true });

  test("varsayılan mikrofon, yanlış dokunma, sola iptal ve kilitli kayıt @public", async ({ page }) => {
    test.setTimeout(70_000);
    const mocks = await setup(page, { useDefault: true });
    await page.route("**/api/teacher/character", route => route.fulfill({ json: { character: "bilge" } }));
    await page.goto("/e2e/sesli-gorusme?baslat=0&sinir=1");
    await expect(page.locator('[data-call-ready="true"]')).toHaveCount(1);
    const budget = page.getByLabel(/Süre hedefi ve kredi sınırı/);
    await expect(budget).toHaveValue("2");
    await expect(budget.locator("option:checked")).toHaveText("2 dk · en çok 30 kredi");
    await budget.selectOption("3");
    await expect(budget.locator("option:checked")).toHaveText("3 dk · en çok 45 kredi");
    await budget.selectOption("2");
    const start = page.getByRole("dialog", { name: "Sesli öğretmen" }).getByRole("button", { name: "Konuşmaya başla" });
    await expect(start).toBeEnabled();
    expect(mocks.created).toEqual([]);
    await shot(page, "bilge-360-sinir");
    await start.click();
    const call = page.getByRole("dialog", { name: "Sesli görüşme" });
    const mic = call.getByRole("button", { name: "Basılı tut ve konuş" });
    await expect(call.locator(".cx-call-headline")).toHaveText("Mikrofon kapalı", { timeout: 12_000 });
    await expect(mic).toBeVisible();
    await callTargets(page);
    await noOverflow(page);
    const clock = call.locator("[data-call-clock]");
    await expect(clock).toHaveText("00:00 · Kredi durdu");
    await shot(page, "bilge-360-bekliyor");
    const speech = () => mocks.turns.filter(turn => turn.kind === "speech");
    // This sustained audio would trigger a hands-free turn.
    await speak(page, 700);
    await page.waitForTimeout(1650);
    expect(speech()).toHaveLength(0);
    const press = async () => {
      const box = (await mic.boundingBox())!;
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect(mic).toHaveAttribute("aria-pressed", "true");
      return { x, y };
    };
    const lock = async () => {
      const { x, y } = await press();
      await page.mouse.move(x, y - 74, { steps: 4 });
      await page.mouse.up();
      await expect(call.getByRole("button", { name: "Soruyu gönder" })).toBeVisible();
    };
    const { x, y } = await press();
    await speak(page, 500);
    await page.waitForTimeout(680);
    await page.mouse.move(x - 74, y, { steps: 4 });
    await page.mouse.up();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    await lock();
    await speak(page, 500);
    await page.waitForTimeout(680);
    await shot(page, "bilge-360-kilit");
    await call.getByRole("button", { name: "Kaydı iptal et" }).click();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    expect(speech()).toHaveLength(0);
    await lock();
    await speak(page, 750);
    await page.waitForTimeout(900);
    expect(speech()).toHaveLength(0);
    expect(mocks.activity).toEqual([]);
    await expect(clock).toHaveText("00:00 · Kredi durdu");
    mocks.holdNext();
    await call.getByRole("button", { name: "Soruyu gönder" }).click();
    await expect.poll(() => speech().length).toBe(1);
    expect(speech()[0]).toMatchObject({ kind: "speech", audioParts: 1 });
    try {
      await expect(call.locator(".cx-call-headline")).toHaveText("Düşünüyorum");
      // Bir tam sayaç aralığından sonra bile yeni bir etkin dakika başlamamalı.
      await page.waitForTimeout(1250);
      expect(mocks.activity).toEqual([]);
      await expect(clock).toHaveText("00:00 · Kredi durdu");
    } finally {
      mocks.release();
    }
    await expect(call.locator(".cx-call-question")).toHaveText(HEARD);
    await expect(call.locator(".cx-call-headline")).toHaveText("Bilge anlatıyor", { timeout: 10_000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await callTargets(page);
    expect(mocks.activity).toEqual([true]);
    await expect(clock).toContainText("KALAN 2 DK");
    if (SHOTS) await page.waitForTimeout(1800);
    await shot(page, "bilge-390-bas-konus-tahta");
    await call.getByRole("button", { name: "Anlatımı duraklat" }).click();
    await expect.poll(() => mocks.activity).toEqual([true, false]);
    await expect(clock).toContainText("Kredi durdu");
    await expect(call.getByText("Anlatım durdu. Süre işlemiyor.")).toBeVisible();
    await shot(page, "bilge-390-mola");
    await call.getByRole("button", { name: "Anlatıma devam et" }).click();
    await expect.poll(() => mocks.activity).toEqual([true, false, true]);
    await speak(page, 650);
    await page.waitForTimeout(1500);
    expect(speech()).toHaveLength(1);
    await expect(call.locator(".cx-call-headline")).toHaveText("Bilge anlatıyor");
    // No voice or inadvertent touch may discard the teacher's in-progress sentence.
    await mic.tap();
    await expect(call.locator(".cx-call-headline")).toHaveText("Bilge anlatıyor");
    expect(speech()).toHaveLength(1);
    await noOverflow(page);
    await call.getByRole("button", { name: "Görüşmeyi bitir" }).click();
  });
});
