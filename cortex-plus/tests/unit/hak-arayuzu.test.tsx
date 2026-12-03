// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StudentShellProvider } from "@/lib/student/student-shell-context";
import { EntitlementUiProvider } from "@/components/entitlements/entitlement-ui";
import { Gate, gateCounter, lockLabel } from "@/components/entitlements/gate";
import { MessageQuota } from "@/components/entitlements/message-quota";
import { UsageRow, usageLine } from "@/components/entitlements/usage-row";
import { KNOWN_ACTIONS, payHref, resetDay, resetLeft, sheetContent, sheetReasonFor, type PlanPrices } from "@/lib/entitlements/sheet-copy";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { NO_FEATURE_LOCK_SENTENCE } from "@/lib/billing/free-tier-copy";
import { getInsufficientState, resetCreditStoreForTests } from "@/lib/credits/wallet-store";

/*
  Faz 3B: <Gate> üç durum, yükseltme penceresinin altı nedeni (metinler ANA-PROMPT tablosundan, sayılar
  yapılandırmadan), `from` beyaz listesi, öğretmen çubuğunun hak göstergesi, profildeki Kullanım satırı ve sohbette
  402 sonrası metnin korunması.
*/

vi.mock("next/navigation", () => ({
  usePathname: () => "/ogretmen",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
Element.prototype.scrollIntoView = vi.fn();
window.matchMedia = vi.fn().mockReturnValue({ matches: false });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PRICES: PlanPrices = { plusMonthly: 59900, plusWeekly: 34900, sigmaMonthly: 199900 };
const NOW = new Date("2026-11-14T12:00:00+03:00");
const MIDNIGHT = "2026-11-14T21:00:00.000Z";

function account(over: Partial<StudentAccountContext> = {}): StudentAccountContext {
  return {
    audience: "free",
    balance: 0,
    freeAllowanceRemaining: 0,
    isPremium: false,
    showsUpgradeChrome: true,
    subscriptionBadge: null,
    subscriptionAllowance: null,
    subscriptionPeriodEnd: null,
    canSpend: true,
    isAdmin: false,
    resetsAtLabel: "",
    periodKind: "daily",
    usedPercent: 0,
    extraPercent: null,
    freeMeters: [
      { meter: "chat", used: 1, limit: 3, resetsAtIso: MIDNIGHT },
      { meter: "photo", used: 0, limit: 1, resetsAtIso: MIDNIGHT },
    ],
    ...over,
  };
}
const plus = (usedPercent: number) =>
  account({
    audience: "plus",
    isPremium: true,
    showsUpgradeChrome: false,
    subscriptionBadge: "Plus",
    planSlug: "plus-aylik",
    subscriptionAllowance: 7200,
    quotaAllowance: 7200,
    quotaRemaining: Math.round(7200 * (1 - usedPercent / 100)),
    usedPercent,
    periodKind: "monthly",
    resetsAtIso: "2026-12-12T00:00:00.000Z",
    freeMeters: undefined,
  });

function withShell(ui: React.ReactNode, acc: StudentAccountContext, firstLesson: "open" | "done" | null = "open") {
  return render(
    <StudentShellProvider account={acc}>
      <EntitlementUiProvider prices={PRICES} firstLesson={firstLesson} examDaysLeft={5}>
        {ui}
      </EntitlementUiProvider>
    </StudentShellProvider>,
  );
}

describe("<Gate> üç durum", () => {
  it("açık: işaret yok, tıklama aynen", () => {
    const onClick = vi.fn();
    withShell(
      <Gate action="podcast.create" asChild>
        <button type="button" onClick={onClick}>
          Podcast
        </button>
      </Gate>,
      plus(10),
    );
    const button = screen.getByRole("button", { name: "Podcast" });
    expect(button.getAttribute("aria-haspopup")).toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): günlük ücretsiz sayaç yok; kredisi yeten hesapta sayaç ve kilit çizilmez.
  it("kredisi yeten ücretsiz hesap: sayaç ve kilit yok, tıklama aynen", () => {
    const onClick = vi.fn();
    withShell(
      <Gate action="teacher.message" asChild>
        <button type="button" onClick={onClick}>
          Gönder
        </button>
      </Gate>,
      account({ balance: 2 }),
    );
    const button = screen.getByRole("button", { name: "Gönder" });
    expect(button.getAttribute("data-gate")).toBe("limited");
    expect(screen.queryByText(/kaldı/)).toBeNull();
    expect(button.getAttribute("aria-haspopup")).toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("sınırlı, 1 kaldı: uyarı tonu", () => {
    expect(gateCounter({ state: "limited", reason: "daily_messages_available", period: "day", remaining: 1, limit: 3 })).toEqual({ text: "1 kaldı", low: true });
    expect(gateCounter({ state: "limited", reason: "quota_ok", period: "month", remaining: 5000, limit: 7200 })).toBeNull();
  });

  // Merkezi Kredi (3 Aralık 2026): paket kilidi (PLUS) yok; kredisi yetmeyen işte kilit işareti, pencereyi sunucunun
  // INSUFFICIENT_CREDITS ret yanıtı açar.
  it("kredisi yetmeyen hesap: kilit işareti, PLUS yazısı ve 'Plus gerekli' yok", () => {
    withShell(
      <Gate action="podcast.create" asChild>
        <button type="button">Podcast</button>
      </Gate>,
      account(),
    );
    const button = screen.getByRole("button", { name: /Podcast/ });
    expect(button.getAttribute("data-gate")).toBe("locked");
    expect(button.textContent).not.toContain("PLUS");
    expect(screen.queryByText("Plus gerekli")).toBeNull();
    expect(lockLabel({ state: "locked", reason: "insufficient_credits", remaining: 0 })).toBeNull();
  });

  // Merkezi Kredi (4 Aralık 2026): Sigma'da Paket Kredisi kaldıysa pencere yok; kurucu sınırsız, kilit hiç yok.
  it("Sigma (kredisi var) ve Kurucu'ya pencere yok", () => {
    const sigma = account({
      isPremium: true,
      audience: "sigma",
      subscriptionBadge: "Sigma",
      showsUpgradeChrome: false,
      usedPercent: 10,
      quotaAllowance: 2200,
      quotaRemaining: 1980,
      freeMeters: undefined,
      resetsAtIso: "2026-12-12T00:00:00.000Z",
      credits: { periodCredits: 1980, periodCreditsTotal: 2200, periodExpiresAt: "2026-12-12T00:00:00.000Z", bonusTopupCredits: 0, totalCredits: 1980, unlimited: false },
    });
    withShell(
      <Gate action="lesson.create" asChild>
        <button type="button">Ders</button>
      </Gate>,
      sigma,
    );
    const button = screen.getByRole("button", { name: /Ders/ });
    expect(button.getAttribute("aria-haspopup")).toBeNull();
    expect(lockLabel({ state: "locked", reason: "quota_reset_wait" })).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    const founder = account({ isAdmin: true, isPremium: true, subscriptionBadge: null, showsUpgradeChrome: false, freeMeters: undefined });
    withShell(
      <Gate action="video.create" asChild>
        <button type="button">Video</button>
      </Gate>,
      founder,
    );
    const video = screen.getByRole("button", { name: /Video/ });
    expect(video.getAttribute("aria-haspopup")).toBeNull();
    expect(video.getAttribute("data-gate")).not.toBe("locked");
  });

  // Kredisi biten Sigma'ya paket penceresi değil "Yetersiz Kredi" (tek pencere, wallet-store'un olayıyla açılır).
  it("kredisi biten Sigma: paket penceresi yok, Yetersiz Kredi isteği", () => {
    const sigma = account({
      isPremium: true,
      audience: "sigma",
      subscriptionBadge: "Sigma",
      showsUpgradeChrome: false,
      usedPercent: 100,
      quotaAllowance: 2200,
      quotaRemaining: 0,
      freeMeters: undefined,
      resetsAtIso: "2026-12-12T00:00:00.000Z",
      credits: { periodCredits: 0, periodCreditsTotal: 2200, periodExpiresAt: "2026-12-12T00:00:00.000Z", bonusTopupCredits: 0, totalCredits: 0, unlimited: false },
    });
    resetCreditStoreForTests();
    withShell(
      <Gate action="lesson.create" asChild>
        <button type="button">Ders</button>
      </Gate>,
      sigma,
    );
    const button = screen.getByRole("button", { name: /Ders/ });
    expect(button.getAttribute("data-gate")).toBe("locked");
    fireEvent.click(button);
    expect(getInsufficientState().open).toBe(true);
    expect(getInsufficientState().shortfall?.required).toBeGreaterThan(0);
    resetCreditStoreForTests();
    // Yükseltme penceresi (Plus/Sigma teklifi) açılmaz.
    expect(screen.queryByRole("dialog", { name: /limitine|Plus/ })).toBeNull();
  });
});

describe("yükseltme penceresi: altı neden", () => {
  const base = { prices: PRICES, now: NOW };
  it("free_first_lesson_used: Plus önerilen; sınav 14 gün içindeyse Sınav Haftası ikinci seçenek", () => {
    const near = sheetContent({ ...base, reason: "free_first_lesson_used", action: "lesson.create", examDaysLeft: 2 })!;
    // Merkezi Kredi (3 Aralık 2026): adet vaadi yok; işin kredisi ve paketin Paket Kredisi (config.ts).
    expect(near.title).toBe("Yeni ders için kredi gerekli");
    expect(near.body[0]).toBe("Yeni ders + Canlı Defter 5 Kredi. Plus her ay 600 Paket Kredisi verir.");
    expect(near.options).toEqual([
      { plan: "plus", title: "Plus", note: null, price: "₺599 / ay", recommended: true },
      { plan: "week", title: "Sınav Haftası", note: "Sınavına 2 gün var", price: "₺349 / 7 gün" },
    ]);
    expect(near.primary).toEqual({ label: "Plus'a geç", href: "/pay?plan=plus&from=lesson.create", plan: "plus" });
    const far = sheetContent({ ...base, reason: "free_first_lesson_used", action: "lesson.create", examDaysLeft: 30 })!;
    expect(far.options).toHaveLength(1);
    expect(far.secondary).toBeUndefined();
  });
  it("feature_requires_plus: özellik cümlesi + birlikte açılanlar; tahtada olmayan eylemde genel şablon", () => {
    const oral = sheetContent({ ...base, reason: "feature_requires_plus", action: "oral.start" })!;
    expect(oral.title).toBe("Sözlü için kredi gerekli");
    expect(oral.body).toEqual(["Hocanın karşısındaymış gibi canlı sözlü; sesli ya da yazarak.", NO_FEATURE_LOCK_SENTENCE]);
    expect(oral.primary.label).toBe("Plus'a geç · ₺599 / ay");
    expect(sheetContent({ ...base, reason: "feature_requires_plus", action: "duel.start" })!.title).toBe("Bu özellik için kredi gerekli");
  });
  it("daily_messages_used: 3 / 3, yenilenme süresi, iki düğme", () => {
    const sheet = sheetContent({ ...base, reason: "daily_messages_used", action: "teacher.message", gate: { state: "locked", reason: "daily_messages_used", limit: 3, remaining: 0, resetAt: "2026-11-15T02:20:00+03:00" } })!;
    expect(sheet.title).toBe("Bugünkü 3 mesajın bitti");
    expect(sheet.body).toEqual(["Öğretmene her mesaj 1 Kredi. Plus her ay 600 Paket Kredisi verir."]);
    expect(sheet.meter).toBe("3 / 3 kullanıldı");
    expect(sheet.reset).toBe("Yenilenme 14 sa 20 dk");
    expect(sheet.primary.label).toBe("Plus ile devam et");
    expect(sheet.secondary).toEqual({ label: "Yarın devam ederim" });
  });
  it("daily_photo_used", () => {
    const sheet = sheetContent({ ...base, reason: "daily_photo_used", action: "photo.solve", gate: { state: "locked", reason: "daily_photo_used", resetAt: MIDNIGHT } })!;
    expect(sheet.title).toBe("Bu ayki fotoğraf hakkın bitti");
    expect(sheet.body).toEqual(["Hakkın ay başında yenilenir."]);
    expect(sheet.reset).toBe("Yenilenme 12 sa 0 dk");
  });
  it("plus_quota_90: yüzde, sıfırlanma günü, kalan ders, Sigma kartı", () => {
    const sheet = sheetContent({ ...base, reason: "plus_quota_90", action: "lesson.create", gate: { state: "limited", reason: "plus_quota_90", limit: 600, remaining: 12, credits: 60, usedPercent: 90, resetAt: "2026-12-12T00:00:00.000Z" } })!;
    expect(sheet.title).toBe("Aylık limitine yaklaşıyorsun");
    expect(sheet.figure).toBe("%90");
    // Merkezi Kredi (3 Aralık 2026): kalan kredi yazılır, "yaklaşık N ders" yok.
    expect(sheet.body).toEqual(["Paket Kredin 12 Aralık'ta sıfırlanır · 60 Kredi kaldı"]);
    expect(sheet.options[0]).toMatchObject({ plan: "sigma", note: "Ayda 2.200 Paket Kredisi", price: "₺1.999 / ay" });
    expect(sheet.primary).toMatchObject({ label: "Sigma'ya geç", href: "/pay?plan=sigma&from=lesson.create" });
    expect(sheet.secondary).toEqual({ label: "Sıfırlanmayı beklerim" });
  });
  it("plus_quota_100", () => {
    const sheet = sheetContent({ ...base, reason: "plus_quota_100", action: "teacher.message", gate: { state: "locked", reason: "plus_quota_100", resetAt: "2026-12-12T00:00:00.000Z" } })!;
    expect(sheet.title).toBe("Bu ayki Paket Kredin bitti");
    expect(sheet.body).toEqual([
      "Dönemin 12 Aralık'ta biter; süresiz Ek Kredi ile hemen devam edebilirsin.",
      "Daha önce hazırladığın dersler, kartlar ve testler açık kalır.",
    ]);
    expect(sheet.primary.label).toBe("Sigma'ya geç · ₺1.999 / ay");
  });
  it("çizili olmayanlar en yakın pencereye; bekleme, harcama sigortası ve derse dahil sınır pencere açmaz", () => {
    expect(sheetReasonFor("free_topic_limit")).toBe("free_first_lesson_used");
    expect(sheetReasonFor("free_prep_limit")).toBe("free_first_lesson_used");
    expect(sheetReasonFor("free_photo_abuse_limit")).toBe("daily_photo_used");
    for (const reason of ["spend_cap", "quota_reset_wait", "free_included_limit", "open", "quota_ok"] as const) {
      expect(sheetReasonFor(reason), reason).toBeNull();
    }
  });
  it("fiyat okunamazsa düğme fiyatsız", () => {
    const sheet = sheetContent({ reason: "feature_requires_plus", action: "podcast.create", prices: { plusMonthly: null, plusWeekly: null, sigmaMonthly: null } })!;
    expect(sheet.primary.label).toBe("Plus'a geç");
  });
});

describe("from beyaz listesi ve tarih biçimleri", () => {
  it("yalnız bilinen eylem adı; başka değer düşer", () => {
    expect(payHref("plus", "photo.solve")).toBe("/pay?plan=plus&from=photo.solve");
    expect(payHref("sigma", "https://kotu.example")).toBe("/pay?plan=sigma");
    expect(payHref("week", "lesson.create&x=1")).toBe("/pay?plan=week");
    expect(payHref("plus", null)).toBe("/pay?plan=plus");
    expect(KNOWN_ACTIONS).toHaveLength(9);
  });
  it("ay adının eki ve kalan süre", () => {
    expect(resetDay("2026-12-12T00:00:00.000Z")?.on).toBe("12 Aralık'ta");
    expect(resetDay("2026-09-03T00:00:00.000Z")?.on).toBe("3 Eylül'de");
    expect(resetDay("2026-04-05T00:00:00.000Z")?.on).toBe("5 Nisan'da");
    expect(resetLeft("2026-11-14T12:20:00+03:00", NOW)).toBe("20 dk");
  });
});

describe("öğretmen çubuğu ve Kullanım satırı", () => {
  // Merkezi Kredi (3 Aralık 2026): günlük mesaj sayacı yok; gösterge hiçbir planda çizilmez (kredi sayısı gösterilmez).
  it("günlük mesaj sayacı kalktı: gösterge ücretsizde de Plus'ta da çizilmez", () => {
    const { unmount } = withShell(<MessageQuota variant="inline" />, account({ balance: 2 }));
    expect(screen.queryByText(/mesaj kaldı/)).toBeNull();
    unmount();
    withShell(<MessageQuota variant="inline" />, plus(50));
    expect(screen.queryByText(/mesaj kaldı/)).toBeNull();
  });
  it("Kullanım: 'Bu ay %38 · 12 Aralık'ta sıfırlanır · Planın aktif'; Sınav Haftası haftalık; Kurucu'da yok", () => {
    expect(usageLine({ usedPercent: 38, resetsAtIso: "2026-12-12T00:00:00.000Z", periodKind: "monthly" })).toBe("Bu ay %38 · 12 Aralık'ta sıfırlanır · Planın aktif");
    expect(usageLine({ usedPercent: 10, resetsAtIso: "2026-11-17T00:00:00.000Z", periodKind: "weekly" })).toBe("Bu hafta %10 · 17 Kasım'da sıfırlanır · Planın aktif");
    const { unmount } = withShell(<UsageRow />, account({ isAdmin: true, isPremium: true, freeMeters: undefined }));
    expect(screen.queryByText(/Planın aktif/)).toBeNull();
    unmount();
  });
  it("Plus %90: satıra dokununca %90 penceresi (kullanıcı isteyince)", async () => {
    withShell(<UsageRow />, plus(90));
    fireEvent.click(screen.getByRole("button", { name: /Bu ay %90/ }));
    expect(await screen.findByRole("dialog", { name: "Aylık limitine yaklaşıyorsun" })).toBeTruthy();
  });
});

describe("sohbet: hak bitmişken gönderilen metin silinmez (402 yolu)", () => {
  it("free-exhausted: 402 + gate → yazılan metin geri, daily_messages_used penceresi", async () => {
    const { ChatPanel } = await import("@/components/chat/chat-panel");
    const exhausted = account({ freeMeters: [{ meter: "chat", used: 3, limit: 3, resetsAtIso: MIDNIGHT }] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/ai/chat")) {
          return new Response(
            JSON.stringify({ error: "x", code: "free_chat_limit", gate: { state: "locked", reason: "daily_messages_used", period: "day", limit: 3, remaining: 0, resetAt: MIDNIGHT, requiredPlan: "plus" } }),
            { status: 402, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
      }),
    );
    withShell(<ChatPanel variant="parity" composerMode="parity" hasDocuments={false} showSubjectPicker={false} placeholder="Sor, konuş veya dosya gönder" />, exhausted);
    const field = screen.getByPlaceholderText("Sor, konuş veya dosya gönder") as HTMLInputElement | HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Türev nedir?" } });
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    expect(await screen.findByRole("dialog", { name: "Bugünkü 3 mesajın bitti" })).toBeTruthy();
    await waitFor(() => expect((screen.getByPlaceholderText("Sor, konuş veya dosya gönder") as HTMLInputElement).value).toBe("Türev nedir?"));
    expect(screen.queryByText("Türev nedir?", { selector: ".cp-sor-user, [data-role='user']" })).toBeNull();
  });
});
