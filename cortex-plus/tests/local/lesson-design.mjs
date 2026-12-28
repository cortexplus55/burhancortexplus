import assert from "node:assert/strict";
import { join } from "node:path";

// Same Next page and user preference throughout. Exercise both system themes and
// the browser's larger root size without injecting component or design styles.
export async function checkLessonDesign(page, stage, width) {
  const root = stage.endsWith("tahta") ? ".lp-board[open] .cx-board" : ".lp-step article.als";
  const original = await page.evaluate(() => ({
    theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    size: document.documentElement.style.fontSize,
    priority: document.documentElement.style.getPropertyPriority("font-size"),
  }));
  try {
    for (const theme of ["light", "dark"]) for (const percent of [100, 125]) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForFunction(t => document.documentElement.classList.contains(t), theme);
      await page.evaluate(p => document.documentElement.style.setProperty("font-size", p + "%", "important"), percent);
      await page.waitForFunction(px => getComputedStyle(document.documentElement).fontSize === px,
        percent === 100 ? "16px" : "20px");
      const metrics = await page.locator(root).evaluate(async el => {
        await document.fonts.ready;
        const css = getComputedStyle(el);
        const heading = el.querySelector(".als-heading");
        const controls = [...el.querySelectorAll("button, a, textarea, .als-heading, .als-body, .cx-board-paper")];
        const outside = controls.filter(node => {
          const box = node.getBoundingClientRect();
          return box.width && (box.left < -0.5 || box.right > innerWidth + 0.5);
        }).map(n => [n.className, n.textContent.slice(0, 30)]);
        return { width: document.documentElement.scrollWidth, outside, screen: el.dataset.cpScreen,
          color: css.backgroundColor, grid: css.backgroundSize, paper: el.dataset.gorunum,
          heading: heading && getComputedStyle(heading).fontFamily };
      });
      const id = [stage, width, theme, percent].join("-");
      assert.equal(metrics.width, width, id);
      assert.deepEqual(metrics.outside, [], id + " " + JSON.stringify(metrics.outside));
      if (!stage.endsWith("tahta")) {
        assert.match(metrics.heading, /jakarta/i, id + " " + metrics.heading);
        assert.equal(metrics.screen, stage === "kavrama" ? "15" : "16", id);
        if (stage !== "kavrama") {
          assert.equal(metrics.paper, "defter", id);
          assert.equal(metrics.color, "rgb(250, 246, 238)", id);
          assert.equal(metrics.grid, "24px 24px, 24px 24px", id);
        }
      }
      if (process.env.CP_CAPTURE) {
        await page.screenshot({ path: join(process.env.CP_CAPTURE, id + ".png"), animations: "disabled" });
      }
    }
    console.log("PASS design", stage, width, "light + dark, 100 + 125%");
  } finally {
    await page.emulateMedia({ colorScheme: original.theme });
    await page.evaluate(({size, priority}) => {
      document.documentElement.style.setProperty("font-size", size, priority);
    }, original);
    await page.waitForFunction(t => document.documentElement.classList.contains(t), original.theme);
  }
}
