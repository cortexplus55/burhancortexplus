// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CreditMeter } from "@/components/credits/credit-meter";
import { InsufficientCreditsHost } from "@/components/credits/insufficient-credits-dialog";
import { CreditGate } from "@/components/paywall/credit-gate";
import { SubscriptionCards } from "@/components/parity/subscription-cards";
import { CREDITS_CHANGED_EVENT, INSUFFICIENT_CREDITS_EVENT } from "@/lib/credits/credit-events";
import { usageForecast } from "@/lib/credits/forecast";
import { ZERO_CREDIT_NOTE, creditCostTable } from "@/lib/credits/config";
import { resetCreditStoreForTests, startCreditListeners } from "@/lib/credits/wallet-store";
import type { WalletSummary } from "@/lib/credits/wallet-view";

/*
  Merkezi Kredi (3 Aralık 2026): üst çubuktaki ⚡ göstergesi, "Kredi & Kullanım" penceresi, tek "Yetersiz Kredi"
  penceresi (olay, 402 gözlemcisi ve bileşen kapısı) ve /pay kartları. Ders bağımsız; ağ istekleri sahte.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/deneme-sinavlari/hazirlik-1",
}));

const SUMMARY: WalletSummary = {
  periodCredits: 420,
  periodCreditsTotal: 600,
  periodExpiresAt: "2027-01-05T09:00:00.000Z",
  bonusTopupCredits: 120,
  totalCredits: 540,
  unlimited: false,
};

const LEDGER = [
  { id: "a", at: "2026-12-02T11:00:00.000Z", label: "Ek Kredi yüklendi", delta: 200, tone: "grant" },
  { id: "b", at: "2026-12-02T10:00:00.000Z", label: "Konu anlatımı", delta: -5, tone: "spend" },
];

const requests: string[] = [];
let respond: (url: string, init?: RequestInit) => Response = () => new Response("{}", { status: 404 });

const handler = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  requests.push(url);
  return respond(url, init);
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

// Bir kez kurulur: istek gözlemcisi `window.fetch`'i ilk dinleyici başlarken bir kez sarar (süreç boyunca).
window.fetch = handler as unknown as typeof window.fetch;
globalThis.fetch = window.fetch;

beforeEach(() => {
  resetCreditStoreForTests();
  requests.length = 0;
  respond = (url) => (url.startsWith("/api/credits/wallet") ? json({ wallet: SUMMARY, ledger: LEDGER }) : json({}, 404));
  window.history.replaceState(null, "", "/deneme-sinavlari/hazirlik-1?adim=3");
});

afterEach(() => {
  cleanup();
});

describe("⚡ kredi göstergesi", () => {
  it("ilk değer sunucudan (istek yok); dokununca Kredi & Kullanım; Esc kapatır, odak göstergeye döner", async () => {
    render(<CreditMeter initial={SUMMARY} />);
    const meter = screen.getByTestId("credit-meter");
    expect(meter.textContent).toBe("540Kredi");
    expect(meter.getAttribute("aria-label")).toBe("Kredi: 540 Kredi. Kredi ve kullanımı aç");
    expect(requests).toEqual([]);

    meter.focus();
    fireEvent.click(meter);
    const dialog = screen.getByRole("dialog", { name: "Kredi & Kullanım" });
    // İki havuz: Paket Kredisi (dönem / toplam + bitiş), Ek Kredi (süresiz).
    const pools = within(dialog).getByTestId("credit-pools");
    expect(pools.textContent).toContain("Paket Kredisi");
    expect(pools.textContent).toContain("420 / 600");
    expect(pools.textContent).toContain("Bitiş: 5 Ocak 2027");
    expect(pools.textContent).toContain("Ek Kredi");
    expect(pools.textContent).toContain("Süresiz");
    expect(within(dialog).queryByTestId("credit-cost-table")).toBeNull();
    await within(dialog).findByText("Hangi özellik kaç kredi?");
    // Tarife tek kaynaktan (config): her satır adıyla ve kredisiyle.
    const table = within(dialog).getByTestId("credit-cost-table").textContent ?? "";
    for (const row of creditCostTable()) expect(table, row.label).toContain(`${row.label}${row.credits}`);
    expect(within(dialog).getByTestId("credit-zero-note").textContent).toContain(ZERO_CREDIT_NOTE);
    const buy200 = within(dialog).getByRole("link", { name: "200 Ek Kredi Al (₺199)" });
    expect(within(dialog).getByRole("link", { name: "600 Ek Kredi Al (₺599)" })).toBeTruthy();
    expect(within(dialog).getByTestId("credit-packages").textContent).toBe("Paketleri İncele");
    // Ödeme dönüşü kaldığı sayfaya.
    const href = buy200.getAttribute("href")!;
    expect(href.startsWith("/pay?kredi=ek-kredi-200")).toBe(true);
    expect(decodeURIComponent(href)).toContain("returnTo=/deneme-sinavlari/hazirlik-1?adim=3");
    // Pencere açılınca son işlemler okunur.
    await waitFor(() => expect(within(dialog).getByText("Ek Kredi yüklendi")).toBeTruthy());
    expect(within(dialog).getByText("+200 Kredi")).toBeTruthy();
    expect(within(dialog).getByText("−5 Kredi")).toBeTruthy();
    expect(requests).toContain("/api/credits/wallet");
    expect(dialog.textContent).not.toMatch(/Plus'ta|Plus'a özel|Sadece Plus|yapay zeka|\bAI\b/i);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(meter);
  });

  it("sunucu değeri yoksa bir kez okur; cp:credits-changed bakiyeyi istek atmadan yazar", async () => {
    render(<CreditMeter />);
    const meter = screen.getByTestId("credit-meter");
    expect(meter.getAttribute("aria-busy")).toBe("true");
    await waitFor(() => expect(meter.textContent).toBe("540Kredi"));
    expect(requests).toEqual(["/api/credits/wallet?ozet=1"]);
    act(() => {
      window.dispatchEvent(new CustomEvent(CREDITS_CHANGED_EVENT, { detail: { totalCredits: 535 } }));
    });
    expect(meter.textContent).toBe("535Kredi");
    expect(requests).toHaveLength(1);
  });

  it("kurucu: Sınırsız", () => {
    render(<CreditMeter initial={{ ...SUMMARY, unlimited: true }} />);
    expect(screen.getByTestId("credit-meter").textContent).toBe("Sınırsız");
  });
});

describe("Yetersiz Kredi: tek pencere", () => {
  it("sıfır kredide ücretsiz kayıtlı çalışmalar ve tek satın alma yolu açıktır", async () => {
    render(<InsufficientCreditsHost />);
    await act(async () => {
      window.dispatchEvent(new CustomEvent(INSUFFICIENT_CREDITS_EVENT, { detail: { required: 15, available: 0, deficit: 15 } }));
    });
    const dialog = await screen.findByRole("dialog", { name: "Yetersiz Kredi" });
    fireEvent.click(within(dialog).getByText("Ücretsiz çalışmaya devam et"));
    expect(within(dialog).getByRole("link", { name: "Bilgi kartlarım" }).getAttribute("href")).toBe("/flashcardlar");
    expect(within(dialog).getByRole("link", { name: "Hazır podcast’ler" }).getAttribute("href")).toBe("/sinav-radyosu");
    const buy = within(dialog).getByText("Kredi al");
    expect(buy.closest("details")?.open).toBe(false);
    fireEvent.click(buy);
    expect(buy.closest("details")?.open).toBe(true);
    expect(within(dialog).getByRole("link", { name: "Paketleri İncele" }).getAttribute("href")).toContain("/pay");
  });

  it("cp:insufficient-credits olayı sayılarla açar; önerilen paket eksiği kapatan en küçük", () => {
    render(<InsufficientCreditsHost />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => {
      window.dispatchEvent(new CustomEvent(INSUFFICIENT_CREDITS_EVENT, { detail: { required: 250, available: 40, deficit: 210 } }));
    });
    const dialog = screen.getByRole("dialog", { name: "Yetersiz Kredi" });
    expect(dialog.textContent).toContain("Bu işlem için 250 Kredi gerekiyor; bakiyen 40 Kredi.");
    const numbers = within(dialog).getByTestId("credit-shortfall").textContent;
    expect(numbers).toContain("Bakiyen40 Kredi");
    expect(numbers).toContain("Gereken250 Kredi");
    expect(numbers).toContain("Eksik210 Kredi");
    const showPackages = within(dialog).getByText("Kredi al");
    expect(showPackages.closest("details")?.open).toBe(false);
    fireEvent.click(showPackages);
    expect(showPackages.closest("details")?.open).toBe(true);
    // 210 eksik → 600'lük paket önerilir (marka düğmesi); 200'lük zayıf.
    expect(within(dialog).getByRole("link", { name: "600 Ek Kredi Al (₺599)" }).className).toContain("cx-brand");
    expect(within(dialog).getByRole("link", { name: "200 Ek Kredi Al (₺199)" }).className).toContain("cx-weak");
    expect(within(dialog).getByRole("link", { name: "Paketleri İncele" }).getAttribute("href")).toContain("#paketler");
    expect(dialog.textContent).not.toMatch(/Plus'ta|yenilenene kadar|Pazartesi|haftalık/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("istek gözlemcisi: 402 INSUFFICIENT_CREDITS (ve eski kod) pencereyi açar; başka 402 açmaz", async () => {
    respond = (url) => {
      if (url.startsWith("/api/credits/wallet")) return json({ wallet: SUMMARY });
      if (url === "/api/learning/test") return json({ code: "INSUFFICIENT_CREDITS", required: 5, available: 2, deficit: 3 }, 402);
      if (url === "/api/learning/eski") return json({ code: "insufficient_credits", error: "x" }, 402);
      return json({ code: "free_included_limit" }, 402);
    };
    startCreditListeners();
    render(<InsufficientCreditsHost />);

    await act(async () => {
      await window.fetch("/api/learning/baska", { method: "POST" });
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      const response = await window.fetch("/api/learning/test", { method: "POST" });
      // Gözlem cevabı değiştirmez: çağıran yine 402 gövdesini okur.
      expect(response.status).toBe(402);
      expect(((await response.json()) as { code: string }).code).toBe("INSUFFICIENT_CREDITS");
    });
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Yetersiz Kredi" })).toBeTruthy());
    expect(screen.getByRole("dialog").textContent).toContain("Bu işlem için 5 Kredi gerekiyor; bakiyen 2 Kredi.");
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));

    await act(async () => {
      await window.fetch("/api/learning/eski", { method: "POST" });
    });
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Yetersiz Kredi" })).toBeTruthy());
  });

  it("bileşen kapısı (CreditGate) paket dilini yazmaz; ödeme dönüşü kapının sayfasına; geri sayım yok", () => {
    render(
      <CreditGate
        open
        onOpenChange={() => undefined}
        message="Bu çalışma Plus'ta. Ücretsiz hesapta ilk dersin açık."
        returnPath="/deneme-sinavlari/hazirlik-1/sinav-sabahi"
        isPremium={false}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Yetersiz Kredi" });
    expect(dialog.textContent).not.toContain("Plus'ta");
    expect(dialog.textContent).toContain("Bu işlem için yeterli kredin yok.");
    const buy = within(dialog).getByRole("link", { name: "200 Ek Kredi Al (₺199)" });
    expect(decodeURIComponent(buy.getAttribute("href")!)).toContain("returnTo=/deneme-sinavlari/hazirlik-1/sinav-sabahi");
    expect(dialog.textContent).not.toMatch(/yenilen|saat|dakika kaldı/i);
  });

  it("paket dili taşımayan sebep (günlük güvenlik sınırı) olduğu gibi yazılır", () => {
    render(
      <CreditGate open onOpenChange={() => undefined} message="Bugün çok sayıda çalışma adımı açtın; günlük güvenlik sınırı doldu." />,
    );
    expect(screen.getByRole("dialog", { name: "Yetersiz Kredi" }).textContent).toContain("günlük güvenlik sınırı doldu");
  });
});

describe("/pay: paketler ve Ek Kredi", () => {
  const PLANS = [
    { id: "w", slug: "plus-haftalik", name: "Sınav Haftası", description: null, price_try: 34900, credit_amount: 350, is_premium: true, billing_period: "weekly", tier: "plus", period_days: 7 },
    { id: "p", slug: "plus-aylik", name: "Plus", description: null, price_try: 59900, credit_amount: 600, is_premium: true, billing_period: "monthly", tier: "plus", period_days: 30 },
    { id: "s", slug: "sigma-aylik", name: "Sigma", description: null, price_try: 199900, credit_amount: 2200, is_premium: true, billing_period: "monthly", tier: "sigma", period_days: 30 },
    { id: "t2", slug: "ek-kredi-200", name: "200 Ek Kredi", description: null, price_try: 19900, credit_amount: 200, is_premium: false, billing_period: "one_time", tier: null, period_days: null },
    { id: "t6", slug: "ek-kredi-600", name: "600 Ek Kredi", description: null, price_try: 59900, credit_amount: 600, is_premium: false, billing_period: "one_time", tier: null, period_days: null },
  ];

  it("dört kart, Ek Kredi Paketleri (Süresiz) ve kredi tablosu; eski vaatler yok", () => {
    const { container } = render(<SubscriptionCards plans={PLANS} embedded checkoutEnabled />);
    const text = container.textContent ?? "";
    expect(screen.getByTestId("plan-free").textContent).toContain("Ücretsiz Başlangıç");
    expect(screen.getByTestId("plan-free").textContent).toContain("25 Kredi Hediye");
    expect(screen.getByTestId("plan-work-week").textContent).toBe("₺349 / 7 gün · 350 Kredi");
    expect(screen.getByTestId("plan-work-plus").textContent).toBe("₺599 / ay · 600 Kredi");
    expect(screen.getByTestId("plan-work-sigma").textContent).toBe("₺1.999 / ay · 2.200 Kredi");
    expect(text).toContain("Ek Kredi Paketleri (Süresiz)");
    expect(screen.getByTestId("topup-ek-kredi-200").textContent).toContain("200 Ek Kredi");
    expect(screen.getByTestId("topup-ek-kredi-600").textContent).toContain("600 Ek Kredi");
    expect(screen.getByTestId("pay-credit-table").textContent).toContain("Hangi özellik kaç kredi?");
    for (const banned of ["İlk ders ücretsiz", "Kart gerekmez", "7.200", "~200 ders", "310 test", "4.350 sohbet", "Plus'a özel", "Sadece Plus"]) {
      expect(text, banned).not.toContain(banned);
    }
  });

  it("8.3 · süre ve kullanım değişince kart, gerekçe ve satın alma adı birlikte değişir, fiyat ve kredi sabit kalır", () => {
    const now = Date.parse("2026-12-29T12:00:00+03:00");
    const offers = (daily: number) => <SubscriptionCards embedded checkoutEnabled plans={PLANS}
      forecast={usageForecast(Array.from({ length: 7 }, (_, day) => ({
        amount: daily, created_at: new Date(now - (day + 1) * 86_400_000).toISOString(),
      })), "v2", now)} />;
    const page = render(offers(50));
    const check = (need: number, name?: string, id?: string) => {
      const reason = screen.getByText(/Son 7 günlük kullanımına göre/).textContent;
      expect(reason).toContain(need + " kredi gerekir");
      expect(screen.getByTestId("plan-work-week").textContent).toBe("₺349 / 7 gün · 350 Kredi");
      expect(screen.getByTestId("plan-work-plus").textContent).toBe("₺599 / ay · 600 Kredi");
      expect(screen.getByTestId("plan-work-sigma").textContent).toBe("₺1.999 / ay · 2.200 Kredi");
      if (!name) {
        expect(screen.queryByText("Önerilen")).toBeNull();
        expect(reason).toContain("tek bir paket yok");
        return;
      }
      expect(reason).toContain("en uygun paket " + name);
      const card = screen.getByTestId("plan-" + id);
      expect(card.contains(screen.getByText("Önerilen"))).toBe(true);
      expect(within(card).getByRole("button", { name: name + " paketini al" })).toBeTruthy();
    };
    check(350, "Go", "week");
    page.rerender(offers(51));
    check(357, "Pro", "plus");
    fireEvent.change(screen.getByRole("combobox", { name: "Çalışma süren" }), { target: { value: "30" } });
    check(1530, "Elite", "sigma");
    page.rerender(offers(74));
    check(2220);
    expect(requests.some(url => url.includes("/payments/"))).toBe(false);
  });

  it("hesabın tarifesi paket kapasitesine ve ücret tablosuna aynı anda yansır", () => {
    render(<SubscriptionCards plans={PLANS} forecast={usageForecast([], "v2")} />);
    expect(screen.getByTestId("plan-plus").textContent).toContain("100 ders, 20 podcast veya 50 deneme");
    const table = screen.getByTestId("credit-cost-table").textContent;
    for (const row of creditCostTable("v2")) expect(table, row.label).toContain(row.label + row.credits);
  });

  it("etkin paket: aynı ya da daha az kredili paket alınamaz; Ek Kredi her zaman alınır", () => {
    render(<SubscriptionCards plans={PLANS} embedded checkoutEnabled currentBadge="Plus" currentPlanSlug="plus-aylik" />);
    const button = (key: string) => screen.getByTestId(`plan-${key}`).querySelector<HTMLButtonElement>("[data-cx-main]")!;
    expect(button("week").disabled).toBe(true);
    expect(button("plus").disabled).toBe(true);
    expect(button("sigma").disabled).toBe(false);
    for (const slug of ["ek-kredi-200", "ek-kredi-600"]) {
      expect(screen.getByTestId(`topup-${slug}`).querySelector<HTMLButtonElement>("[data-topup]")!.disabled, slug).toBe(false);
    }
  });
});
