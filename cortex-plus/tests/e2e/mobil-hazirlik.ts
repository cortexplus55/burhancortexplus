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
export async function open(page: Page, id: PrepScreen) {
  await page.route((url) => Object.prototype.hasOwnProperty.call(responses, url.pathname), (route) =>
    route.fulfill({ json: responses[new URL(route.request().url()).pathname] }));
  await page.goto(`/e2e/mobil-hazirlik?ekran=${scenarios[id]}`);
  await page.locator(".cp-sor-root").waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (id === 32) await page.getByText("Merdivenin uzunluğu", { exact: true }).waitFor();
  if (id === 48) {
    await page.getByRole("button", { name: "Zor soruları aç" }).click();
    await page.locator("[data-cp-screen='48'] h2").first().waitFor();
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
    await page.locator(".cp-school-suggest li").first().waitFor();
  }
  if (id === 61) await page.locator("[data-cp-screen='61'] [data-cp-screen='37'] h2").first().waitFor();
  if (id === 66 || id === 67) {
    // İşletim sisteminde çıktı üretmeden gerçek yazdırma olayını ve sonrasındaki iki adımı çalıştır.
    await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event("afterprint")); }; });
    await page.getByRole("button", { name: "Yazdır", exact: true }).click();
    await page.getByRole("button", { name: "Başla", exact: true }).click();
    await page.locator("[data-cp-screen='66'] [role='timer']").waitFor();
    if (id === 67) await page.getByRole("button", { name: "Bitir ve çözümlerini yükle" }).click();
  }
  if (id === 147) await page.getByTestId("prep-tools-open").click();
  const el = page.locator(`[data-cp-screen="${id}"]:visible`).first();
  await el.waitFor();
  if (id === 55 || id === 147) {
    await el.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  } else {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  return el;
}
