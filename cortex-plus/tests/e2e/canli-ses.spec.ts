import { expect, test, type Page } from "@playwright/test";
import { answerEvents, fakeMicInit, handsFreePreference, greetingEvents, ndjson, parseTurn, speak, type TurnInfo, type TurnScript } from "./voice-fake";

/*
  Canlı sesli öğretmen çubuğu, /e2e/sesli-ders fikstüründe (4 Aralık 2026'dan beri yazı tabanlı ses motoru). Mikrofon
  sahte bir osilatör: `speak` tonu açar, tarayıcıdaki gerçek VAD sözü yakalar, söz multipart olarak tur ucuna gider;
  uçlar `page.route` ile karşılanır, ses gerçek ses öğesinde çalar. OpenAI'ye ve veritabanına istek yok.
  375, 360 ve 1280 px'te: durum metinleri sırayla, selam ve cevap sohbet akışında, tahta kartı (ham TeX yok), yana taşma
  yok, dokunma hedefleri ≥ 44 px, Durdur konuşmayı /end'e gönderir. Merkezi Kredi: ilk dakika oturum hazır olunca
  (/connected); bakiye bir dakikaya yetmiyorsa açılışta kredi daveti (Plus dili yok).
*/

const GREETING = "Merhaba! Bugün ne çalışmak istersin?";
const HEARD = "Pisagor bağıntısını anlatır mısın?";
const ANSWER = "Dik üçgende dik kenarların kareleri toplamı hipotenüsün karesine eşittir.";
const FORMULA = { kind: "formula", title: "Pisagor bağıntısı", body: "$a^2+b^2=c^2$" };

type Mock = { broke?: boolean; turn?: TurnScript };

async function setup(page: Page, mock: Mock = {}) {
  const ended: unknown[] = [];
  const connected: unknown[] = [];
  const turns: TurnInfo[] = [];
  const cspErrors: string[] = [];
  // Zorunlu CSP: ses yolu (dokunuşta açılan öğe, cümle sesleri) hiçbir kaynağı engelletmemeli.
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) cspErrors.push(message.text());
  });
  await page.addInitScript(handsFreePreference);
  await page.addInitScript(fakeMicInit);
  await page.route("**/api/e2e/realtime-session/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/end")) {
      ended.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true, conversationId: "conv-e2e", seconds: 12, chargedMinutes: 1, saved: true } });
    }
    if (url.endsWith("/connected")) {
      connected.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true } });
    }
    if (url.endsWith("/tick")) return route.fulfill({ json: { ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true } });
    if (url.endsWith("/turn")) {
      const turn = parseTurn(route);
      turns.push(turn);
      const events =
        mock.turn?.(turn, turns.length - 1) ??
        (turn.kind === "greeting" ? greetingEvents(GREETING) : answerEvents(HEARD, ANSWER, FORMULA));
      return route.fulfill(ndjson(events));
    }
    if (mock.broke) {
      return route.fulfill({
        status: 402,
        json: {
          ok: false,
          code: "INSUFFICIENT_CREDITS",
          message: "Canlı sesli öğretmenin bir dakikası 15 Kredi; şu an 9 Kredin var.",
          required: 15,
          available: 9,
          deficit: 6,
        },
      });
    }
    return route.fulfill({
      json: {
        ok: true,
        sessionId: "00000000-0000-4000-8000-0000000000aa",
        access: "paid",
        minuteSeconds: 60,
        minuteCredits: 15,
        warnSeconds: 15,
        maxSeconds: 1800,
        tickLeadSeconds: 0,
        boardCardMax: 6,
      },
    });
  });
  return Object.assign(ended, { connected, turns, cspErrors });
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function targetsAtLeast(page: Page, min: number) {
  const small = await page.$$eval(".cx-rv button, .cx-rv a", (nodes, limit) =>
    nodes
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { name: node.getAttribute("aria-label") ?? node.textContent, width: Math.round(box.width), height: Math.round(box.height) };
      })
      .filter((box) => box.width < limit || box.height < limit),
  min);
  expect(small).toEqual([]);
}

/** Dokunuşla başlar (iOS gibi: ses öğesi dokunuşta açılır); selam çalıp biter, öğretmen dinler. */
async function startAndGreet(page: Page, query = "") {
  await page.goto(`/e2e/sesli-ders?baslat=0${query}`);
  await page.getByRole("button", { name: "Konuşmaya başla" }).click();
}

for (const width of [375, 360, 1280]) {
  test(`sesli ders ${width} px: selam, söz, cevap, tahta kartı, sustur ve Durdur`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 780 : 860 });
    const ended = await setup(page);
    await startAndGreet(page, width < 768 ? "&yer=alt" : "");
    const bar = page.locator("section.cx-rv");
    // Oturum hazır olunca bildirildi: ilk dakika o an düşer (açılışta değil); açılış SDP'siz.
    await expect.poll(() => ended.connected.length).toBe(1);
    expect(ended.connected[0]).toEqual({ sessionId: "00000000-0000-4000-8000-0000000000aa" });
    await expect.poll(() => ended.turns[0]?.kind).toBe("greeting");
    await expect(page.locator('[data-role="assistant"]').first()).toHaveText(GREETING);
    await expect(page.getByText("Eğitmen dinliyor")).toBeVisible();

    // Öğrenci konuşur: gerçek VAD sözü yakalar ve tur ucuna ses olarak gönderir.
    expect(await speak(page, 700)).toBe(true);
    await expect.poll(() => ended.turns.length, { timeout: 10_000 }).toBe(2);
    expect(ended.turns[1]).toMatchObject({ kind: "speech", audioParts: 1 });
    await expect(page.locator('[data-role="user"]').last()).toHaveText(HEARD);
    await expect(page.locator('[data-role="assistant"]').last()).toHaveText(ANSWER);
    await expect(page.locator(".cx-rv-card[data-kind='formula']")).toBeVisible();
    // Ortak formül bileşeni: ham TeX işareti görünmez.
    await expect(page.locator(".cx-rv-card [data-unicode-math], .cx-rv-card .katex")).toHaveCount(1);
    await expect(page.locator(".cx-rv-card[data-kind='formula']")).not.toContainText("$");
    await expect(page.locator(".cx-rv-card[data-kind='formula']")).not.toContainText("^");
    await expect(page.getByText("Eğitmen dinliyor")).toBeVisible();

    await noOverflow(page);
    if (width < 768) await targetsAtLeast(page, 44);
    const box = await bar.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) + 1);

    await page.getByRole("button", { name: "Mikrofonu kapat" }).click();
    await expect(page.getByRole("button", { name: "Mikrofonu aç" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Mikrofonu aç" }).click();

    await page.getByRole("button", { name: "Dersi bitir" }).click();
    await expect(page.getByText("Sesli ders bitti")).toBeVisible();
    await expect(page.getByTestId("rv-ended")).toContainText("conv-e2e");
    expect(ended[0]).toMatchObject({
      reason: "user",
      connected: true,
      turns: [
        { role: "assistant", text: GREETING },
        { role: "user", text: HEARD },
        { role: "assistant", text: ANSWER },
      ],
      cards: [{ kind: "formula", title: "Pisagor bağıntısı" }],
    });
    expect(ended.cspErrors).toEqual([]);
  });
}

test("bakiye bir dakikaya yetmiyor: açılışta kredi daveti, bağlantı bildirimi yok", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  const ended = await setup(page, { broke: true });
  await page.goto("/e2e/sesli-ders?kredi=yok&yer=alt");
  await expect(page.getByText("Sesli ders için kredin yetmiyor")).toBeVisible();
  await expect(page.getByText(/şu an 9 Kredin var/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Kredi al" })).toHaveAttribute("href", "/pay");
  await expect(page.getByText(/Plus'a geç|Plus'ta/)).toHaveCount(0);
  expect(ended.connected).toHaveLength(0);
  await noOverflow(page);
  await targetsAtLeast(page, 44);
});

test("hareket azaltmada küre sabit (öğretmen konuşurken de)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page, { turn: (turn) => (turn.kind === "greeting" ? greetingEvents(GREETING, 4_000) : answerEvents(HEARD, ANSWER)) });
  await startAndGreet(page);
  await expect(page.locator(".cx-rv-orb")).toHaveAttribute("data-mode", "speaking");
  const animation = await page.locator(".cx-rv-orb-core").evaluate((node) => getComputedStyle(node).animationName);
  expect(animation).toBe("none");
});

test.describe("009 · konuşma hızı", () => {
  test.use({
    viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  });

  test("hız adı ve çarpanı yüzde 125 yazı boyutunda bölünmez", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
        localStorage.setItem(key, "1");
      }
    });
    await page.route("**/api/teacher/character", route => route.fulfill({ json: { character: "bilge" } }));
    await page.route("**/api/teacher/lesson-memory", route => route.fulfill({ json: { memory: null } }));
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus&yuz=1&mobil=1");
    await page.getByRole("button", { name: "Konuş", exact: true }).click();
    await page.getByRole("button", { name: "Ses ayarları" }).click();
    const labels = page.locator(".cx-rv-seg-option > span");
    await expect(labels).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[320, 568], [360, 800], [390, 844], [740, 360]]) {
      await page.setViewportSize({ width, height });
      for (const zoom of ["100%", "125%"]) {
        await page.evaluate(size => document.documentElement.style.setProperty("font-size", size, "important"), zoom);
        const failures = await labels.evaluateAll(items => items.flatMap(label => {
          const box = label.getBoundingClientRect();
          const tokens = [label.firstChild, label.querySelector(".cx-rv-seg-meta")?.firstChild];
          return tokens.flatMap(token => {
            if (!token) return ["eksik hız etiketi"];
            const range = document.createRange();
            range.selectNodeContents(token);
            const lines = Array.from(range.getClientRects()).filter(rect => rect.width > 0);
            return lines.length === 1 && lines[0].left >= box.left - 1 && lines[0].right <= box.right + 1
              ? [] : [token.textContent];
          });
        }));
        expect(failures, `${width}px · ${zoom}`).toEqual([]);
      }
    }
  });
});

/*
  Ses ayarları (4 Aralık 2026): menü telefonda ve masaüstünde ekrana sığar; hız sonraki sözün seslendirmesine gider, ses
  sonraki görüşmede; Bas-Konuş açıkken basılı değilken konuşmak tur ucuna gitmez, basılı tutunca gider (gerçek VAD ve
  gerçek mikrofon izi). Esc kapatır ve odak düğmeye döner.
*/
for (const width of [375, 1280]) {
  test(`ses ayarları ${width} px: hız sonraki sözde, ses sonraki görüşmede, Bas-Konuş yalıtımı`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 780 : 860 });
    const ended = await setup(page);
    await startAndGreet(page, width < 768 ? "&yer=alt" : "");
    await expect(page.getByText("Eğitmen dinliyor")).toBeVisible();
    const settings = page.getByRole("button", { name: "Ses ayarları" });
    await expect(settings).toBeVisible();
    const button = await settings.boundingBox();
    expect(button!.width).toBeGreaterThanOrEqual(44);
    expect(button!.height).toBeGreaterThanOrEqual(44);
    await settings.click();
    const panel = page.getByRole("dialog", { name: "Ses ayarları" });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    await noOverflow(page);
    for (const option of await panel.locator(".cx-rv-seg-option").all()) {
      expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    await panel.getByRole("radio", { name: /Hızlı/ }).click();
    // 10 Aralık 2026 (PR-3): "Kadın / Erkek Hoca" öğretmen karakterlerine döndü (Aras, Bilge, Duru; her satırda "Dinle").
    await expect(panel.getByRole("radio", { name: /^Bilge/ })).toHaveAttribute("aria-checked", "true");
    for (const row of await panel.locator(".cx-tcp-pick, .cx-tcp-listen").all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await panel.getByRole("radio", { name: /^Aras/ }).click();
    await expect(panel.getByText("Sonraki görüşmede geçerli")).toBeVisible();
    await noOverflow(page);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(settings).toBeFocused();

    // Hız sonraki sözün seslendirme isteğine birebir gider.
    expect(await speak(page, 700)).toBe(true);
    await expect.poll(() => ended.turns.length, { timeout: 10_000 }).toBe(2);
    expect(ended.turns[1]).toMatchObject({ kind: "speech", speed: "1.15" });
    await expect(page.getByText("Eğitmen dinliyor")).toBeVisible();

    // Bas-Konuş: basılı değilken konuşmak hiçbir şey göndermez.
    await settings.click();
    await page.getByRole("dialog", { name: "Ses ayarları" }).getByRole("switch", { name: "Eller serbest" }).click();
    await page.keyboard.press("Escape");
    const hold = page.getByRole("button", { name: "Basılı tut ve konuş" });
    await expect(hold).toBeVisible();
    expect((await hold.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await speak(page, 700);
    await page.waitForTimeout(2_200);
    expect(ended.turns).toHaveLength(2);
    // Basılı tutunca söz kaydedilir, bırakınca gider.
    const holdBox = (await hold.boundingBox())!;
    await page.mouse.move(holdBox.x + holdBox.width / 2, holdBox.y + holdBox.height / 2);
    await page.mouse.down();
    await speak(page, 600);
    await page.waitForTimeout(800);
    await page.mouse.up();
    await expect.poll(() => ended.turns.length, { timeout: 10_000 }).toBe(3);
    expect(ended.turns[2]).toMatchObject({ kind: "speech", audioParts: 1 });
    await noOverflow(page);
    const stored = await page.evaluate(() => window.localStorage.getItem("cp:sesli-ogretmen:ayarlar"));
    expect(JSON.parse(stored ?? "{}")).toMatchObject({ voice: "cedar", speed: 1.15, pushToTalk: true });
  });
}
