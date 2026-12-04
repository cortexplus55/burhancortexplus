import { expect, test } from "@playwright/test";

/*
  Güvenlik denetimi (4 Aralık 2026): CSP zorunlu kipte. Herkese açık sayfalar ve oturum gerektirmeyen ürün fikstürleri
  (sohbet, ders, sınav sabahı, ödeme, sesli ders) açılırken tarayıcı hiçbir CSP ihlali bildirmemeli; başlıklar yerinde
  olmalı ve başka kökenden gelen yazma isteği 403 almalı. Ağ dışarıya çıkmaz (fikstürler veritabanısız).
*/

const PAGES = [
  "/",
  "/fiyatlandirma",
  "/ozellikler",
  "/ornek",
  "/giris",
  "/kayit",
  "/mufredat",
  "/kvkk",
  "/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus",
  "/e2e/ana-ekran?durum=ogretim",
  "/e2e/canli-defter",
  "/e2e/sinav-sabahi",
  "/e2e/sesli-ders",
  "/e2e/ders-onsoz",
];

for (const url of PAGES) {
  test(`CSP ihlali yok: ${url}`, async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __csp: string[] }).__csp = [];
      document.addEventListener("securitypolicyviolation", (event) => {
        (window as unknown as { __csp: string[] }).__csp.push(`${event.effectiveDirective} ${event.blockedURI}`);
      });
    });
    const response = await page.goto(url);
    expect(response?.status()).toBeLessThan(400);
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy-report-only"]).toBeUndefined();
    expect(headers["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await page.waitForTimeout(800);
    const violations = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    expect(violations).toEqual([]);
  });
}

test("başka kökenden yazma isteği 403, kendi kökeninden geçer", async ({ request, baseURL }) => {
  const blocked = await request.post("/api/student/mood", {
    headers: { origin: "https://kotu-site.example", "content-type": "application/json" },
    data: { mood: "normal" },
  });
  expect(blocked.status()).toBe(403);
  expect(await blocked.json()).toMatchObject({ error: "cross_origin_blocked" });
  const own = await request.post("/api/student/mood", {
    headers: { origin: new URL(baseURL!).origin, "content-type": "application/json" },
    data: { mood: "normal" },
  });
  // Oturum yok: köken geçer, kimlik denetimi 401 verir.
  expect(own.status()).toBe(401);
});
