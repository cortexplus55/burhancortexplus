// Proje kökünden: node --test tests/local/offline-reader-browser.mjs
// Playwright Chromium veya CHROME_BIN ile belirtilen yerel tarayıcı gerekir.
// Okuyucu, paket indiricisi, şifreleme ve ses çözücüsü çalışır. Telefonun
// dosya sistemi, ağ türü ve sunucu yanıtları yereldir. Dışarı istek çıkmaz.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import ts from "typescript";

const read = file => readFileSync(new URL("../../" + file, import.meta.url));
const origin = "https://offline.test";
const ticket = n => "v1." + String(n).repeat(80);

const html = `<!doctype html>
<html lang="tr">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/mobile/www/offline-study.css">
<script type="importmap">{"imports":{"@capacitor/network":"/network.js"}}</script>
<script type="module">
  import { openOfflineStudy, bindOfflineOwner, syncOfflineProgress, STORAGE_KEY, clearOfflineStudy }
    from "/mobile/www/offline-study.js";
  import { downloadDaily } from "/src/lib/platform/offline-daily.js";

  const store = new Map(), files = new Map();
  window.fixture = { store, files, syncOfflineProgress, clearOfflineStudy, access: "cellular" };
  window.Capacitor = {
    async nativePromise(plugin, method, input) {
      if (plugin === "Filesystem") {
        if (method === "writeFile") files.set(input.path, input.data);
        if (method === "deleteFile") files.delete(input.path);
        return { data: files.get(input.path) };
      }
      if (method === "set") store.set(input.key, input.value);
      if (method === "remove") store.delete(input.key);
      return { value: store.get(input.key) ?? null };
    }
  };
  await bindOfflineOwner("student-fixture");
  window.fixture.owner = store.get(STORAGE_KEY + ".owner");
  openOfflineStudy({ prepare: downloadDaily });
</script>
<body></body></html>`;

const network = `export const Network = {
  getStatus: async () => ({ connected: navigator.onLine, connectionType: window.fixture.access }),
  addListener: async () => ({ remove: async () => undefined }),
};`;

// TypeScript türlerini kaldır. Uygulamanın ESM bağımlılıklarını Chromium yükler.
function assets() {
  const downloader = ts.transpileModule(read("src/lib/platform/offline-daily.ts").toString(), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const roster = JSON.parse(read("public/ornek/ogretmen-ornekleri.json").toString());
  const paths = new Map([
    ["/", ["text/html", html]],
    ["/network.js", ["text/javascript", network]],
    ["/src/lib/platform/offline-daily.js", ["text/javascript", downloader]],
    ["/mobile/www/offline-study.js", ["text/javascript", read("mobile/www/offline-study.js")]],
    ["/mobile/www/offline-study.css", ["text/css", read("mobile/www/offline-study.css")]],
  ]);
  const entries = [
    { kind: "lesson", title: "Mitoz", lines: ["Mitozda bir hücre ikiye bölünür."], ticket: ticket(1) },
    { kind: "summary", title: "Mitoz", lines: ["Kromozom sayısı korunur."], ticket: ticket(2) },
    { kind: "cards", title: "Mitoz", cards: [{ front: "Kaç hücre oluşur?", back: "İki hücre" }], ticket: ticket(3) },
  ];
  const lines = [], tracks = [];
  for (const id of ["bilge", "duru"]) {
    const voice = roster.find(item => item.id === id);
    const clip = read("public/ornek/ogretmen-" + id + ".mp3");
    assert.equal(clip.length, voice.bytes);
    paths.set("/" + id + ".mp3", ["audio/mpeg", clip]);
    tracks.push(origin + "/" + id + ".mp3");
    lines.push(voice.text);
  }
  entries.push({ kind: "podcast", title: "Mitoz", lines, tracks, ticket: ticket(4) });
  return { paths, entries, lines };
}

test("6.7 · çevrimdışı ders, özet, ses ve kart, iki bağlantı dönüşünde tek ilerleme", { timeout: 90000 }, async t => {
  const { paths, entries, lines } = assets();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  try {
    const context = await browser.newContext({
      isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 }, serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const sent = [], fetched = [], errors = [];
    let owner;
    page.on("pageerror", error => errors.push(error.message));
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) {
        errors.push("Beklenmeyen dış istek");
        return route.abort();
      }
      if (url.pathname === "/api/learning/offline-study") {
        if (request.method() === "POST") {
          sent.push(request.postDataJSON());
          return route.fulfill({ json: { synced: true } });
        }
        fetched.push("bundle");
        return route.fulfill({ json: { owner, today: true, missingAudio: false, entries } });
      }
      const asset = paths.get(url.pathname);
      if (!asset) {
        if (url.pathname !== "/favicon.ico") errors.push("Beklenmeyen istek " + url.pathname);
        return route.abort();
      }
      if (asset[0] === "audio/mpeg") fetched.push(url.pathname);
      return route.fulfill({ contentType: asset[0], body: asset[1] });
    });

    const click = name => page.getByRole("button", { name, exact: true }).click();
    await page.goto(origin);
    await page.waitForFunction(() => Boolean(window.fixture?.owner));
    owner = await page.evaluate(() => window.fixture.owner);
    await click("Wi-Fi ile günlük paket");
    assert.deepEqual(fetched, []);
    await page.getByLabel("Paketin saklama sınırı").selectOption("4");
    await page.getByLabel("Yeni çevrimdışı parola").fill("sadece-test-1234");
    await page.getByLabel("Parolayı tekrarla").fill("sadece-test-1234");
    await click("İzin ver ve indir");
    await page.getByText(/Wi-Fi bağlantısı gerekli/).waitFor();
    assert.deepEqual(fetched, []);
    await page.evaluate(() => { window.fixture.access = "wifi"; });
    await click("İzin ver ve indir");
    await page.getByText("Günlük paket hazır.", { exact: true }).waitFor();
    assert.deepEqual(fetched, ["bundle", "/bilge.mp3", "/duru.mp3"]);
    const stored = await page.evaluate(() => {
      const { store, files } = window.fixture;
      const value = JSON.stringify([...store, ...files]);
      return {
        bytes: new TextEncoder().encode(value).length,
        plain: /Mitozda bir hücre|sadece-test-1234|student-fixture|bilge\.mp3|duru\.mp3/i.test(value),
      };
    });
    assert.equal(stored.plain, false);
    assert.ok(stored.bytes > 0 && stored.bytes < 4 * 1024 * 1024);
    t.diagnostic("İzin ve Wi-Fi sonrasında ayrılan 4 MB içinde " + stored.bytes + " bayt kaydedildi.");

    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    for (const [name, text] of [["Ders", entries[0].lines[0]], ["Özet", entries[1].lines[0]]]) {
      await click(name + " · Mitoz");
      await page.getByText(text, { exact: true }).waitFor();
      await click("Kayıtlarıma dön");
    }
    await click("Podcast · Mitoz");
    await page.getByLabel("Dinleme hızı").selectOption("1.5");
    await page.locator("audio").evaluate(async player => {
      const audio = new AudioContext();
      const meter = audio.createAnalyser();
      audio.createMediaElementSource(player).connect(meter);
      meter.connect(audio.destination);
      window.fixture.meter = meter;
      await audio.resume();
      await player.play();
    });

    // Yalnızca metin veya bir blob adresi yeterli olmaz. Her iki kaydın
    // zamanının ilerlemesini ve ses çözücüsünden örnek çıkmasını bekle.
    for (const [index, line] of lines.entries()) {
      if (index) await click("Sonraki");
      await page.waitForFunction(expected => {
        const player = document.querySelector("audio");
        const selected = document.querySelector('li[aria-current="step"]');
        if (navigator.onLine || selected?.textContent !== expected || player.paused ||
            player.currentTime < 0.35 || player.playbackRate !== 1.5) return false;
        const { meter } = window.fixture;
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        return samples.some(value => Math.abs(value) > 0.002);
      }, line);
      t.diagnostic((index ? "Duru" : "Bilge") + " kaydında 1,5× hızda çevrimdışı ses ölçüldü.");
    }
    await page.evaluate(() => window.fixture.meter.context.close());
    await click("Kayıtlarıma dön");
    await click("1 kart · Mitoz");
    await click("Kaç hücre oluşur?");
    await page.getByText("İki hücre", { exact: true }).waitFor();
    await click("Bitir");
    await page.waitForFunction(expected => [...window.fixture.store.entries()].some(
      ([key, value]) => key.endsWith(".queue") && value === JSON.stringify([expected]),
    ), ticket(3));
    assert.deepEqual(sent, []);

    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await page.evaluate(() => Promise.all([window.fixture.syncOfflineProgress(), window.fixture.syncOfflineProgress()]));
    assert.deepEqual(sent, [{ ticket: ticket(3) }]);
    await page.evaluate(() => window.fixture.clearOfflineStudy());
    assert.equal(await page.evaluate(() => window.fixture.files.size + window.fixture.store.size), 0);
    assert.deepEqual(errors, []);
    t.diagnostic("İki eşitleme tek kart kaydı gönderdi. Yerel bilgiler temizlendi.");
  } finally {
    await browser.close();
  }
});
