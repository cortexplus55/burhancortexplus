import type { Page } from "@playwright/test";
import { bank } from "../../src/app/e2e/mobil-hazirlik/bank";

const scenarios = {
  30: "konu", 32: "oturum", 40: "deneme", 42: "incele", 48: "zor-sorular",
  55: "yol", 58: "ara", 59: "okulum", 60: "okulum", 61: "tanisma", 63: "duello",
  64: "quizler", 65: "kagit", 66: "kagit", 67: "kagit", 147: "yol",
} as const;

export type PrepScreen = keyof typeof scenarios;
export const ids = Object.keys(scenarios).map(Number) as PrepScreen[];
const title = "Üçgenler ve açılar";
const schoolName = "Örnek Anadolu Lisesi";
const quiz = bank.map(({text, options, answer, explanation}) => ({
  text, options, correct: [options[answer]], multi: false, explanation,
}));
const schoolResults = {
  results: [
    { id: "a", name: schoolName, city: "İstanbul" },
    { id: "b", name: "Örnek Fen Lisesi", city: "Ankara" },
    { id: "c", name: "Örnek Ortaokulu", city: "İzmir" },
  ],
};
const responses: Record<string, unknown> = {
  "/api/schools/search": schoolResults,
  "/api/learning/exam/session": { ok: true, timeLeftSec: 1198, untimed: false },
  "/api/learning/exam-prep/challenge": { ok: true, questions: [quiz[3], quiz[0], quiz[2]] },
  "/api/learning/exam-prep/intro": {
    ok: true, mode: "diagnostic_v2", topicLabel: title, attemptId: "local-intro", questions: [quiz[1], quiz[2], quiz[0]],
  },
  "/api/adaptive/session/start": {
    ok: true,
    session: {id: "daily", objective: "Pisagor’u pekiştir", plannedDurationMinutes: 12, completionPct: 25},
    action: {
      action: "worked_example", durationTarget: 4, topicId: "t1", topicKey: "Dik üçgenler",
      teachingMode: "step_by_step", difficulty: "medium", decisionTraceId: "trace-1",
      reasonCode: "prerequisite", reasonCopy: "Benzerlik sorularında bazen önce eksik kenarı bulman gerekir.",
    },
  },
  "/api/adaptive/session/content": {
    ok: true,
    content: {
      id: "daily-example", decisionTraceId: "trace-1", action: "worked_example", kind: "example",
      title: "Merdivenin uzunluğu",
      bodyMarkdown: "Bir merdiven 4 metre yüksekliğindeki duvara dayanıyor. Ayağı duvardan 3 metre uzakta.",
      steps: ["Duvarla zemin bir dik açı oluşturur.", "Merdivenin uzunluğunun karesi 3² + 4² = 25 olur.", "Karekökünü al. Merdiven 5 metredir."],
      question: null,
    },
  },
};


/** Örnek yanıtlar sadece tarayıcı testinde. Düğmelerin tamamı uygulamanın kendi bileşenlerini çalıştırır. */
export async function openPrepPage(page: Page, id: PrepScreen) {
  await page.route((url) => Object.prototype.hasOwnProperty.call(responses, url.pathname), (route) =>
    route.fulfill({ json: responses[new URL(route.request().url()).pathname] }));
  if (id === 61) {
    await page.route("**/api/learning/exam-prep/intro", (route) => {
      const body = route.request().postDataJSON();
      if (body.action !== "complete") return route.fallback();
      return route.fulfill({ json: {
        ok: true, mode: "diagnostic_v2", total: 3, score: 2,
        diagnostic: {
          startingLevelLabel: "Açıları pekiştirerek başlayalım.",
          overallMeasured: "developing",
          topicResults: [{ topicLabel: "Üçgenin iç açıları", status: "measured", measuredLevel: "developing" }],
          evidence: [{ questionIndex: 0, topicLabel: "Açılar", skill: "application", correct: false, questionPreview: bank[1].text }],
        },
      } });
    });
  }
  await page.goto(`/e2e/mobil-hazirlik?ekran=${scenarios[id]}`);
  await page.locator(".cp-sor-root").waitFor();
  await page.evaluate(() => document.fonts.ready);
}

export async function open(page: Page, id: PrepScreen) {
  await openPrepPage(page, id);
  if (id === 32) await page.locator(".exam-study-plan").getByText(/Merdivenin uzunluğu/).waitFor();
  if (id === 48) {
    await page.getByRole("button", { name: "Zor soruları aç" }).click();
    await page.locator("[data-cp-screen='48'] h2").first().waitFor();
    await page.locator("[data-cp-screen='48'] button[data-cx-option]").nth(2).click();
  }
  if (id === 58) {
    const input = page.getByPlaceholder("Başlık, ders ya da oluşturana göre ara");
    await input.fill("Geometri");
    await input.blur();
  }
  if (id === 59) {
    await page.getByRole("button", { name: "Değiştir", exact: true }).click();
    const field = page.getByPlaceholder("Okul adı ara");
    await field.fill("Örnek");
    await field.blur();
    await page.locator(".cp-school-suggest button").first().click();
    await page.getByRole("button", { name: "Okulu kaydet" }).waitFor();
  }
  if (id === 61) {
    const play = page.locator("[data-cp-screen='61'] [data-cp-screen='37']");
    for (const [index, choice] of [0, 1, 1].entries()) {
      await play.getByText(`Soru ${index + 1} / 3`, { exact: true }).waitFor();
      const option = play.locator("button[data-cx-option]").nth(choice);
      await option.evaluate((el) => el.scrollIntoView({block:"center", behavior:"instant"}));
      await option.click();
      await play.getByRole("button", { name: "Kontrol et", exact: true }).click();
      await play.getByRole("button", { name: index === 2 ? "Testi bitir" : "Devam et", exact: true }).click();
    }
    await page.locator("[data-cp-screen='61'] .cp-exam-node-result").waitFor();
  }
  if (id === 66 || id === 67) {
    // İşletim sisteminde çıktı üretmeden gerçek yazdırma olayını ve sonrasındaki iki adımı çalıştır.
    await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event("afterprint")); }; });
    await page.getByRole("button", { name: "Yazdır", exact: true }).click();
    await page.getByRole("button", { name: "Başla", exact: true }).click();
    await page.locator("[data-cp-screen='66'] [role='timer']").waitFor();
    if (id === 67) {
      await page.getByRole("button", { name: "Bitir ve çözümlerini yükle" }).click();
      // İki yerel örnek çözüm gerçek fotoğraf seçiciden geçer. Sunucuya gönderilmez.
      const sheets = await page.evaluate(() => [
        ["6² + 8² = 100", "√100 = 10", "180° − 110° = 70°"],
        ["8 × 5 / 2 = 20", "3 × 3 = 9"],
      ].map((lines, index) => {
        const paper = document.createElement("canvas");
        paper.width = 480;
        paper.height = 680;
        const pen = paper.getContext("2d")!;
        pen.fillStyle = "#fffdf6";
        pen.fillRect(0, 0, 480, 680);
        pen.fillStyle = "#201d39";
        pen.font = "bold 36px sans-serif";
        pen.fillText("Geometri / " + (index + 1), 34, 70);
        pen.fillStyle = "#dcdbe6";
        for (let y = 92; y < 630; y += 66) pen.fillRect(30, y, 420, 2);
        pen.fillStyle = "#424eae";
        pen.font = "italic 42px serif";
        lines.forEach((line, i) => pen.fillText(line, 36, 214 + 66 * i));
        return paper.toDataURL().split(",")[1];
      }));
      await page.locator(".cp-paper-drop input[multiple]").setInputFiles(sheets.map((data, index) => ({
        name: `cozum-${index + 1}.png`, mimeType: "image/png", buffer: Buffer.from(data, "base64"),
      })));
      await page.getByRole("button", { name: "Değerlendir", exact: true }).waitFor();
    }
  }
  if (id === 147) {
    await page.getByTestId("prep-tools-open").click();
    await page.getByRole("button", { name: /bitmiş adımı yeniden çöz/ }).click();
  }
  const el = page.locator(`[data-cp-screen="${id}"]:visible`).first();
  await el.waitFor();
  if (id === 55 || id === 147) {
    await el.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  } else {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  return el;
}
