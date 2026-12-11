#!/usr/bin/env node
/**
 * Mağaza görselleri (L-7, 11 Aralık 2026). Örnek ekranlardan (`/e2e/*`, E2E_FIXTURE=1 ile çalışan yerel sunucu)
 * sekiz kare üretir; ağ isteği ve model çağrısı yok. Her kare tek cümlelik başlık + uygulamanın kendi ekranı.
 *
 * Ölçüler mağazaların kendi yardım sayfalarından (11 Aralık 2026'da doğrulandı):
 * - App Store Connect "Screenshot specifications": iPhone, Dynamic Island büyük ekran 1320×2868 (dikey); Face ID büyük
 *   ekran 1284×2778 (ilki verilmezse zorunlu). Görselde saydamlık (alfa kanalı) olamaz: çıktı JPEG.
 * - Google Play "Add preview assets": telefon ekran görüntüsü 2–8 adet, PNG ya da JPEG, her kenar 320–3.840 px, 9:16;
 *   öneriler için en az 1080×1920. Öne çıkan görsel 1024×500, JPEG ya da saydamlıksız PNG.
 *
 * Çıktı depoya girmez (`store-assets/`, .gitignore). Kullanım:
 *   E2E_FIXTURE=1 NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… npx next start -p 3005
 *   node scripts/magaza-gorselleri.mjs [--base=http://127.0.0.1:3005] [--out=store-assets] [--video] [--only=ios-6.9]
 *     [--chromium=/yüklü/chromium]
 * `--video`: 20–30 sn'lik önizleme videosunun ham çekimleri (her sahne ayrı .webm, `store-assets/video/`); kurgu
 * `docs/delivery/MAGAZA-METINLERI.md` bölüm 7'deki senaryoya göre elle yapılır.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Sekiz kare: iş emrindeki sıra. Başlıklar tek cümle; her söz bugün çalışan özellikten. */
export const STORE_FRAMES = [
  { id: "01-ana-ekran", path: "/e2e/ana-ekran?mobil=1&hazirlik=1", title: "Sınavına kalan gün ve sıradaki adımın tek ekranda" },
  { id: "02-ders", path: "/e2e/canli-defter", title: "Canlı Defter: dersin kelime kelime yazılır", action: "lesson" },
  { id: "03-test-koc", path: "/e2e/egitmene-sor", title: "Takıldığın soruda öğretmenine sor", action: "coach" },
  { id: "04-sesli-gorusme", path: "/e2e/sesli-gorusme?baslat=0", title: "Sesli öğretmen (Beta): konuşarak çalış", action: "voice" },
  { id: "05-soru-coz", path: "/e2e/ic-ekran?ekran=cozum", title: "Sorunun fotoğrafını çek, çözüm adım adım gelsin" },
  { id: "06-calisma-yolu", path: "/e2e/hazirlik-sekmeler", title: "Notundan gün gün çalışma yolu" },
  { id: "07-podcast", path: "/e2e/podcast-oynatici?ekran=vitrin", title: "Konunu iki sesli podcast olarak dinle" },
  { id: "08-sinav-sabahi", path: "/e2e/sinav-sabahi?ekran=vitrin", title: "Sınav sabahı tekrarın tek sayfada" },
];

/** Çıktı ölçüleri (piksel) ve uygulama ekranının çekildiği telefon görünümü. */
export const STORE_SIZES = [
  { id: "ios-6.9", width: 1320, height: 2868, platform: "ios", device: { width: 440, height: 956, scale: 3 } },
  { id: "ios-6.5", width: 1284, height: 2778, platform: "ios", device: { width: 428, height: 926, scale: 3 } },
  { id: "android", width: 1080, height: 1920, platform: "android", device: { width: 412, height: 732, scale: 2.625 } },
];

export const FEATURE_GRAPHIC = { width: 1024, height: 500 };
export const FEATURE_TITLE = "Cortex Plus";
export const FEATURE_SUBTITLE = "Notundan kişisel çalışma yolu";

const RIBBON = "linear-gradient(90deg,#FFA45C,#F0508A 30%,#8B5CF6 55%,#3B82F6 78%,#22D3EE)";

function arg(name, fallback) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  return process.argv.includes(`--${name}`) ? true : fallback;
}

function userAgent(platform) {
  return platform === "ios"
    ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)"
    : "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
}

/** İlk açılış akışının yazı tipi (depoda, `next/font/local`): başlık uygulamanın yazısıyla aynı. */
function fontFace() {
  const dir = path.join(ROOT, "src/components/native/first-run/fonts");
  const faces = [];
  for (const [file, weight] of [
    ["jakarta-latin-ext.woff2", "200 800"],
    ["jakarta-latin.woff2", "200 800"],
  ]) {
    const full = path.join(dir, file);
    if (existsSync(full)) {
      faces.push(
        `@font-face{font-family:"CxStore";font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(full).toString("base64")}) format("woff2");}`,
      );
    }
  }
  return faces.join("");
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
}

/** Kare: üstte başlık ve kurdele çizgi, altında telefon ekranı (köşeleri yuvarlak), zemin nötr siyah. */
function frameHtml(size, title, screenshotBase64) {
  const scale = size.width / 440;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFace()}
  html,body{margin:0;width:${size.width}px;height:${size.height}px;background:#050506;overflow:hidden}
  .wrap{box-sizing:border-box;height:100%;padding:${Math.round(64 * scale)}px ${Math.round(28 * scale)}px 0;display:flex;flex-direction:column;align-items:center}
  h1{margin:0;font:700 ${Math.round(30 * scale)}px/1.18 "CxStore",system-ui,sans-serif;color:#fff;text-align:center;letter-spacing:-0.01em;max-width:92%}
  .line{width:${Math.round(56 * scale)}px;height:${Math.max(3, Math.round(4 * scale))}px;border-radius:99px;background:${RIBBON};margin:${Math.round(18 * scale)}px 0 ${Math.round(28 * scale)}px}
  .shot{flex:1;min-height:0;width:100%;display:flex;justify-content:center;align-items:flex-start}
  img{max-width:86%;max-height:100%;border-radius:${Math.round(34 * scale)}px ${Math.round(34 * scale)}px 0 0;box-shadow:0 0 0 ${Math.max(2, Math.round(2 * scale))}px #1d1d22}
  </style></head><body><div class="wrap"><h1>${escapeHtml(title)}</h1><div class="line"></div>
  <div class="shot"><img src="data:image/png;base64,${screenshotBase64}" alt=""></div></div></body></html>`;
}

function featureHtml() {
  const logo = readFileSync(path.join(ROOT, "public/logo-mark-trim.png")).toString("base64");
  const { width, height } = FEATURE_GRAPHIC;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFace()}
  html,body{margin:0;width:${width}px;height:${height}px;background:#050506;overflow:hidden}
  .wrap{height:100%;display:flex;align-items:center;gap:44px;padding:0 72px;box-sizing:border-box}
  img{height:150px}
  h1{margin:0;font:700 64px/1.05 "CxStore",system-ui,sans-serif;color:#fff;letter-spacing:-0.02em}
  p{margin:14px 0 0;font:700 30px/1.2 "CxStore",system-ui,sans-serif;color:#cbd5e1}
  .line{width:96px;height:5px;border-radius:99px;background:${RIBBON};margin-top:22px}
  </style></head><body><div class="wrap"><img src="data:image/png;base64,${logo}" alt="">
  <div><h1>${escapeHtml(FEATURE_TITLE)}</h1><p>${escapeHtml(FEATURE_SUBTITLE)}</p><div class="line"></div></div></div></body></html>`;
}

/** Sesli görüşme karesi: mikrofon sessiz bir osilatör, uçlar burada karşılanır (OpenAI ve veritabanı yok). */
const FAKE_MIC_INIT = () => {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        const context = new AudioContext();
        if (context.state === "suspended") void context.resume().catch(() => undefined);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        gain.gain.value = 0;
        const destination = context.createMediaStreamDestination();
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start();
        return destination.stream;
      },
    },
  });
};

function silentWavBase64(ms) {
  const rate = 8000;
  const samples = Math.max(1, Math.round((rate * ms) / 1000));
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(samples * 2, 40);
  return buffer.toString("base64");
}

const VOICE_GREETING = "Merhaba! Bugün hangi konuya birlikte bakalım?";

async function prepareContext(context, frame) {
  if (frame.action !== "voice") return;
  await context.addInitScript(FAKE_MIC_INIT);
  await context.route("**/api/e2e/realtime-session/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/end")) return route.fulfill({ json: { ok: true, saved: true } });
    if (url.endsWith("/connected")) {
      return route.fulfill({ json: { ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true } });
    }
    if (url.endsWith("/tick")) return route.fulfill({ json: { ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true } });
    if (url.endsWith("/turn")) {
      const events = [
        { t: "sentence", index: 0, text: VOICE_GREETING },
        { t: "audio", index: 0, audio: silentWavBase64(8000), mime: "audio/wav" },
        { t: "done", text: VOICE_GREETING },
      ];
      return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events.map((event) => JSON.stringify(event)).join("\n") + "\n" });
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
}

async function prepareScreen(page, frame) {
  if (frame.action === "lesson") {
    const start = page.getByRole("button", { name: "Derse başla" });
    if (await start.count()) {
      await start.click();
      await page.waitForTimeout(2500);
    }
  }
  if (frame.action === "voice") {
    await page.getByRole("button", { name: "Konuşmaya başla" }).click();
    await page.getByRole("dialog", { name: "Sesli görüşme" }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(2500);
  }
  if (frame.action === "coach") {
    const button = page.getByRole("button", { name: "Eğitmene Sor" }).first();
    if (await button.count()) {
      await button.click();
      await page.waitForTimeout(400);
      // Öğretmenin cevabı da karede olsun: örnek ekranın eğitmen ucu sahte (ağ yok).
      const ask = page.getByRole("button", { name: "Bilmiyorum, sen anlat" }).first();
      if (await ask.count()) {
        await ask.click();
        await page.waitForTimeout(1800);
      }
    }
  }
}

async function captureScreen(browser, base, frame, size) {
  const context = await browser.newContext({
    viewport: { width: size.device.width, height: size.device.height },
    deviceScaleFactor: size.device.scale,
    isMobile: true,
    hasTouch: true,
    userAgent: userAgent(size.platform),
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  // Uygulamada çerez bandı çizilmez; tarayıcıdaki ilk açılış akışı ve kayıt yönlendirmesi örnek ekranlarda yok.
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("cp.native.first-run.v2", "1");
      window.localStorage.setItem("cp.native.onboarding.done", "1");
    } catch {
      /* depolama yoksa da ekran çizilir */
    }
  });
  await prepareContext(context, frame);
  const page = await context.newPage();
  const external = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && url.protocol.startsWith("http")) external.push(url.hostname);
  });
  await page.goto(`${base}${frame.path}`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await prepareScreen(page, frame);
  await page.waitForTimeout(500);
  const shot = await page.screenshot({ type: "png" });
  await context.close();
  return { shot, external };
}

async function main() {
  const base = String(arg("base", "http://127.0.0.1:3005")).replace(/\/$/, "");
  const out = path.resolve(ROOT, String(arg("out", "store-assets")));
  const only = arg("only", null);
  const video = arg("video", false) === true;
  const { chromium } = await import("@playwright/test");
  // Yüklü tarayıcı farklı yerdeyse: --chromium=/yol/chromium (ya da PLAYWRIGHT_CHROMIUM_PATH).
  const executablePath = arg("chromium", process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined);
  const browser = await chromium.launch(typeof executablePath === "string" ? { executablePath } : {});
  const sizes = STORE_SIZES.filter((size) => !only || size.id === only);
  const report = [];
  try {
    for (const size of sizes) {
      const dir = path.join(out, size.id);
      mkdirSync(dir, { recursive: true });
      for (const frame of STORE_FRAMES) {
        const { shot, external } = await captureScreen(browser, base, frame, size);
        const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
        await page.setContent(frameHtml(size, frame.title, shot.toString("base64")), { waitUntil: "load" });
        const file = path.join(dir, `${frame.id}.jpg`);
        writeFileSync(file, await page.screenshot({ type: "jpeg", quality: 92 }));
        await page.close();
        report.push({ size: size.id, frame: frame.id, file: path.relative(ROOT, file), external: [...new Set(external)] });
        console.log(`${size.id} ${frame.id} → ${path.relative(ROOT, file)}${external.length ? ` (dış istek: ${[...new Set(external)].join(", ")})` : ""}`);
      }
    }
    if (!only) {
      const page = await browser.newPage({ viewport: FEATURE_GRAPHIC, deviceScaleFactor: 1 });
      await page.setContent(featureHtml(), { waitUntil: "load" });
      const file = path.join(out, "play-one-cikan-1024x500.jpg");
      writeFileSync(file, await page.screenshot({ type: "jpeg", quality: 92 }));
      await page.close();
      console.log(`öne çıkan görsel → ${path.relative(ROOT, file)}`);
    }
    if (video) {
      const dir = path.join(out, "video");
      mkdirSync(dir, { recursive: true });
      for (const frame of STORE_FRAMES) {
        const context = await browser.newContext({
          viewport: { width: 393, height: 852 },
          deviceScaleFactor: 3,
          isMobile: true,
          hasTouch: true,
          userAgent: userAgent("ios"),
          colorScheme: "dark",
          recordVideo: { dir, size: { width: 786, height: 1704 } },
        });
        await prepareContext(context, frame);
        const page = await context.newPage();
        await page.goto(`${base}${frame.path}`, { waitUntil: "networkidle" });
        await prepareScreen(page, frame);
        await page.waitForTimeout(3500);
        await page.mouse.wheel(0, 500);
        await page.waitForTimeout(1500);
        const recording = page.video();
        await context.close();
        if (recording) {
          await recording.saveAs(path.join(dir, `${frame.id}.webm`));
          // Playwright kaydı önce kendi adıyla (page@….webm) yazar; adlandırılmış kopya kalsın, geçici dosya silinsin.
          await recording.delete();
        }
        console.log(`video ${frame.id}`);
      }
    }
  } finally {
    await browser.close();
  }
  writeFileSync(path.join(out, "rapor.json"), JSON.stringify(report, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
