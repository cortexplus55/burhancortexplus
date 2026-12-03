import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendEmail = vi.fn(async (_input: { to: string; subject: string; idempotencyKey?: string }) => ({ ok: true as const }));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: (input: { to: string; subject: string; idempotencyKey?: string }) => sendEmail(input) }));

import { sendPlanNoticeMails } from "@/lib/email/plan-notice-mails";
import { renderPlanNoticeMail } from "@/lib/email/templates";

const read = (path: string) => readFileSync(path, "utf8");

/*
  Plus yaşam döngüsü (8 Kasım 2026, son kontrol): Plus'tan ücretsize dönen öğrenci kendi ürettiği podcast ve sözlüyü
  açamıyor, podcast sesini çalamıyordu; otomatik yenileme olmadığı hâlde bitiş hatırlatması yalnız uygulama içindeydi.
*/
describe("Plus bitince kendi içeriği açık kalır", () => {
  // Merkezi Kredi (3 Aralık 2026): Plus kapısı yok; kayıtlı adımı yeniden açmak kredi kesintisinden (üretim) önce, 0 Kredi.
  it("kayıtlı adımı yeniden açmak kredi kesintisinden önce", () => {
    const start = read("src/lib/learning/node/start.ts");
    const reopen = start.indexOf("const reopenedEarly = await reopenSavedAttempt(");
    // Üretim çağrısı (içe aktarma satırı değil): dosyadaki son `runStartGeneration(`.
    const charge = start.lastIndexOf("runStartGeneration(");
    expect(reopen).toBeGreaterThan(0);
    expect(reopen).toBeLessThan(charge);
    expect(start).not.toContain('requireFeature(entitlements, "podcast")');
    expect(start).not.toContain('nodeMeter === "plus"');
    // Faz 4: kayıtlı gövdeli adım açık seçim olmadan da yeniden açılır (`reopensSavedByDefault`, 0 kredi).
    expect(start).toContain("if (parsed.data.review === true || parsed.data.replay === true || implicitRestudy)");
  });
  // Podcast sesinin ücretsizde önbellekten çalması davranış testinde: plus-yasam-dongusu-davranis.test.ts.
});

describe("Plus bitiş hatırlatması e-postayla da gider", () => {
  it("hatırlatma ve bitiş bildirimleri e-posta kuyruğuna da yazılır", () => {
    const cron = read("src/app/api/cron/subscription-renewal/route.ts");
    expect(cron).toContain('pushNotice(sub, "expired", trialNotice("expired"))');
    expect(cron).toContain('pushNotice(sub, "reminder", trialNotice("reminder", whenText))');
    // Faz 6 (20 Kasım 2026): bitiş günü ve deneme e-postası burada; ücretli dönemin "3 gün / 24 saat kala" e-postası
    // yaşam döngüsü motorunda (18:30, gönderim kilidiyle). İkisi birlikte her bitişi e-postayla da haber verir.
    expect(cron).toContain("planMails = await sendPlanNoticeMails(");
    expect(cron).toContain(`mails.filter((mail) => mail.kind === "expired" || trialSubscriptions.has(mail.subscriptionId))`);
    const engine = read("src/lib/notifications/jobs/lifecycle.ts");
    expect(engine).toContain(`templateKey: "subscription_expiry_reminder"`);
    expect(engine).toContain("dedupeKeys.expiry(sub.id, window)");
    expect(cron).not.toMatch(/notices\.push\(\{\s*user_id: sub\.user_id,\s*title:/);
  });

  it("hesabın adresine, tekillik anahtarıyla; adresi olmayan atlanır", async () => {
    sendEmail.mockClear();
    const service = {
      auth: {
        admin: {
          getUserById: async (id: string) => ({ data: { user: id === "u1" ? { email: "ogrenci@example.com" } : { email: null } } }),
        },
      },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: "Ada Yılmaz" } }) }) }) }),
    } as never;
    const result = await sendPlanNoticeMails(service, [
      { userId: "u1", subscriptionId: "s1", kind: "reminder", title: "Plus aboneliğin 3 gün sonra bitiyor", body: "Dönemin doluyor." },
      { userId: "u2", subscriptionId: "s2", kind: "expired", title: "Plus aboneliğin sona erdi", body: "Bugün kapandı." },
    ]);
    expect(result).toEqual({ sent: 1, failed: 0, skipped: 1 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const call = sendEmail.mock.calls[0]![0];
    expect(call.to).toBe("ogrenci@example.com");
    expect(call.idempotencyKey).toBe("plan-reminder-s1");
    expect(call.subject).toBe("Plus aboneliğin 3 gün sonra bitiyor");
  });

  it("şablon kişiyi adıyla selamlar, düğme Abonelik'e gider, çıkış bağlantısı yok (hizmet e-postası)", () => {
    const mail = renderPlanNoticeMail({ firstName: "Ada Yılmaz", title: "Plus aboneliğin sona erdi", body: "Bugün kapandı.", ctaLabel: "Plus'a geri dön", ctaUrl: "https://cortexplus.app/pay" });
    expect(mail.text).toContain("Merhaba Ada,");
    expect(mail.html).toContain("https://cortexplus.app/pay");
    expect(mail.text).not.toMatch(/abonelikten çık/i);
  });
});
