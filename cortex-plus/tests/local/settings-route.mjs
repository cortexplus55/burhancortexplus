import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { COOKIE_POLICY_VERSION } from "../../src/lib/legal/versions.ts";

// K073/K075. Real Next routes with the existing synthetic student and no provider calls.
// Local acceptance build only, with adaptive motion available. Never seed a tested preference.
const userAgent = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
function instrument(low) {
  localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
  localStorage.setItem("cp.native.onboarding.done", "1");
  localStorage.setItem("cortex-gamification-v1", "1");
  Object.defineProperty(navigator, "hardwareConcurrency", { value: low ? 2 : 8 });
  Object.defineProperty(navigator, "deviceMemory", { value: 8 });
  const metrics = window.__prefsProbe = { taps: [], views: [], steps: [] };
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => "android",
    PluginHeaders: [{ name: "Haptics", methods: ["selectionStart", "selectionChanged", "selectionEnd", "impact", "notification"]
      .map(name => ({ name, rtype: "promise" })) }],
    nativePromise: async (plugin, method) => { if (plugin === "Haptics") metrics.taps.push(method); return {}; },
  };
  const transition = document.startViewTransition;
  if (transition) document.startViewTransition = function (...args) {
    const result = transition.apply(this, args);
    const item = { calm: document.documentElement.hasAttribute("data-calm"), direction: document.documentElement.dataset.vt };
    metrics.views.push(item);
    result.ready.then(() => {
      item.animations = document.getAnimations().map(a => a.animationName).filter(Boolean);
    }, () => { item.skipped = true; });
    return result;
  };
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    if (Array.isArray(frames) && frames[0]?.transform?.includes("translateX") && options?.duration === 300)
      metrics.steps.push(frames[0].transform);
    return animate.apply(this, arguments);
  };
}

export async function settingsRoute({ base, api, row, width, large }) {
  assert.equal(base, "http://127.0.0.1:3178");
  assert.equal(api, "http://127.0.0.1:3177");
  const profile = await mkdtemp(join(tmpdir(), "cp-preferences-"));
  const errors = [];
  const result = { width, large, timing: 0, views: [], tabs: [] };
  let ctx, page;

  const settings = async () => {
    await page.goto(base + "/ayarlar");
    if (large) await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
  };
  const open = async (colorScheme, low = false) => {
    await ctx?.close();
    ctx = await chromium.launchPersistentContext(profile, {
      viewport: { width, height: width === 360 ? 800 : width === 390 ? 844 : 932 },
      userAgent, isMobile: true, hasTouch: true, locale: "tr-TR", serviceWorkers: "block",
      reducedMotion: "no-preference", colorScheme, executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    });
    await ctx.addCookies([row.cookie, { url: base, name: "cp_consent", value: encodeURIComponent(JSON.stringify({
      v: COOKIE_POLICY_VERSION, a: false, t: Date.now(), id: "00000000-0000-4000-8000-000000000e2e",
    })) }]);
    await ctx.route("**/*", route => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      if (![base, api].includes(origin)) return route.abort();
      if (pathname === "/api/consent/status")
        return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
      if (request.method() === "POST" && pathname.startsWith("/api/")) {
        if (pathname === "/api/learning/exam-prep/node" && ["resume", "save"].includes(request.postDataJSON()?.action))
          return route.continue();
        if (pathname === "/api/learning/lesson-timing") result.timing++;
        else if (/^\/api\/(ai|learning|credits|payments)\//.test(pathname)) errors.push(pathname);
        return route.fulfill({ json: { ok: true } });
      }
      return route.continue();
    });
    await ctx.addInitScript(instrument, low);
    page = ctx.pages()[0];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await settings();
  };

  const screen = async (name, selector, theme) => {
    const view = page.locator(selector).first();
    await view.waitFor();
    const data = await view.evaluate(async el => {
      await document.fonts.ready;
      const root = document.documentElement;
      const css = getComputedStyle(el);
      return { theme: root.classList.contains("dark") ? "dark" : root.classList.contains("light") ? "light" : null,
        color: css.backgroundColor, paper: css.getPropertyValue("--lw-paper").trim(),
        overflow: root.scrollWidth - innerWidth, font: getComputedStyle(root).fontSize };
    });
    result.views.push({ name, ...data });
    if (process.env.CP_CAPTURE) await page.screenshot({
      path: join(process.env.CP_CAPTURE, width + "-" + (large ? "large-" : "") + name + ".png"),
      animations: "disabled", caret: "hide",
    });
    assert.equal(data.theme, theme, name);
    assert.equal(data.overflow, 0, name);
    assert.equal(data.font, large ? "32px" : "16px", name);
    if (selector.includes("defter")) {
      assert.equal(data.paper, "#faf6ee");
      assert.equal(data.color, "rgb(250, 246, 238)");
    }
  };
  const appearance = name => page.getByRole("radiogroup", { name: "Görünüm" }).getByRole("radio", { name, exact: true });
  const selected = name => page.getByRole("radiogroup", { name: "Görünüm" })
    .getByRole("radio", { name, exact: true, checked: true }).waitFor();
  const theme = name => page.locator("html." + name).waitFor({ state: "attached" });
  const motion = () => page.getByRole("combobox", { name: "Hareket ve efektler" });
  const calm = flag => page.locator(flag ? "html[data-calm]" : "html:not([data-calm])").waitFor({ state: "attached" });
  const vibration = () => page.getByRole("switch", { name: /Titreşim/ }).first();
  const metrics = () => page.evaluate(() => window.__prefsProbe);
  const nav = () => page.locator("nav[data-bottom-nav]");
  const tab = async href => {
    const target = nav().locator('a[href="' + href + '"]');
    await target.tap();
    await page.waitForURL(base + href);
    // The skeleton can already mark a tab. Observe the student's real destination.
    if (href === "/deneme-sinavlari")
      await page.getByText("Kesirler", { exact: true }).filter({ visible: true }).first().waitFor();
    else
      await page.locator('a[href="' + row.lessonPath + '"]:visible').first().waitFor();
    const mark = nav().locator('a[href="' + href + '"][aria-current=page] .cp-sor-bottomnav-mark');
    await mark.waitFor();
    await page.locator("html:not([data-vt])").waitFor({ state: "attached" });
    const visible = await mark.evaluate(el => [getComputedStyle(el).opacity, getComputedStyle(el).backgroundImage !== "none",
      el.getBoundingClientRect().height, el.getBoundingClientRect().bottom <= innerHeight]);
    assert.deepEqual(visible, ["1", true, 3, true]);
    result.tabs.push([href, visible]);
  };
  const exam = async (prefix, mode) => {
    await tab("/deneme-sinavlari");
    await screen(prefix + "exam", "main", mode);
    await nav().locator("button.cp-sor-bottomnav-plus").tap();
    await screen(prefix + "plus", "[data-plus-sheet]", mode);
    await page.locator(".cxm-sheet-close").tap();
    await page.locator("[data-plus-sheet]").waitFor({ state: "hidden" });
    await nav().getByRole("button", { name: "Kütüphane" }).tap();
    await screen(prefix + "panel", ".cx-lib-panel", mode);
    await page.locator(".cx-lib-close").tap();
    await page.locator(".cx-lib-panel").waitFor({ state: "hidden" });
    await tab("/ogretmen");
    const lesson = page.locator('a[href="' + row.lessonPath + '"]:visible').first();
    await screen(prefix + "home", ".cxm-home", mode);
    await lesson.tap();
    await page.waitForURL(base + row.lessonPath);
    await calm(true);
  };

  try {
    await open("light");
    await selected("Sistem");
    await theme("light");
    await page.emulateMedia({ colorScheme: "dark" });
    await theme("dark");
    await appearance("Açık").tap();
    await theme("light");
    await selected("Açık");
    await motion().selectOption("full");
    await calm(false);
    assert.equal(await vibration().isChecked(), true);
    await tab("/deneme-sinavlari");
    await page.waitForFunction(() => window.__prefsProbe.taps.includes("selectionEnd"));
    result.control = await metrics();
    assert.deepEqual(result.control.taps, ["selectionStart", "selectionChanged", "selectionEnd"]);
    assert.equal(result.control.views.length, 1);

    await settings();
    await selected("Açık");
    await vibration().tap();
    assert.equal(await vibration().isChecked(), false);
    await motion().selectOption("light");
    await calm(true);
    await screen("preferences", "#gorunum", "light");
    await open("dark");
    await selected("Açık");
    await theme("light");
    await calm(true);
    assert.equal(await motion().inputValue(), "light");
    assert.equal(await vibration().isChecked(), false);
    await exam("", "light");
    await page.getByText("Payda, bütünün").first().waitFor();
    await screen("lesson", ".als-live", "light");
    await page.locator('.lw-look-btn[title="Defter"]').tap();
    const paper = '.als-live[data-gorunum="defter"]';
    await screen("paper", paper, "light");
    await page.getByRole("button", { name: /Devam et/ }).first().tap();
    await page.getByText("Sekiz eş dilimden").first().waitFor();
    await screen("example", paper, "light");
    result.light = await metrics();

    await settings();
    await selected("Açık");
    await appearance("Koyu").tap();
    await theme("dark");
    await motion().selectOption("auto");
    await calm(false);
    await open("light", true);
    await selected("Koyu");
    await theme("dark");
    assert.equal(await vibration().isChecked(), false);
    assert.equal(await motion().inputValue(), "auto");
    await calm(true);
    await exam("low-", "dark");
    await screen("reopen", paper, "dark");
    result.low = await metrics();

    await settings();
    await selected("Koyu");
    await appearance("Sistem").tap();
    await theme("light");
    await motion().selectOption("full");
    await calm(false);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await theme("dark");
    await calm(true);
    await tab("/deneme-sinavlari");
    await screen("system", "main", "dark");
    result.system = await metrics();
    await open("light");
    await selected("Sistem");
    await theme("light");
    await page.emulateMedia({ colorScheme: "dark" });
    await theme("dark");
    assert.equal(await vibration().isChecked(), false);
    console.log("MEASURE", JSON.stringify(result));
    assert.deepEqual(errors, []);
    for (const sample of [result.light, result.low, result.system])
      assert.deepEqual(sample, { taps: [], views: [], steps: [] });
  } finally {
    await ctx?.close();
  }
}
