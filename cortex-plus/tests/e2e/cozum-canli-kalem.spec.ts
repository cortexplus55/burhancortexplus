import { expect, test, type Page } from "@playwright/test";

/*
  Soru çözüm kartında Canlı Defter (30 Kasım 2026). Ürün sahibi öğretmen sohbetinde fotoğraf çözümünün "direkt
  açıldığını" söyledi; ders ekranındaki gibi kalemle yazılsın istedi. Fikstür veritabanısız
  (`/e2e/ana-ekran?durum=sohbet&ogretmen=v2`), çözüm ucu sahte (`page.route`): model, kredi ve canlı API yok.

  Denetlenen: yazım başlar ("Hepsini göster"), kalem sohbetin kendi kayan kutusunda görünür alanda kalır, cevap kartı
  adımlardan sonra açılır, bitince "Tekrar oynat"; yatay taşma 0, düğmeler en az 40 px (telefonda 44 px).
*/

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "P(x) = x² + x − 6 ve Q(x) = x³ + 3x² − x − 3 polinomları veriliyor. lim(x→−3) P(x)/Q(x) kaçtır?",
  options: [
    { letter: "A", text: "−1/2" },
    { letter: "B", text: "−5/8" },
    { letter: "C", text: "0" },
    { letter: "D", text: "−1/3" },
    { letter: "E", text: "Yoktur" },
  ],
  kind: "mcq",
  intro: "Önce pay ve paydayı çarpanlarına ayırıp ortak çarpanı sadeleştireceğiz.",
  given: [],
  asked: "limit",
  steps: [
    { title: "Payı çarpanlarına ayıralım", math: "P(x) = x² + x − 6 = (x + 3)(x − 2)", say: "Çarpımları −6, toplamları 1 olan sayılar 3 ve −2 olduğundan pay bu biçimde çarpanlara ayrılır." },
    { title: "Paydayı gruplayarak çarpanlarına ayıralım", math: "Q(x) = x²(x + 3) − (x + 3) = (x + 3)(x − 1)(x + 1)", say: "İlk iki terimden x², son iki terimden −1 ortak paranteze alınınca x + 3 ortak çarpan olur." },
    { title: "Ortak çarpanı sadeleştirelim", math: "P(x)/Q(x) = (x − 2) / ((x − 1)(x + 1))", say: "x → −3 iken x + 3 sıfıra gider ama sıfır olmaz; bu yüzden sadeleştirebiliriz." },
    { title: "x = −3 yazalım", math: "(−3 − 2) / ((−4)(−2)) = −5/8", say: "Sadeleşen ifadede payda artık sıfır olmadığı için değeri doğrudan yerine koyarız." },
  ],
  answer: { letter: "B", value: "−5/8", text: "Limitin değeri −5/8'dir." },
  optionsWhy: [],
  trap: "x = −3'ü sadeleştirmeden yazarsan 0/0 bulursun; bu cevap değil, sadeleştirme gerektiğinin işaretidir.",
  tip: "",
  check: "",
};

async function stub(page: Page) {
  await page.route("**/api/teacher/conversations", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ groups: [] }) }));
  await page.route("**/api/ai/solve", async (route) => {
    const events = [
      { type: "stage", stage: "solving" },
      { type: "solution", solution: SOLUTION, status: "checked", ms: 9000, agreed: true },
      { type: "done", ms: 9000 },
    ];
    await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events.map((event) => JSON.stringify(event)).join("\n") + "\n" });
  });
}

for (const width of [390, 1280] as const) {
  test(`sohbette fotoğraf çözümü kalemle yazılır · ${width}px`, { tag: ["@public"] }, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await stub(page);
    await page.goto("/e2e/ana-ekran?durum=sohbet&ogretmen=v2");
    await expect(page.locator(".cx-v3-thread")).toBeVisible({ timeout: 30_000 });
    // 30 Kasım 2026 (sadeleştirme): fotoğraf tek "+" menüsünden ("Fotoğraf çek" arka kamerayı açar). Klavyeyle basılır.
    await page.getByRole("button", { name: "Ekle ve araçlar" }).focus();
    await page.keyboard.press("Enter");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: /Fotoğraf çek/ }).focus();
    await page.keyboard.press("Enter");
    await (await chooser).setFiles({ name: "soru.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("group", { name: "Dosyayla ne yapalım?" }).getByRole("button", { name: "Soruları sırayla çöz" }).click();

    // Yazım başlar: kart hemen tam açılmaz (sohbetin varsayılanı ipucu modu: önce ipucu satırı yazılır).
    await expect(page.locator(".cp-solver-flow.lw-playing")).toBeAttached({ timeout: 20_000 });
    await expect(page.locator(".cp-solver-hintline .lw").first()).toBeAttached();

    // "Adım Adım Çözüm": dört adım sırayla yazılır, cevap kartı adımlardan sonra (anında açılmaz).
    await page.getByRole("tab", { name: /Adım Adım Çözüm/ }).click();
    const skip = page.getByRole("button", { name: "Hepsini göster" });
    await expect(skip).toBeVisible();
    expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(width <= 640 ? 44 : 40);
    await expect(page.locator(".cp-solver-step h3")).toHaveCount(4);
    expect(await page.locator(".cp-solver-step h3 .lw:not(.is-in)").count()).toBeGreaterThan(0);

    // Kalem, yazdığı yerde: sohbetin kayan kutusunun görünür bandında (izleme ilk ~1 sn sonra başlar).
    await page.waitForTimeout(2200);
    const pen = await page.evaluate(() => {
      const node = document.querySelector(".lw-pen.is-on");
      if (!node) return null;
      const box = node.getBoundingClientRect();
      // Yazma kapsülü kutunun altını örter: kalem onun üstünde görünmeli.
      const capsule = document.querySelector(".cx-v3-capsule")?.getBoundingClientRect().top ?? window.innerHeight;
      return { top: box.top, bottom: box.bottom, limit: Math.min(capsule, window.innerHeight) };
    });
    expect(pen, "yazım sürerken kalem görünür").not.toBeNull();
    expect(pen!.top).toBeGreaterThanOrEqual(0);
    expect(pen!.bottom).toBeLessThanOrEqual(pen!.limit);
    await page.screenshot({ path: `test-results/cozum-canli-kalem-yazarken-${width}.png` });

    // Bitince cevap kartı açık, "Tekrar oynat" aynı yerde.
    await expect(page.getByRole("button", { name: "Tekrar oynat" })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".cp-solver-answer-value")).toBeVisible();
    await expect(page.locator(".cp-solver-answer-value")).toContainText("−5/8");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/cozum-canli-kalem-bitti-${width}.png` });
  });
}

test("çözüm sayfası: 'Hepsini göster' anında tam açar", { tag: ["@public"] }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/e2e/ic-ekran?ekran=cozum");
  const skip = page.getByRole("button", { name: "Hepsini göster" });
  await expect(skip).toBeVisible({ timeout: 30_000 });
  await skip.click();
  await expect(page.locator(".cp-solver-answer")).toBeVisible();
  await expect(page.locator(".cp-solver-flow")).not.toHaveClass(/lw-playing/);
  await expect(page.getByRole("button", { name: "Tekrar oynat" })).toBeVisible();
});
