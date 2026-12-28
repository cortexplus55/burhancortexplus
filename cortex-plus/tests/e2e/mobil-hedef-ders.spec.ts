import { expect, test } from "@playwright/test";
import { buildMobileConfig } from "../../src/lib/platform/mobile-config";

const android = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
for (const [width, height, platform] of [[320,568,"ios"],[360,640,"android"],[390,844,"ios"],[430,932,"android"]] as const) {
  test.describe(`Hedef ve ilk ders · ${width}`, () => {
    test.use({ userAgent: platform === "ios" ? ios : android, viewport: { width, height }, hasTouch: true, isMobile: true });
    test("isimden önce ders ve tek ekran plan, gizli dönüş", async ({page}, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const config = buildMobileConfig(platform, null, { MOBILE_GUEST_LESSON: "on" });
      await page.route("**/api/mobile/config**", route => route.fulfill({ json: config }));
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow.getByRole("heading", { name: /Hedefini seç/ })).toBeVisible({ timeout: 30_000 });
      const press = (name: string | RegExp) => flow.getByRole("button", {name, exact: typeof name === "string"}).tap();
      await press("Bir sınava hazırlanıyorum");
      await press("Merkezî sınav");
      await press("YKS");
      await press("Matematik");
      await press("Sessiz başla");
      await press("Örneği göster");
      await press("Şimdi ben deneyeyim");
      await press("24");
      await press("Planımı gör");
      await page.evaluate(() => document.fonts.ready);
      const dialog = flow.getByRole("dialog", { name: "Örnek ders" });
      await expect(dialog.getByText("Yüzde hesabı")).toBeInViewport({ratio:1});
      await expect(dialog.getByText(/İlk ders · Yaklaşık [1-9][0-9]* dk/)).toBeInViewport({ratio:1});
      const steps = dialog.getByRole("listitem");
      await expect(steps).toHaveCount(3);
      for (const step of await steps.all()) {
        await expect(step).toBeInViewport({ratio:1});
        await expect(step).toContainText(/[A-Za-zÇĞİÖŞÜçğıöşü]{2}/);
      }
      await expect(dialog.getByText("Ücretsiz planımı oluştur")).toBeInViewport({ratio:1});
      expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      const box = await dialog.boundingBox();
      const button = await dialog.getByText("Ücretsiz planımı oluştur").boundingBox();
      expect(box!.y + box!.height - (button!.y + button!.height)).toBeLessThan(54);
      await page.screenshot({path:info.outputPath("plan.png")});
      await press("Ücretsiz planımı oluştur");
      await expect(flow.getByLabel("Adın")).toBeVisible();
      await page.reload();
      await expect(flow.getByText("Kaldığım yerden devam et")).toBeVisible();
      await expect(flow.getByText("Yüzde hesabı")).toHaveCount(0);
      await press("Kaldığım yerden devam et");
      await expect(flow.getByText("Yüzde hesabı")).toBeVisible();
    });
  });
}
