import { expect, test, type Page } from "@playwright/test";
import { answerEvents, fakeMicInit, handsFreePreference, greetingEvents, ndjson, parseTurn, speak, type TurnInfo } from "./voice-fake";

/*
  Öğretmen v3 (21 Kasım 2026): sohbetin içindeki canlı sesli ders. Fikstür `/e2e/ana-ekran?ogretmen=v2&durum=karsilama`
  (veritabanısız); "Konuş" sohbetin kendi ses çubuğunu açar. 4 Aralık 2026'dan beri yazı tabanlı ses motoru: mikrofon
  sahte bir osilatör (`speak` tonu açar), tarayıcıdaki gerçek VAD sözü yakalar ve tur ucuna gönderir; uçlar `page.route`
  ile karşılanır: OpenAI'ye ve veritabanına istek yok. 390 ve 1280 px'te: öğretmenin selamı, öğrencinin sözü, öğretmenin
  sözü ve tahta kartı sohbet akışına canlı düşer, çubuk yazma kapsülünün yerinde ve ekranın içinde, yana taşma yok;
  "Dersi bitir" konuşmayı kaydeder, çubuk kalkar, kapsül geri gelir ve konuşma sohbetin mesajı olarak kalır.
*/

const GREETING = "Merhaba! Ne sormak istersin?";
const HEARD = "Hücre zarı ne işe yarar?";
const ANSWER = "Hücreye giren ve çıkan maddeleri seçer.";
const CARD = { kind: "concept", title: "Seçici geçirgenlik", body: "Zar her maddeyi geçirmez." };

async function setup(page: Page) {
  const ended: unknown[] = [];
  const turns: TurnInfo[] = [];
  await page.addInitScript(handsFreePreference);
  await page.addInitScript(fakeMicInit);
  await page.route("**/api/tutor/realtime-session**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/end")) {
      ended.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true, conversationId: "conv-e2e", seconds: 12, chargedMinutes: 1, saved: true } });
    }
    // Merkezi Kredi (3 Aralık 2026): ilk dakika oturum hazır olunca (/connected) düşer.
    if (url.endsWith("/connected")) return route.fulfill({ json: { ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true } });
    if (url.endsWith("/tick")) return route.fulfill({ json: { ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true } });
    if (url.endsWith("/turn")) {
      const turn = parseTurn(route);
      turns.push(turn);
      return route.fulfill(ndjson(turn.kind === "greeting" ? greetingEvents(GREETING) : answerEvents(HEARD, ANSWER, CARD)));
    }
    return route.fulfill({
      json: {
        ok: true,
        sessionId: "00000000-0000-4000-8000-0000000000bb",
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
  return Object.assign(ended, { turns });
}

for (const width of [390, 1280]) {
  test(`sohbetin içinde sesli ders ${width} px: söz ve kart akışa düşer, bitince mesaj olur`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    const ended = await setup(page);
    // 27 Kasım 2026: canlı ses yalnız ücretli planlarda (Sınav Haftası, Plus, Sigma); fikstürde Plus hesabı. Plus
    // kabuğunda tek seferlik "Seri" karşılaması (`GamificationGate`) ekranı kaplayıp "Konuş"a tıklamayı kesiyordu (CI):
    // karşılaması görülmüş tarayıcıyla başlanır (`donusum.spec.ts` ile aynı yol).
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("cortex-gamification-v1", "1");
      } catch {
        /* depolama kapalıysa pencere zaten test edilen şey değil */
      }
    });
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
    await page.getByRole("button", { name: "Konuş" }).click();
    const preview = page.getByRole("dialog", { name: "Sesli öğretmen" });
    await expect(preview.getByText("Mikrofon kapalı")).toBeVisible();
    expect(ended.turns.length).toBe(0);
    await preview.getByRole("button", { name: "Konuşmaya başla" }).click();
    if (width < 768) {
      // T-3 (11 Aralık 2026): telefonda görüşme tam ekran açılır; "Sohbete küçült" ekranı kapatır, görüşme sürer.
      const call = page.getByRole("dialog", { name: "Sesli görüşme" });
      await expect(call).toBeVisible();
      await call.getByRole("button", { name: "Sohbete küçült" }).click();
      await expect(call).toHaveCount(0);
    }

    const bar = page.locator("section.cx-rv");
    await expect(bar).toHaveCount(1);
    await expect(page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...")).toHaveCount(0);
    await expect.poll(() => ended.turns[0]?.kind).toBe("greeting");
    await expect(page.locator(".cx-v3-turn--voice").first()).toContainText(GREETING);
    await expect(bar).toHaveAttribute("data-status", "listening");

    expect(await speak(page, 700)).toBe(true);
    await expect.poll(() => ended.turns.length, { timeout: 10_000 }).toBe(2);
    expect(ended.turns[1]).toMatchObject({ kind: "speech", audioParts: 1 });

    await expect(page.locator(".cx-v3-turn--student").last()).toHaveText(HEARD);
    await expect(page.locator(".cx-v3-turn--voice").last()).toContainText(ANSWER);
    await expect(page.locator(".cx-v3-turn--board .cx-rv-card[data-kind='concept']")).toBeVisible();
    // Karşılama, söz gelince kalkar.
    await expect(page.getByText("Selam", { exact: false }).first()).toBeHidden();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await bar.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) + 1);

    await expect(bar).toHaveAttribute("data-status", "listening");
    await page.getByRole("button", { name: "Dersi bitir" }).click();

    await expect(bar).toHaveCount(0);
    await expect(page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...")).toBeVisible();
    await expect(page.locator(".cx-v3-turn--voice")).toHaveCount(0);
    await expect(page.locator(".cx-v3-turn--teacher").last()).toContainText(ANSWER);
    await expect(page.locator(".cx-v3-turn--teacher").last()).toContainText("Seçici geçirgenlik");
    // Görüşme sonu kısayolları (4 Aralık 2026): tıklanana kadar 0 Kredi; stüdyoyu konuşma kaynağıyla açar.
    const recap = page.locator("[data-voice-recap]");
    await expect(recap.getByRole("link", { name: "Bu konuşmadan Kartlar üret · 3 Kredi" })).toHaveAttribute(
      "href",
      /^\/studio\/flashcard\?sohbet=.+&baslat=1$/,
    );
    await expect(recap.getByRole("link", { name: "Konu Testi çıkar · 4 Kredi" })).toHaveAttribute(
      "href",
      /^\/studio\/quiz\?sohbet=.+&baslat=1$/,
    );
    for (const link of await recap.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(ended[0]).toMatchObject({
      reason: "user",
      turns: [
        { role: "assistant", text: GREETING },
        { role: "user", text: HEARD },
        { role: "assistant", text: ANSWER },
      ],
      cards: [{ kind: "concept", title: "Seçici geçirgenlik" }],
    });
  });
}

/*
  Merkezi Kredi (3 Aralık 2026, Burhan): paket kilidi yok; ücretsiz hesapta da "Konuş" sesli dersi açar. Bakiye bir
  dakikaya (15 Kredi) yetmiyorsa uç 402 `INSUFFICIENT_CREDITS` verir (kredi düşmez), çubuk kredi davetini gösterir; Plus
  dili yok. (27 Kasım'ın "ücretsizde Plus penceresi, uca gidilmez" kuralı bilerek değişti.)
*/
for (const width of [390, 1280]) {
  test(`ücretsiz hesap ${width} px: Konuş sesli dersi açar; kredi yetmezse kredi daveti`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    let sessionRequests = 0;
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("cortex-gamification-v1", "1");
      } catch {
        /* depolama kapalıysa pencere zaten test edilen şey değil */
      }
      (window as unknown as { __mic: number }).__mic = 0;
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            (window as unknown as { __mic: number }).__mic += 1;
            return new AudioContext().createMediaStreamDestination().stream;
          },
        },
      });
    });
    await page.route("**/api/tutor/realtime-session**", (route) => {
      sessionRequests += 1;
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
    });
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama");
    const talk = page.getByRole("button", { name: "Konuş" });
    await expect(talk).toBeVisible();
    await talk.click();
    const preview = page.getByRole("dialog", { name: "Sesli öğretmen" });
    await expect(preview.getByText("Görüşme ücreti")).toBeVisible();
    expect(sessionRequests).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __mic: number }).__mic)).toBe(0);
    await preview.getByRole("button", { name: "Konuşmaya başla" }).click();
    await expect(page.locator("section.cx-rv")).toHaveCount(1);
    await expect(page.getByText("Sesli ders için kredin yetmiyor")).toBeVisible();
    await expect(page.getByText(/Canlı sesli öğretmen Plus'ta\./)).toHaveCount(0);
    expect(sessionRequests).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __mic: number }).__mic)).toBe(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

// Üyelik yan istekleri bu dört komutun parçası değil. Kart, konuşma ve podcast
// istekleri kendi senaryosunda ayrıca sayılır ve içeriklerine bakılır.
async function offlineStudent(page: Page) {
  await page.route(/\/api\/(?:rozetler|streak|teacher\/character|credits\/wallet)(?:[/?].*)?$/, route =>
    route.fulfill({ status: 401, json: { code: "AUTH_REQUIRED" } }));
}

test("Öğretmen v3 · yazılı kart isteği tek işlemle sohbet içinde oynanır @public", async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
  const message = "Fotosentez konusunda 5 tane doğru yanlış kartı oluştur";
  const requests: unknown[] = [];
  let chatCalls = 0;
  await page.route("**/api/ai/chat**", (route) => {
    chatCalls++;
    return route.fulfill({ status: 409, json: { code: "unexpected_chat" } });
  });
  await page.route("**/api/tutor/study-deck", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {
      kind: "true_false",
      topic: "Fotosentez",
      credits: 3,
      setId: "00000000-0000-4000-8000-0000000000de",
      cards: [
        { front: "Klorofil ışığı soğurur.", correct: true, back: "Işık enerjisi klorofil tarafından yakalanır." },
        { front: "Kökler ışık üretir.", correct: false, back: "Kökler topraktan su alır." },
        { front: "Su fotosentezde kullanılır.", correct: true, back: "Su elektron kaynağıdır." },
        { front: "Bitkiler solunum yapmaz.", correct: false, back: "Bitkiler de solunum yapar." },
        { front: "Karbondioksit karbon kaynağıdır.", correct: true, back: "Karbon, organik moleküllere katılır." },
      ],
    } });
  });

  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  await page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...").fill(message);
  await expect(page.getByText("5 kartlık set · 3 Kredi")).toBeVisible();
  await page.getByRole("button", { name: "Gönder", exact: true }).click();
  const offer = page.getByRole("group", { name: "Kart üretimi onayı" });
  await expect(offer).toContainText("Fotosentez");
  expect(requests).toHaveLength(0);
  expect(chatCalls).toBe(0);
  await offer.getByRole("button", { name: /5 doğru yanlış sorusu hazırla/ }).click();
  const deck = page.getByRole("region", { name: "Doğru / Yanlış" });
  await expect(deck).toContainText("Klorofil ışığı soğurur.");
  await expect(deck).toContainText("3 Kredi");
  await expect(deck).not.toContainText("Işık enerjisi klorofil");
  await expect(deck).not.toContainText("Kökler ışık üretir.");
  await deck.getByRole("button", { name: "Doğru", exact: true }).click();
  await expect(deck).toContainText("Işık enerjisi klorofil");
  await deck.getByRole("button", { name: "Sonraki kart" }).click();
  await expect(deck).toContainText("Kart 2 / 5");
  await deck.getByRole("button", { name: "Yanlış", exact: true }).click();
  await expect(deck).toContainText("Doğru bildin");
  expect(await deck.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await deck.getByRole("button", { name: "Kartları kapat" }).click();
  await expect(deck).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ operationId: expect.any(String), message, history: expect.any(Array), approvedCredits: 3 });
  expect(chatCalls).toBe(0);
});

test("Bilge · sesli komuttan beş karta, yeni soruyla tahtaya ve aynı karta geri @public", async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await setup(page);
  await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
  const task = "Doğru yanlış olarak bu konudan bana 5 tane kart oluştur.";
  const message = "Daha basit anlat ve " + task;
  const history = [{ role: "user", text: HEARD }, { role: "assistant", text: ANSWER }];
  const requests: unknown[] = [];
  let operationId = "";
  let speech = 0;
  // route.fulfill tek parça döner. Yalnız işaretli turu ikiye bölüp ikinci
  // parçayı tarayıcı açıklamanın WAV kaydını gerçekten çalana kadar tut.
  await page.addInitScript(() => {
    const fetchTurn = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await fetchTurn(input, init);
      if (!response.headers.has("x-test-explanation")) return response;
      const body = await response.text();
      const split = body.indexOf('{"t":"deck_request"');
      if (split < 1) throw new Error("Açıklamadan sonra teklif bekleniyordu");
      const bytes = new TextEncoder();
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this instanceof HTMLAudioElement && this.src.startsWith("blob:")) {
          HTMLMediaElement.prototype.play = play;
          this.addEventListener("playing", () => {
            document.documentElement.dataset.explanationPlaying = "yes";
          }, { once: true });
        }
        return play.call(this);
      };
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.encode(body.slice(0, split)));
          window.addEventListener("test:send-deck", () => {
            controller.enqueue(bytes.encode(body.slice(split)));
            controller.close();
          }, { once: true });
        },
      }), { headers: { "Content-Type": "application/x-ndjson" } });
    };
  });
  await page.route("**/api/tutor/realtime-session/turn", async (route) => {
    if (parseTurn(route).kind === "greeting") return route.fulfill(ndjson(greetingEvents(GREETING)));
    speech++;
    if (speech === 1) return route.fulfill(ndjson(answerEvents(HEARD, ANSWER)));
    if (speech > 2) return route.fulfill(ndjson(answerEvents("Su zardan nasıl geçer?", "Su osmozla geçebilir.")));
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    operationId = body.match(/name="deckOperationId"\r\n\r\n([\da-f-]+)/i)?.[1] ?? "";
    const events = answerEvents(message, "Zarı bazı maddeleri geçiren bir kapı gibi düşün.");
    events.splice(-1, 0, { t: "deck_request", request: { operationId, message, history } });
    return route.fulfill({ ...ndjson(events), headers: { "x-test-explanation": "1" } });
  });
  await page.route("**/api/tutor/study-deck", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {
      kind: "true_false", topic: "Hücre zarı", credits: 3, setId: "deck-five",
      cards: Array.from({ length: 5 }, (_, i) => ({ front: "Zar örneği " + (i + 1), back: "Gerekçe " + (i + 1), correct: i % 2 === 0 })),
    } });
  });
  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  await page.getByRole("button", { name: "Konuş" }).click();
  await page.getByRole("button", { name: "Konuşmaya başla" }).click();
  const call = page.getByRole("dialog", { name: "Sesli görüşme" });
  const bar = page.locator("section.cx-rv");
  const say = async () => {
    await expect(bar).toHaveAttribute("data-status", "listening", { timeout: 12_000 });
    expect(await speak(page)).toBe(true);
  };
  await expect(call.getByText(GREETING, { exact: false }).first()).toBeVisible();
  await say();
  await expect(call.locator(".cx-call-board-title")).toHaveText(HEARD, { timeout: 12_000 });
  await say();
  const offer = call.getByRole("group", { name: "Kart üretimi onayı" });
  await expect(page.locator("html")).toHaveAttribute("data-explanation-playing", "yes", { timeout: 12_000 });
  await expect(offer).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await page.evaluate(() => window.dispatchEvent(new Event("test:send-deck")));
  await expect(offer).toBeVisible({ timeout: 12_000 });
  expect(requests).toHaveLength(0);
  await offer.getByRole("button", { name: /5 doğru yanlış sorusu hazırla · \d+ Kredi/ }).click();
  const deck = call.getByRole("region", { name: "Doğru / Yanlış" });
  await expect(deck).toContainText("Kart 1 / 5", { timeout: 12_000 });
  expect(operationId).toHaveLength(36);
  expect(requests).toEqual([{ operationId, message: task, history, approvedCredits: 3 }]);
  await deck.getByRole("button", { name: "Doğru", exact: true }).click();
  await deck.getByRole("button", { name: "Sonraki kart" }).click();
  await expect(deck).toContainText("Kart 2 / 5");
  await say();
  await expect(call.locator(".cx-call-board-title")).toHaveText("Su zardan nasıl geçer?", { timeout: 12_000 });
  await expect(deck).toBeHidden();
  await call.getByRole("button", { name: "Kartlara dön" }).click();
  await expect(deck).toContainText("Kart 2 / 5");
  await expect(deck).toBeVisible();
  await call.getByRole("button", { name: "Görüşmeyi bitir" }).click();
  await expect(call).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test("Bilge · podcast öncesi ücret, vazgeçme, kayıp yanıt ve tek işlem @public", async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: Record<string, unknown>[] = [];
  const chat: unknown[] = [];
  const podcastId = "10000000-0000-4000-8000-000000000123";
  await page.route("**/api/ai/chat**", route => {
    chat.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, json: { code: "unexpected_chat" } });
  });
  await page.route("**/api/learning/podcast/generate", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { price: 30, total: 42 } });
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) return route.abort("failed");
    return route.fulfill({ json: { podcastId, length: "ozet", title: "Üslü sayılar", chapters: [{ title: "Taban", lines: [{ speaker: "ada", text: "Taban çarpılan sayıyı gösterir." }] }],
      source: { kind: "topic" }, cached: true, creditsSpent: 0 } });
  });
  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  const input = page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...");
  const offer = page.getByRole("group", { name: "Podcast isteği" });
  for (const cancel of [true, false]) {
    await input.fill("Bilge, üslü sayılar hakkında kısa bir podcast hazırlar mısın?");
    await page.getByRole("button", { name: "Gönder", exact: true }).click();
    await expect(offer).toContainText("İşlem sonrası 12 Kredi");
    expect(requests).toHaveLength(0);
    if (cancel) {
      await offer.getByRole("button", { name: "Vazgeç" }).click();
      await expect(offer).toHaveCount(0);
    }
  }
  expect(await offer.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await offer.getByRole("button", { name: "Podcast hazırla · 30 Kredi" }).click();
  await expect(offer).toContainText("Kayıt doğrulanamadı");
  await offer.getByRole("button", { name: /Aynı isteği tekrar dene/ }).click();
  await expect(offer.getByRole("link")).toHaveAttribute("href", "/studio/podcast?podcastId=" + podcastId);
  await offer.getByRole("button", { name: "Derse dön" }).click();
  await expect(offer).toHaveCount(0);
  expect(chat).toEqual([]);
  expect(requests).toHaveLength(2);
  expect(requests[0]).toEqual({ topic: "üslü sayılar", approvedCredits: 30, length: "ozet", clientRequestId: expect.any(String) });
  expect(requests[0]).toEqual(requests[1]);
});

for (const request of ["Anlamadım, bir de beş kart hazırla.", "Bunu anlamadım, bir de beş kart hazırla"]) {
test("Bilge · yazılı açıklama biter, kart onayı iptal edilebilir @public · " + request, async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const chat: string[] = [];
  let produced = 0;
  await page.route("**/api/ai/chat**", route => {
    chat.push(route.request().postDataJSON().message);
    return route.fulfill({ contentType: "text/plain", body: chat.length === 1 ?
      "Bitkiler ışık enerjisiyle besin üretir." : "Yaprağı küçük bir mutfak gibi düşün." });
  });
  await page.route("**/api/tutor/study-deck", route => { produced++; return route.abort(); });
  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  const input = page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...");
  const submit = page.getByRole("button", { name: "Gönder", exact: true });
  await input.fill("Fotosentez nedir?");
  await submit.click();
  await expect(page.getByText(/Bitkiler ışık enerjisiyle/).first()).toBeVisible();
  await input.fill(request);
  await submit.click();
  const offer = page.getByRole("group", { name: "Kart üretimi onayı" });
  await expect(offer).toContainText("Fotosentez nedir?");
  await expect(page.getByText(/Yaprağı küçük bir mutfak/).first()).toBeVisible();
  expect(chat).toHaveLength(2);
  expect(chat[1]).toContain("daha basit bir örnek");
  expect(chat[1]).not.toContain("kart");
  await offer.getByRole("button", { name: "Vazgeç" }).click();
  await expect(offer).toHaveCount(0);
  expect(produced).toBe(0);
  await expect(input).toBeEditable();
});

}

test("Bilge · onaylı podcast görüşme bitince sohbete taşınır @public", async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await setup(page);
  const message = "Üslü sayılar hakkında kısa bir podcast hazırla.";
  let operationId = "", quotes = 0;
  const requests: unknown[] = [];
  const podcastId = "10000000-0000-4000-8000-000000000125";
  let finish!: () => void;
  const pending = new Promise<void>(r => { finish = r; });
  await page.route("**/api/tutor/realtime-session/turn", async route => {
    if (parseTurn(route).kind === "greeting") return route.fulfill(ndjson(greetingEvents(GREETING)));
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    operationId = body.match(/name="deckOperationId"\r\n\r\n([\da-f-]+)/i)?.[1] ?? "";
    const events = answerEvents(message, "Podcast isteğini aldım.");
    events.splice(1, 1, { t: "deck_request", request: { operationId, message, history: [] } });
    return route.fulfill(ndjson(events));
  });
  await page.route("**/api/learning/podcast/generate", async route => {
    if (route.request().method() === "GET") {
      quotes++;
      return route.fulfill({ json: { price: 30, total: 42 } });
    }
    requests.push(route.request().postDataJSON());
    await pending;
    return route.fulfill({ json: { podcastId, length: "ozet", title: "Üslü sayılar", source: { kind: "topic" },
      chapters: [{ title: "Taban", lines: [{ speaker: "ada", text: "Taban çarpılan sayıyı gösterir." }] }] } });
  });
  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  await page.getByRole("button", { name: "Konuş" }).click();
  await page.getByRole("button", { name: "Konuşmaya başla" }).click();
  const call = page.getByRole("dialog", { name: "Sesli görüşme" });
  await expect(call.getByText(GREETING, { exact: false }).first()).toBeVisible();
  await expect(page.locator("section.cx-rv")).toHaveAttribute("data-status", "listening", { timeout: 12_000 });
  expect(await speak(page)).toBe(true);
  const offer = page.getByRole("group", { name: "Podcast isteği" });
  try {
    await call.getByRole("button", { name: "Podcast hazırla · 30 Kredi" }).click({ timeout: 12_000 });
    await expect.poll(() => requests.length).toBe(1);
    await call.getByRole("button", { name: "Görüşmeyi bitir" }).click();
    await expect(call).toHaveCount(0);
    await expect(offer).toContainText("Podcast hazırlanıyor");
    await expect(offer.getByRole("button")).toHaveCount(0);
  } finally {
    finish();
  }
  await expect(offer.getByRole("link")).toHaveAttribute("href", "/studio/podcast?podcastId=" + podcastId);
  expect(quotes).toBe(1);
  expect(operationId).toHaveLength(36);
  expect(requests).toEqual([{ topic: "Üslü sayılar", length: "ozet", approvedCredits: 30, clientRequestId: operationId }]);
});

test("Bilge · yanlış konularında açık onay ve boş defterde ücretsiz dönüş @public", async ({ page }) => {
  await offlineStudent(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const message = "Yanlış yaptığım konulardan beş kart oluştur.";
  const requests: unknown[] = [];
  let chat = 0;
  await page.route("**/api/ai/chat**", route => { chat++; return route.abort(); });
  const detail = "Yanlışlar Defteri’nde çalışabileceğim açık bir konu bulamadım. Kredi kullanılmadı.";
  await page.route("**/api/tutor/study-deck", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ status: 422, json: { code: "deck_mistakes_empty", detail } });
  });
  await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
  const input = page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...");
  const offer = page.getByRole("group", { name: "Kart üretimi onayı" });
  const unanswered = page.getByText("Bu soruya cevap gelmedi.", { exact: true });
  const repeat = page.getByRole("button", { name: "Tekrar sor", exact: true });
  for (const accept of [false, true]) {
    await input.fill(message);
    await page.getByRole("button", { name: "Gönder", exact: true }).click();
    await expect(offer).toContainText("Yanlışlar Defteri · Açık konular");
    const confirm = offer.getByRole("button", { name: /5 kart hazırla · 3 Kredi/ });
    await expect(confirm).toBeVisible();
    await expect(unanswered).toHaveCount(0);
    await expect(repeat).toHaveCount(0);
    expect(requests).toHaveLength(0);
    await (accept ? confirm : offer.getByRole("button", { name: "Vazgeç" })).click();
    await expect(offer).toHaveCount(0);
    await expect(unanswered).toHaveCount(0);
    await expect(repeat).toHaveCount(0);
  }
  await expect(page.getByText(detail, { exact: true })).toBeVisible();
  expect(requests).toEqual([{ message, operationId: expect.any(String), history: [], approvedCredits: 3 }]);
  expect(chat).toBe(0);
  await expect(input).toBeEditable();
});
