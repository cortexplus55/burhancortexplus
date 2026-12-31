import { expect, test, type Page } from "@playwright/test";

// Üretimde kullanılan öğrenci kabuğu ve stüdyo formları. Yalnız ağ yanıtları,
// örnek belge ve önceden çözülen soru yereldir. Mikrofon ve model çağrısı yok.
const topic = "Mitoz ve mayoz";
const equation = "2x + 3 = 11 olduğuna göre x kaçtır?";
const sheet = [
  "Bir hücrenin mitoz geçirmesiyle kaç yeni hücre oluşur?",
  "İnsanda üreme hücrelerinin oluşmasını hangi bölünme sağlar?",
  "Mitoz ve mayoz sonunda kromozom sayısı nasıl değişir?",
  "Mayozda genetik çeşitliliği artıran bir olay yaz.",
  "Mitozun büyümedeki rolü nedir?",
  "DNA eşlenmesi bölünmeden önce neden gereklidir?",
  "Mayoz I sırasında hangi kromozomlar ayrılır?",
  "Kardeş kromatitler mayozun hangi bölümünde ayrılır?",
  "Sitoplazma bölünmesi bitki ve hayvan hücrelerinde nasıl farklılaşır?",
  "Döllenmeyle kromozom sayısı nasıl değişir?",
];

const responses: Record<string, unknown> = {
  "/api/ai/solve/detect": { state: "ready", numbers: ["1", "2"] },
  "/api/learning/explain/history": { attempts: [] },
  "/api/learning/oral/generate": {
    title: "Hücre bölünmesi",
    questions: [
      "Mitoz sonunda kaç hücre oluşur?",
      "Mitoz, yaraların iyileşmesinde nasıl rol oynar?",
      "Kromozom sayısı mitozdan sonra nasıl değişir?",
      "Mayozun görevi nedir?",
      "Mitoz ve mayoz arasındaki temel farklar nelerdir?",
    ].map((prompt) => ({ prompt })),
  },
  "/api/learning/exam/generate": {
    examId: "00000000-0000-4000-8000-000000000096",
    title: topic,
    questions: sheet.map((text, index) => ({
      id: String(index + 1), text, options: [], points: 10, question_type: "open",
    })),
  },
};


const restored = {
      prepId: null,
      text: equation,
      image: null,
      phase: {
        kind: "done", status: "verified", ms: 4200, verifying: false, agreed: true,
        solution: {
          readable: true, subject: "Matematik", question: equation, kind: "open",
          intro: "Önce sabit terimi nasıl kaldırabilirsin?",
          options: [], given: [], asked: "x",
          steps: [
            { title: "İki taraftan 3 çıkar", math: "$2x = 11 - 3 = 8$", say: "Aynı sayıyı iki taraftan çıkarınca eşitlik korunur." },
            { title: "İki tarafı 2’ye böl", math: "$x = 8 / 2 = 4$", say: "Böylece x yalnız kalır." },
          ],
          answer: { value: "4", text: "x = 4" }, optionsWhy: [],
          trap: "", tip: "", check: "2 × 4 + 3 = 11",
        },
      },
    };
const steps: Record<number, (page: Page) => Promise<void>> = {
  70: async (page) => {
    await expect(page.locator(".cp-solver-input")).toBeVisible();
    await expect(page.locator(".st-capture .st-photo-guide figcaption")).toContainText("Örnek kadraj");
    await expect(page.locator(".cp-solver-go")).toBeDisabled();
    await expect(page.locator(".cp-solver-pickers input[capture=environment]")).toHaveCount(1);
  },
  71: async (page) => {
    // Synthetic worksheet passed as file input. All surrounding UI is QuestionSolver.
    const image = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1000;
      canvas.height = 460;
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("Örnek soru görseli hazırlanamadı.");
      pen.fillStyle = "#fffcf4";
      pen.fillRect(0, 0, 1000, 460);
      pen.fillStyle = "#2f2855";
      pen.font = "bold 38px sans-serif";
      pen.fillText("Matematik   ·   Denklemler", 68, 95);
      pen.font = "54px serif";
      pen.fillText("1.    2x + 3 = 11    ise    x kaçtır?", 68, 236);
      pen.fillText("2.    3y − 6 = 9      ise    y kaçtır?", 68, 372);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.locator(".cp-solver-pickers input[type=file]").last().setInputFiles({
      name: "Denklemler.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
    });
    const crop = page.getByRole("button", { name: "Tamamını kullan" });
    const preview = page.locator(".cp-solver-preview img");
    await preview.or(crop).first().waitFor();
    if (await crop.isVisible()) await crop.click();
    await preview.waitFor();
    await page.locator(".cp-solver-go").click();
    await page.locator(".cp-solver-offer").waitFor();
    await expect(page.locator(".cp-solver-offer-one button")).toHaveCount(2);
    await expect(page.locator(".cp-solver-offer .cp-solver-go")).toBeEnabled();
    await expect(page.locator(".st-photo-guide")).toHaveCount(0);
    await expect(page.locator(".st-offer-stats strong").first()).toHaveText("2");
    const credit = await page.locator(".st-offer-stats strong").last().innerText();
    await expect(page.locator(".cp-solver-offer .cp-solver-go")).toContainText(credit);
  },
  72: async (page) => {
    const hints = page.locator(".cp-solver-modes [role=tab]").last();
    await hints.waitFor();
    if ((await hints.getAttribute("aria-selected")) !== "true") await hints.click();
    await page.locator(".cp-solver-next").click();
    await page.locator(".cp-solver-step").first().waitFor();
    await expect(page.locator(".cp-solver-step .cp-solver-math")).toBeVisible();
    await expect(page.locator(".st-track")).toContainText("Adım 1 / 2");
    await expect(page.locator(".cp-solver-answer--locked")).toBeHidden();
  },
  75: async (page) => {
    await page.locator(".st-index button").filter({ hasText: "Mitoz" }).click();
    await expect(page.locator(".st-index button[aria-pressed=true]")).toContainText("Mitoz");
    await expect(page.locator(".st-page-ruler [data-active=true]")).toHaveText(["5", "6", "7", "8"]);
    await expect(page.locator(".st-document-ask")).toHaveAttribute("href", /ogretmen\?belge=/);
    await page.locator(".st-document-actions summary").click();
    await expect(page.getByRole("link", { name: "Konu testi" })).toBeVisible();
    await expect(page.locator(".st-document-actions .cp-docs-delete")).toBeVisible();
    await page.locator(".st-document-actions summary").click();
  },
  76: async (page) => {
    await expect(page.locator(".st-failed [role=alert]")).toContainText("okunamadı");
    await expect(page.locator(".st-photo-guide.is-blurry")).toBeVisible();
    await expect(page.locator(".st-document-nav .cp-docs-delete")).toBeVisible();
    await expect(page.getByRole("button", { name: "Yeniden Dene" })).toBeEnabled();
    await expect(page.locator(".st-document-ask")).toHaveCount(0);
  },
  94: async (page) => {
    await page.locator(".ls-chat-form button[type=submit]").click();
    const answer = page.locator("#explain-text");
    await answer.fill("Dizimiz sıyrıldığında zarar gören derinin yerini yeni hücreler alır. Bu hücreler mitozla oluşur. Bir hücre bölündüğünde kromozom sayısı değişmeden iki yeni hücre meydana gelir.");
    await answer.blur();
  },
  95: async (page) => {
    // Offline text input only. Do not start a browser voice service or microphone.
    await page.evaluate(() => Object.defineProperty(window, "speechSynthesis", { configurable: true, value: undefined }) && true);
    await page.locator(".ls-chat-form button[type=submit]").click();
    const answer = page.locator("#oral-answer");
    await answer.fill("İki yeni hücre oluşur.");
    await page.locator(".ls-actions .ls-cta").click();
    await page.locator(".ls-question").filter({ hasText: "yaraların" }).waitFor();
    await answer.fill("Yeni hücreler oluşur ve hasarlı doku onarılır.");
    await expect(page.locator(".ls-mic-orb")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".ls-mic-orb .v2-gem-11")).toBeVisible();
    await answer.blur();
  },
  96: async (page) => {
    await page.locator(".ls-chat-form button[type=submit]").click();
    const answer = page.locator(".ls-open-answer");
    const next = page.getByRole("button", { name: "Sonraki soru" });
    await answer.fill("İki hücre.");
    await next.click();
    await answer.fill("Mayoz bölünme.");
    await next.click();
    await page.locator(".ls-question").filter({ hasText: "kromozom sayısı" }).waitFor();
    await answer.fill("Mitozda kromozom sayısı korunur.\n\nMayozda kromozom sayısı yarıya iner.");
    await answer.blur();
  },
};


const screens = [
  [70, "soru", "A"], [71, "soru", "A"], [72, "soru", "B"], [75, "belge", "B"],
  [76, "okunamadi", "A"], [94, "anlat", "C"], [95, "sozlu", "C"], [96, "yazili", "C"],
] as const;

for (const viewport of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test.describe(`Stüdyo ve araçlar · ${viewport.width} px`, () => {
    test.use({
      viewport,
      isMobile: true,
      hasTouch: true,
      contextOptions: { reducedMotion: "reduce" },
      userAgent: viewport.width === 360
        ? "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)"
        : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)",
    });
    for (const [id, tool, variant] of screens) {
      test(`${id}${variant} · ${tool}`, async ({ page }) => {
        await page.addInitScript(({ id, restored }) => {
          localStorage.setItem("cp.native.onboarding.done", "1");
          localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
          localStorage.setItem("cortex-gamification-v1", "1");
          localStorage.setItem("cp.native.first-run.v2", "1");
          localStorage.setItem("CapacitorStorage.cp.native.first-run.v2", "1");
          if (id === 72) {
            sessionStorage.setItem("cp:soru-coz:cozum", JSON.stringify({ ...restored, v: 1, savedAt: Date.now() }));
          }
        }, { id, restored });
        const extra: string[] = [];
        await page.route("**/api/**", async (route) => {
          const url = new URL(route.request().url());
          const path = url.pathname;
          if (id === 96 && path === "/api/learning/exam/session" && route.request().method() === "POST") {
            const action = url.searchParams.get("action");
            const body = route.request().postDataJSON();
            expect(body.examId).toBe("00000000-0000-4000-8000-000000000096");
            if (action === "start") return route.fulfill({ json: {
              ok: true, lease: "studio96", answers: {}, cursorIndex: 0, untimed: true,
            } });
            if (action === "save") {
              expect(body.lease).toBe("studio96");
              return route.fulfill({ json: { ok: true } });
            }
          }
          if (path in responses) return route.fulfill({ json: responses[path] });
          if (path.startsWith("/api/ai/solve/") || path.startsWith("/api/learning/")) {
            extra.push(path);
            return route.fulfill({ status: 404, json: {} });
          }
          return route.fallback();
        });
        await page.goto(`/e2e/mobil-araclar?arac=${tool}`);
        await steps[id](page);
        const screen = page.locator(`.cp-sor-root .cp-sor-main [data-cp-screen="${id}"]`);
        await expect(screen).toBeVisible();
        await expect(screen).toHaveAttribute("data-cp-design", variant);
        await expect(page.locator(".cp-sor-bottomnav-tray")).toBeVisible();
        if (id === 72) await expect(screen.locator(".cp-solver-math .katex")).toBeVisible();
        await page.evaluate(async () => {
          await document.fonts.ready;
          window.scrollTo({ top: 0, behavior: "instant" });
        });
        if (id === 72) {
          const spacing = await screen.locator(".cp-solver-step").first().evaluate((step) => {
            const title = step.querySelector("h3")!.getBoundingClientRect();
            const math = step.querySelector(".cp-solver-math")!.getBoundingClientRect();
            const equation = step.querySelector(".katex")!.getBoundingClientRect();
            const reason = step.querySelector(".cp-solver-say")!.getBoundingClientRect();
            return { before: math.top - title.bottom, after: reason.top - math.bottom,
              inside: equation.top >= math.top && equation.bottom <= math.bottom };
          });
          expect(spacing.before).toBeGreaterThanOrEqual(4);
          expect(spacing.after).toBeGreaterThanOrEqual(4);
          expect(spacing.inside).toBe(true);
        }
        const dimensions = await screen.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const navTop = document.querySelector(".cp-sor-bottomnav-tray")!.getBoundingClientRect().top;
          const covered = [...node.querySelectorAll<HTMLElement>("button,a[href],textarea,summary")]
            .filter((control) => {
              const box = control.getBoundingClientRect();
              if (box.width < 2 || box.height < 2) return false;
              const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
              return box.bottom > navTop - 4 || (!control.hasAttribute("disabled") && (!hit || !control.contains(hit)));
            }).map((control) => control.innerText || control.id || control.className);
          const actions = node.querySelectorAll<HTMLElement>(
            ".cp-solver-pick, .cp-solver-go, .cp-solver-next, .st-document-ask, .st-index button, " +
            ".st-failed button, .ls-cta, .ls-ghost, .ls-mic-orb, #explain-text + div button",
          );
          return {
            covered,
            overflow: Math.max(document.documentElement.scrollWidth - innerWidth, rect.right - innerWidth, -rect.left),
            undersized: [...actions].filter((button) => {
              const box = button.getBoundingClientRect();
              return box.width > 0 && (box.width < 44 || box.height < 44);
            }).map((button) => button.textContent?.trim()),
          };
        });
        expect(dimensions.overflow).toBeLessThanOrEqual(1);
        expect(dimensions.undersized).toEqual([]);
        expect(dimensions.covered, "Alt menü veya başka bir öğe denetimleri kapatmamalı").toEqual([]);
        if (id === 71) {
          await page.locator(".cp-solver-preview button").click();
          await expect(page.locator(".cp-solver-offer")).toHaveCount(0);
          await expect(page.locator(".cp-solver-pickers")).toBeVisible();
          await expect(page.locator(".cp-solver-go")).toBeDisabled();
        }
        expect(extra).toEqual([]);
      });
    }
  });
}
