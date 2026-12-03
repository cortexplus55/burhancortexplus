import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Yaşam döngüsü e-postaları (8 Kasım 2026, ürün sahibi: "yeni kaydolana bizim ismimizle bir mail, premium alana okkalı ve
  samimi bir mail; hangi paketi aldığına göre değişsin; Google ile kaydolsa da"). Sayılar fiyat tablosundan; her e-posta
  bir kez; hepsi hizmet e-postası (çıkış bağlantısı yok).
*/
vi.mock("server-only", () => ({}));

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

const base = {
  ctaUrl: "https://cortexplus.app/ogretmen",
  createUrl: "https://cortexplus.app/deneme-sinavlari/olustur",
  solveUrl: "https://cortexplus.app/soru-coz",
  paymentsUrl: "https://cortexplus.app/odemeler",
  renewUrl: "https://cortexplus.app/pay",
};

describe("hoş geldin e-postası", () => {
  it("adı baş harfi büyük, hoş geldin hediyesi ve kredi sayıları sabitlerden, ilk 10 dakika adımları", async () => {
    const { renderWelcomeMail } = await import("@/lib/email/lifecycle-templates");
    const { DOCUMENT_CREDIT_SENTENCE, NO_FEATURE_LOCK_SENTENCE, WELCOME_GIFT_SENTENCE } = await import("@/lib/billing/free-tier-copy");
    const { CREDIT_COSTS, creditLabel } = await import("@/lib/credits/config");
    const mail = renderWelcomeMail({ firstName: "burhan önder", via: "google", ...base });
    expect(mail.subject).toBe("Burhan, hoş geldin! Cortex Plus'ta ilk 10 dakikan");
    expect(mail.text).toContain("Merhaba Burhan,");
    // Merkezi Kredi (3 Aralık 2026): hoş geldin hediyesi, işlerin kredisi (config.ts), kilit yok; sayaç ve
    // "ilk ders ücretsiz" cümlesi yok.
    expect(mail.text).toContain(WELCOME_GIFT_SENTENCE.slice(0, -1));
    expect(mail.text).toContain(`soru çözümü soru başına ${creditLabel(CREDIT_COSTS.question_solve)}`);
    expect(mail.text).toContain(DOCUMENT_CREDIT_SENTENCE.slice(0, -1));
    expect(mail.text).toContain(NO_FEATURE_LOCK_SENTENCE);
    expect(mail.text).not.toMatch(/Haftada|haftalık|(?<!Cortex )Plus'ta açılır|Günde \d+ öğretmen mesajı|Tek sınav hazırlığı/);
    expect(mail.text).toContain("1. Notunu yükle ya da hazır müfredattan seç");
    expect(mail.html).toContain(base.createUrl);
    expect(mail.text).toContain("Cortex Plus ekibi");
    expect(mail.text).not.toMatch(/undefined|null|NaN/);
    // Google ile açılan hesapta doğrulama notu yok.
    expect(mail.text).not.toContain("E-postanı doğrula");
  });

  it("şifreyle açılıp doğrulanmamış hesapta doğrulama notu; sınava kalan gün ve kaldığı yer kişisel", async () => {
    const { renderWelcomeMail } = await import("@/lib/email/lifecycle-templates");
    const mail = renderWelcomeMail({
      firstName: "Ada",
      via: "email",
      needsVerification: true,
      exam: { daysLeft: 23, title: "TYT Biyoloji" },
      next: { heading: "Hücre zarı", url: "https://cortexplus.app/x" },
      ...base,
    });
    expect(mail.text).toContain("E-postanı doğrula");
    expect(mail.text).toContain("Sınavına 23 gün kaldı (TYT Biyoloji).");
    expect(mail.text).toContain("Kaldığın yerden devam et: https://cortexplus.app/x");
  });

  it("ad yoksa selam bozulmaz", async () => {
    const { renderWelcomeMail } = await import("@/lib/email/lifecycle-templates");
    const mail = renderWelcomeMail({ firstName: null, via: "google", ...base });
    expect(mail.subject).toBe("Hoş geldin! Cortex Plus'ta ilk 10 dakikan");
    expect(mail.text.startsWith("Merhaba,")).toBe(true);
  });
});

describe("satın alma e-postası pakete göre değişir", () => {
  it("paket satırından tür: Plus aylık, Sınav Haftası, yıllık, Sigma, ek paket; ücretsiz plan yok", async () => {
    const { purchaseKindFor } = await import("@/lib/email/lifecycle-templates");
    expect(purchaseKindFor({ slug: "plus-aylik", tier: "plus", billing_period: "monthly", is_premium: true })).toBe("plus_monthly");
    expect(purchaseKindFor({ slug: "plus-haftalik", tier: "plus", billing_period: "weekly", is_premium: true })).toBe("plus_weekly");
    expect(purchaseKindFor({ slug: "plus-yillik", tier: "plus", billing_period: "yearly", is_premium: true })).toBe("plus_yearly");
    expect(purchaseKindFor({ slug: "sigma-aylik", tier: "sigma", billing_period: "monthly", is_premium: true })).toBe("sigma");
    expect(purchaseKindFor({ slug: "ek-kredi-150", billing_period: "one_time", is_premium: false })).toBe("addon");
    expect(purchaseKindFor({ slug: "ucretsiz", is_premium: false, billing_period: "monthly" })).toBeNull();
  });

  it("her paketin konusu ve dönem hakkı kendi; kredi satırı tek kaynaktan, adet vaadi yok (Merkezi Kredi)", async () => {
    const { renderPurchaseMail, allowanceForPurchase } = await import("@/lib/email/lifecycle-templates");
    const { PLAN_ALLOWANCES } = await import("@/lib/credits/price-table");
    const { PLAN_CREDIT_GRANTS } = await import("@/lib/credits/config");
    const ends = "2026-12-08T09:00:00.000Z";
    const grant = (slug: string) => PLAN_CREDIT_GRANTS.find((plan) => plan.slug === slug)!.credits.toLocaleString("tr-TR");

    const monthly = renderPurchaseMail({ kind: "plus_monthly", firstName: "ada", planName: "Plus", endsAt: ends, ...base });
    expect(monthly.subject).toBe(`Ada, Plus'a hoş geldin: ${grant("plus-aylik")} Paket Kredisi hesabında`);
    expect(allowanceForPurchase({ kind: "plus_monthly" })).toBe(PLAN_ALLOWANCES.plusMonthly);
    expect(monthly.text).toContain(`${grant("plus-aylik")} Paket Kredisi hesabında; dönem sonunda sıfırlanır. Ek Kredi süresizdir.`);
    expect(monthly.text).toContain("Otomatik yenileme yok");
    expect(monthly.text).toContain("sözleşme örneğin ayrı bir e-postayla geldi");

    const weekly = renderPurchaseMail({ kind: "plus_weekly", firstName: "ada", planName: "Plus", endsAt: ends, ...base });
    expect(weekly.subject).toBe(`Ada, Sınav Haftan başladı: ${grant("plus-haftalik")} Paket Kredisi hesabında`);
    expect(weekly.text).toContain("Sınav Sabahı kâğıdını");

    const sigma = renderPurchaseMail({ kind: "sigma", firstName: "ada", planName: "Sigma", endsAt: ends, ...base });
    expect(sigma.subject).toBe(`Ada, Sigma'ya hoş geldin: ${grant("sigma-aylik")} Paket Kredisi hesabında`);
    expect(sigma.text).toContain("paket bazlı kilit yok");

    const addon = renderPurchaseMail({ kind: "addon", firstName: "ada", planName: "200 Ek Kredi", addonCredits: 200, ...base });
    expect(addon.subject).toBe("200 Ek Kredi hesabına eklendi");
    expect(addon.text).toContain("200 Ek Kredi hesabında; süresizdir.");
    expect(addon.text).not.toContain("Otomatik yenileme yok");

    for (const mail of [monthly, weekly, sigma, addon]) {
      expect(mail.text).not.toMatch(/undefined|NaN|\bnull\b/);
      // Adet vaadi yok ("~115 ders", "7.200"), paket kilidi yok.
      expect(mail.text).not.toMatch(/~\s?\d+ ders|7\.200|Plus'a özel|Sigma'ya özel|Sadece Plus/);
      // Hizmet e-postası: çıkış bağlantısı yok, satış dili yok.
      expect(mail.text).not.toMatch(/abonelikten çık|indirim|son fırsat|kaçırma/i);
    }
  });

  it("deneme: kart istenmez, ücret alınmaz; sözleşme cümlesi yok; veli ödemesinde hediye notu", async () => {
    const { renderPurchaseMail, allowanceForPurchase } = await import("@/lib/email/lifecycle-templates");
    const trial = renderPurchaseMail({ kind: "trial", firstName: "ada", planName: "Plus", trialDays: 14, endsAt: "2026-11-22T09:00:00Z", ...base });
    expect(trial.subject).toBe("Ada, 14 günlük Plus denemen başladı");
    expect(trial.text).toContain("ücret alınmaz");
    expect(trial.text).not.toContain("sözleşme örneğin");
    // Merkezi Kredi: Plus aylık Paket Kredisi / 30 gün × deneme günü.
    const { PLAN_ALLOWANCES } = await import("@/lib/credits/price-table");
    expect(allowanceForPurchase({ kind: "trial", trialDays: 14 })).toBe(Math.round((PLAN_ALLOWANCES.plusMonthly * 14) / 30));
    const gift = renderPurchaseMail({ kind: "plus_monthly", firstName: "ada", planName: "Plus", giftedByParent: true, ...base });
    expect(gift.text).toContain("velinin yaptığı ödemeyle");
    expect(gift.text).not.toContain("sözleşme örneğin");
  });
});

describe("bir kez gönderim", () => {
  const state = { claimFails: false, sendOk: true, sends: 0, deletes: 0, events: [] as string[] };
  beforeEach(() => {
    vi.resetModules();
    Object.assign(state, { claimFails: false, sendOk: true, sends: 0, deletes: 0, events: [] });
  });

  function service() {
    return {
      auth: {
        admin: {
          getUserById: async () => ({
            data: { user: { email: "ada@ornek.com", app_metadata: { providers: ["google"] }, user_metadata: {} } },
          }),
        },
      },
      from: (table: string) => {
        // Faz 6 (20 Kasım 2026): "bir kez" kaydı `email_dispatch_log` (dedupe_key tekil); işlem e-postası 24 saat
        // kuralına girmez, bu yüzden son gönderim okunmaz.
        if (table === "email_dispatch_log") {
          return {
            insert: (row: { dedupe_key: string }) => ({
              select: () => ({
                maybeSingle: async () => {
                  state.events.push(row.dedupe_key);
                  return state.claimFails
                    ? { data: null, error: { code: "23505", message: "duplicate key value" } }
                    : { data: { id: "log-1" }, error: null };
                },
              }),
            }),
            delete: () => ({ eq: async () => ((state.deletes += 1), { error: null }) }),
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: "Ada Yılmaz" } }) }) }) };
      },
    } as never;
  }

  async function load() {
    vi.doMock("@/lib/email/mailer", () => ({
      sendEmail: async () => {
        state.sends += 1;
        return state.sendOk ? { ok: true, via: "resend" } : { ok: false, reason: "domain not verified" };
      },
    }));
    vi.doMock("@/lib/learning/exam-countdown-load", () => ({ loadNearestExamCountdown: async () => ({ state: "missing" }) }));
    vi.doMock("@/lib/learning/prep-cards", () => ({ loadContinueStep: async () => null }));
    vi.doMock("@/lib/billing/node-free-meter", () => ({ pathSkipKinds: async () => new Set() }));
    return import("@/lib/email/lifecycle");
  }

  it("ilk çağrı gönderir; kayıt zaten varsa (ikinci çağrı) göndermez", async () => {
    const { sendWelcomeOnce } = await load();
    expect(await sendWelcomeOnce(service(), "u1", "https://cortexplus.app")).toBe("sent");
    expect(state.events).toEqual(["welcome:u1"]);
    state.claimFails = true;
    expect(await sendWelcomeOnce(service(), "u1", "https://cortexplus.app")).toBe("skipped");
    expect(state.sends).toBe(1);
  });

  it("gönderim düşerse kayıt silinir (günlük tur yeniden dener)", async () => {
    state.sendOk = false;
    const { sendWelcomeOnce } = await load();
    expect(await sendWelcomeOnce(service(), "u1", "https://cortexplus.app")).toBe("failed");
    expect(state.deletes).toBe(1);
  });

  it("deneme e-postası yalnız Plus günü varsa", async () => {
    const { sendTrialMail } = await load();
    expect(await sendTrialMail(service(), "u1", { plusDays: null, plusUntil: null })).toBe("skipped");
    expect(state.sends).toBe(0);
  });
});

describe("tetikleyiciler", () => {
  it("kayıt tamamlama (e-posta ve Google), /onboarding, ödeme ve beta kodu e-postayı tetikler; günlük tur telafi eder", () => {
    expect(read("src/app/kayit/actions.ts")).toContain("after(() => sendWelcomeOnce(createServiceClient(), welcomeFor)");
    expect(read("src/app/onboarding/page.tsx")).toContain("void triggerWelcomeEmail().catch(() => undefined);");
    expect(read("src/app/api/payments/paytr/callback/route.ts")).toContain("sendPurchaseMail(service, merchantOid, appOrigin())");
    expect(read("src/app/api/promo/redeem/route.ts")).toContain("sendTrialMail(service, userId,");
    expect(read("src/lib/notifications/jobs/daily-reminders.ts")).toContain("sendWelcomeCatchUp(service,");
  });
});
