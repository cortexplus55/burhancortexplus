import { expect, test } from "@playwright/test";

// Üç ayrı köken. PayTR, banka, sipariş ve bildirim tamamen yerel yanıtlardır.
test.use({ serviceWorkers: "block", viewport: { width: 390, height: 812 } });

test("web ödemesi • banka alanı görünür, mesajla onay yok, yenileme aynı siparişi kontrol eder", async ({ page, baseURL }) => {
  test.skip(!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname), "Yalnız yerel test");
  const order = "cp" + "a".repeat(28);
  const provider = "https://www.paytr.com";
  const bank = "https://bank.example.test";
  let created = 0;
  let forms = 0;
  let paid = false;
  const checks: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const { origin, pathname, searchParams } = new URL(request.url());
    if (origin === provider && pathname === "/odeme/guvenli/test") {
      forms++;
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: `
        <body style="margin:0;overflow:hidden">
        <button id="start">Banka adımı</button>
        <script>
        addEventListener("message", e => {
          if (e.source !== parent || !String(e.data).startsWith("[iFrameSizer]paytriframe:")) return;
          parent.postMessage("[iFrameSizer]paytriframe:460:320:init", e.origin);
          start.onclick = () => {
            document.body.innerHTML = '<div style="height:760px"></div><iframe style="border:none;width:100%" src="${bank}/test"></iframe>';
            parent.postMessage("[iFrameSizer]paytriframe:950:320:mutationObserver", e.origin);
          };
        });
        </script>` });
    }
    if (origin === bank && pathname === "/test") {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: `
        <button onclick="this.textContent='Dokunuldu'">Test alanı</button>
        <script>
          top.postMessage("[iFrameSizer]paytriframe:250:320:resize", ${JSON.stringify(new URL(baseURL!).origin)});
          top.postMessage({ paid: true }, ${JSON.stringify(new URL(baseURL!).origin)});
        </script>` });
    }
    if (origin !== new URL(baseURL!).origin) return route.abort();
    if (pathname === "/api/payments/paytr/create-token") {
      created++;
      expect(request.postDataJSON()).toMatchObject({ legalAccepted: true, performanceConsent: true });
      return route.fulfill({ json: { merchantOid: order, iframeUrl: provider + "/odeme/guvenli/test" } });
    }
    if (pathname === "/api/consent/status") return route.fulfill({ json: { read: [] } });
    if (pathname === "/api/payments/status") {
      checks.push(searchParams.get("siparis") ?? "");
      return route.fulfill({ json: { payment: { orderId: order, status: paid ? "paid" : "pending" } } });
    }
    if (pathname.startsWith("/api/payments/")) return route.abort();
    return route.continue();
  });

  const mounted = page.waitForResponse(response => new URL(response.url()).pathname === "/api/consent/status");
  await page.goto("/e2e/paketler?ui=odeme");
  await mounted;
  await page.locator(".cp-legal-link").first().click();
  await page.locator(".cp-legal-dialog-body").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.locator(".cp-legal-dialog-foot [data-primary=true]").click();
  await page.locator("[data-payment-consent] [role=checkbox]").last().click();
  await page.locator('[data-cx-main="plus"]').click();
  const frame = page.locator("#paytriframe");
  await expect(frame).toHaveCSS("height", "460px");
  const pay = frame.contentFrame();
  await pay.getByRole("button", { name: "Banka adımı" }).click();
  await expect(frame).toHaveCSS("height", "950px");
  await page.setViewportSize({ width: 390, height: 425 });
  const field = pay.frameLocator("iframe").getByRole("button");
  await field.click();
  await expect(field).toHaveText("Dokunuldu");
  await expect(frame).toHaveCSS("height", "950px");
  await expect(page.getByText("Ödemen onaylandı")).toHaveCount(0);
  await page.getByRole("button", { name: "Ödeme durumunu kontrol et" }).click();
  await expect(frame).toHaveCount(1);
  await page.reload();
  await expect(page.getByText("Banka onayı bekleniyor")).toBeVisible();
  await expect(frame).toHaveCount(0);
  await page.goto("/e2e/paketler?ui=v2");
  await page.goBack();
  await expect(page.getByText("Banka onayı bekleniyor")).toBeVisible();
  await expect(frame).toHaveCount(0);
  paid = true;
  await expect(page.getByText("Ödemen onaylandı")).toBeVisible();
  expect(checks.length).toBeGreaterThanOrEqual(3);
  expect(new Set(checks)).toEqual(new Set([order]));
  expect([created, forms]).toEqual([1, 1]);
});
