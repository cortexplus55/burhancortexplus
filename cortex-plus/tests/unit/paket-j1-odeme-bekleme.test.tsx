// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }) }));

const celebrate = vi.fn();
vi.mock("@/lib/ui/confetti", () => ({ celebrate: (...args: unknown[]) => celebrate(...args) }));

import { PaymentActivation, PAYMENT_STATUS_URL } from "@/components/billing/payment-activation";
import { examPrepNodeHref } from "@/lib/learning/exam-prep-hrefs";
import {
  ACTIVATION_POLL_INTERVAL_MS,
  ACTIVATION_POLL_WINDOW_MS,
  ACTIVATION_REDIRECT_MS,
  APP_HOME_PATH,
  RECENT_PAYMENT_WINDOW_MS,
  activationLoginHref,
  matchedPayment,
  parseOrderId,
  type ActivationStatus,
} from "@/lib/payments/activation";

const orderId = "cp" + "a".repeat(28);
const otherOrder = "cp" + "b".repeat(28);
const pending: ActivationStatus = {
  plus: false, plan: null, badge: null,
  payment: { orderId, status: "pending", forChild: false },
  purchase: { kind: "subscription", label: "Plus", credits: 600 },
};
const paid: ActivationStatus = {
  ...pending, plus: true, plan: "Plus Aylık", badge: "Plus",
  payment: { orderId, status: "paid", forChild: false },
};

function mockStatus(next: () => { status: number; body: unknown }) {
  const fetchMock = vi.fn(async (input: string | URL) => {
    expect(String(input)).toBe(`${PAYMENT_STATUS_URL}?siparis=${orderId}`);
    const { status, body } = next();
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Sahte saati ilerletir ve aradaki yanıtların işlenmesini bekler. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  replace.mockReset();
  celebrate.mockReset();
});

describe("ödeme dönüşü: Plus tanımlanana kadar yoklama", () => {
  it("açılışta hemen sorar, 1,5 sn'de bir yineler; Plus açılınca durur, kutlar ve uygulamaya geçer", async () => {
    let calls = 0;
    const fetchMock = mockStatus(() => {
      calls += 1;
      return { status: 200, body: calls < 4 ? pending : paid };
    });
    render(<PaymentActivation orderId={orderId} signedIn />);
    expect(screen.getByText("Ödemen kontrol ediliyor")).toBeTruthy();

    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Banka onayı bekleniyor")).toBeTruthy();
    await advance(ACTIVATION_POLL_INTERVAL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await advance(ACTIVATION_POLL_INTERVAL_MS * 2);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    expect(screen.getByText("Plus paketin hazır! 🎉")).toBeTruthy();
    expect(celebrate).toHaveBeenCalledTimes(1);
    const start = screen.getByRole("link", { name: /Hemen başla/ });
    expect(start.getAttribute("href")).toBe(APP_HOME_PATH);
    expect(replace).not.toHaveBeenCalled();

    await advance(ACTIVATION_REDIRECT_MS);
    expect(replace).toHaveBeenCalledWith(APP_HOME_PATH);

    // Açıldıktan sonra yoklama bitti: saat ilerlese de yeni istek yok.
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("20 sn'de açılmazsa sakin ekran: başarısız demez, makbuz ve destek bağlantısı verir, yoklama durur", async () => {
    const fetchMock = mockStatus(() => ({ status: 200, body: pending }));
    const { container } = render(<PaymentActivation orderId={orderId} signedIn />);

    await advance(ACTIVATION_POLL_WINDOW_MS - 1);
    expect(screen.queryByText("Banka onayı biraz uzadı")).toBeNull();
    const before = fetchMock.mock.calls.length;
    expect(before).toBeGreaterThanOrEqual(13);
    expect(before).toBeLessThanOrEqual(14);

    await advance(1);
    expect(screen.getByText("Banka onayı biraz uzadı")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tekrar kontrol et/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Makbuzlarım" }).getAttribute("href")).toBe("/odemeler");
    expect(screen.getByRole("link", { name: "Destek" }).getAttribute("href")).toBe("/destek");
    expect(container.textContent ?? "").not.toMatch(/başarısız|başarılamadı|reddedildi|hata/i);
    expect(celebrate).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();

    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("takılan istek 20 sn'yi uzatmaz; sunucu hatası ve ağ kopması öğrenciye gösterilmez", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn((_input: string, init?: RequestInit) => {
      calls += 1;
      if (calls === 1) return Promise.reject(new TypeError("Failed to fetch"));
      if (calls === 2) return Promise.resolve(new Response("{}", { status: 503 }));
      // Hiç dönmeyen istek: yalnız iptal sinyaliyle biter.
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(ACTIVATION_POLL_INTERVAL_MS * 2);
    expect(screen.getByText("Ödemen kontrol ediliyor")).toBeTruthy();
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(screen.getByText("Ödeme durumuna ulaşamadık")).toBeTruthy();
  });

  it("'Tekrar kontrol et' yoklamayı baştan başlatır ve Plus gelince yine kutlar", async () => {
    let activated = false;
    const fetchMock = mockStatus(() => ({ status: 200, body: activated ? paid : pending }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(screen.getByText("Banka onayı biraz uzadı")).toBeTruthy();
    const afterFirstRound = fetchMock.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: /Tekrar kontrol et/ }));
    expect(screen.getByText("Ödemen kontrol ediliyor")).toBeTruthy();
    await advance(0);
    expect(fetchMock.mock.calls.length).toBe(afterFirstRound + 1);

    // Yeni tur kendi 20 sn'sini alır: ilk turun süresi saymaz.
    await advance(ACTIVATION_POLL_WINDOW_MS - ACTIVATION_POLL_INTERVAL_MS);
    expect(screen.queryByText("Banka onayı biraz uzadı")).toBeNull();

    activated = true;
    await advance(ACTIVATION_POLL_INTERVAL_MS);
    expect(screen.getByText("Plus paketin hazır! 🎉")).toBeTruthy();
    expect(celebrate).toHaveBeenCalledTimes(1);
    await advance(ACTIVATION_REDIRECT_MS);
    expect(replace).toHaveBeenCalledWith(APP_HOME_PATH);
  });

  it("ders ödemesi doğrulanınca seçimi bekler, süre dolunca ders veya harcama başlamaz", async () => {
    const href = examPrepNodeHref("prep", "node");
    mockStatus(() => ({ status: 200, body: paid }));
    render(<PaymentActivation orderId={orderId} signedIn homeHref={href} />);
    await advance(ACTIVATION_REDIRECT_MS * 2);
    expect(screen.getByRole("link", { name: "Derse devam et" }).getAttribute("href")).toBe(href);
    expect(replace).not.toHaveBeenCalled();
    expect(celebrate).toHaveBeenCalledTimes(1);
  });

  it("hesabın Plus rozetinden bağımsız olarak siparişin Sigma etiketi yazılır", async () => {
    mockStatus(() => ({ status: 200, body: { ...paid, purchase: { kind: "subscription", label: "Sigma", credits: 2200 } } }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(0);
    expect(screen.getByText("Sigma paketin hazır! 🎉")).toBeTruthy();
  });
});

describe("ödeme dönüşü: oturum yok", () => {
  it("sunucu oturum görmediyse hiç sormaz; giriş bağlantısı aynı ekrana döner", async () => {
    const fetchMock = mockStatus(() => ({ status: 200, body: paid }));
    render(<PaymentActivation orderId={orderId} signedIn={false} />);
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Ödeme durumunu görmek için giriş yap")).toBeTruthy();
    const login = screen.getByRole("link", { name: /Giriş yap/ });
    const href = login.getAttribute("href") ?? "";
    expect(href.startsWith("/giris?next=")).toBe(true);
    expect(decodeURIComponent(href.slice("/giris?next=".length))).toBe("/odeme/basarili");
    expect(screen.getByRole("link", { name: "Destek" }).getAttribute("href")).toBe("/iletisim");
  });

  it("yoklama sırasında oturum düşerse (401) giriş ekranına geçer ve durur", async () => {
    const fetchMock = mockStatus(() => ({ status: 401, body: { error: "unauthorized" } }));
    render(<PaymentActivation orderId={orderId} signedIn returnPath={`/odeme/basarili?siparis=${orderId}`} />);
    await advance(0);
    expect(screen.getByRole("link", { name: /Giriş yap/ }).getAttribute("href")).toBe(
      activationLoginHref(`/odeme/basarili?siparis=${orderId}`),
    );
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("yalnız aynı sipariş için onay", () => {
  const now = Date.parse("2026-10-31T12:00:00.000Z");
  const row = { merchant_oid: orderId, status: "paid", beneficiary_user_id: "u1", plan_id: "p", created_at: new Date(now).toISOString() };

  it("başka siparişi, iki saati geçmiş ödemeyi, geçersiz tarihi ve bilinmeyen durumu reddeder", () => {
    expect(matchedPayment(row, otherOrder, "u1", now)).toBeNull();
    expect(matchedPayment(row, orderId, "u1", now + RECENT_PAYMENT_WINDOW_MS + 1)).toBeNull();
    expect(matchedPayment(row, orderId, "u1", now - 1)).toBeNull();
    expect(matchedPayment({ ...row, created_at: "" }, orderId, "u1", now)).toBeNull();
    expect(matchedPayment({ ...row, status: "ok" }, orderId, "u1", now)).toBeNull();
    expect(matchedPayment(row, orderId, "u1", now)).toEqual(paid.payment);
    expect(parseOrderId([orderId, orderId])).toBeNull();
  });

  it("eski dönüş bağlantısından üyeliğe bakarak kutlama yapmaz", async () => {
    const fetchMock = mockStatus(() => ({ status: 200, body: paid }));
    render(<PaymentActivation orderId={null} signedIn />);
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Siparişi doğrulayamadık")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Makbuzlarım" })).toBeTruthy();
    expect(celebrate).not.toHaveBeenCalled();
  });

  it.each([
    [null, "Siparişi doğrulayamadık"],
    [{ ...paid.payment, orderId: otherOrder }, "Siparişi doğrulayamadık"],
    [{ ...paid.payment, status: "refunded" }, "Ödemen iade edildi"],
    [{ ...paid.payment, status: "failed" }, "Ödeme tamamlanmadı"],
  ] as const)("Plus açıkken de %j ile kutlama veya yönlendirme yok", async (payment, message) => {
    const fetchMock = mockStatus(() => ({ status: 200, body: { ...paid, payment } }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(ACTIVATION_POLL_WINDOW_MS);
    expect(screen.getByText(message)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(celebrate).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("ödeme gelmeden mevcut Plus ya da önceki siparişin zamanlayıcısı yönlendiremez", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith(orderId)
      ? paid
      : { ...pending, plus: true, payment: { ...pending.payment, orderId: otherOrder } })));
    const { rerender } = render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(0);
    expect(celebrate).toHaveBeenCalledTimes(1);
    rerender(<PaymentActivation orderId={otherOrder} signedIn />);
    await advance(ACTIVATION_REDIRECT_MS);
    expect(screen.getByText("Banka onayı bekleniyor")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(celebrate).toHaveBeenCalledTimes(1);
  });

  it("veli ödemesinin gerçek alıcısını gösterir", async () => {
    mockStatus(() => ({ status: 200, body: { ...paid, plus: false, payment: { ...paid.payment, forChild: true } } }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(0);
    expect(screen.getByText("Plus öğrencinin hesabında! 🎉")).toBeTruthy();
  });

  it("ürün okunamazsa yalnız ödeme onayını gösterir", async () => {
    mockStatus(() => ({ status: 200, body: { ...paid, purchase: null } }));
    render(<PaymentActivation orderId={orderId} signedIn />);
    await advance(0);
    expect(screen.getByText("Ödemen onaylandı")).toBeTruthy();
    expect(screen.queryByText(/Plus/)).toBeNull();
  });
});

describe("durum ucu ve sayfa", () => {
  it("uç oturum ister, yalnız okur ve önbelleğe girmez", async () => {
    vi.resetModules();
    const row = { merchant_oid: orderId, status: "paid", created_at: new Date().toISOString() };
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({ data: row, error: null })),
    };
    const service = { from: vi.fn(() => query) };
    const withUser = vi.fn(async () => ({ ok: true, ctx: { userId: "u1", service } }));
    vi.doMock("@/lib/api/guards", () => ({ withUser }));
    vi.doMock("@/lib/billing/entitlements", () => ({
      getUserEntitlements: vi.fn(async () => ({ isPremium: true, planName: "Plus Aylık", badge: "Plus" })),
    }));
    const { GET } = await import("@/app/api/payments/status/route");
    const res = await GET(new Request(`https://cortexplus.app/api/payments/status?siparis=${orderId}`));
    expect(withUser).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({ scope: "payment-status" }));
    expect(service.from).toHaveBeenCalledWith("payments");
    expect(query.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(query.eq).toHaveBeenCalledWith("merchant_oid", orderId);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    // Merkezi Kredi (3 Aralık 2026): ödemenin türü de döner; satırda plan yoksa `purchase` boş.
    expect(await res.json()).toEqual({ plus: true, plan: "Plus Aylık", badge: "Plus", payment: paid.payment, purchase: null });
    vi.doUnmock("@/lib/api/guards");
    vi.doUnmock("@/lib/billing/entitlements");
  });

  it("girişe dönerken yalnız tek siparişi ve güvenli iç yolu korur, adresin paket ipuçlarını kullanmaz", async () => {
    vi.doMock("@/lib/supabase/server", () => ({
      createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
    }));
    vi.doMock("@/components/parity/marketing", () => ({ ParityMarketingPage: () => null }));
    try {
      const { default: page } = await import("@/app/odeme/basarili/page");
      const donus = "/ogretmen?sekme=ders&konu=ses";
      const params = { siparis: orderId, donus, tur: "ek-kredi", miktar: "900", kaynak: "veli" };
      const result = await page({ searchParams: Promise.resolve(params) });
      expect(result.props.children.props).toEqual({
        signedIn: false,
        orderId,
        homeHref: donus,
        returnPath: `/odeme/basarili?siparis=${orderId}&donus=${encodeURIComponent(donus)}`,
      });
      const duplicate = await page({ searchParams: Promise.resolve({ siparis: [orderId, otherOrder], donus: "//example.invalid/" }) });
      expect(duplicate.props.children.props).toEqual({
        signedIn: false, orderId: null, homeHref: APP_HOME_PATH, returnPath: "/odeme/basarili",
      });
    } finally {
      vi.doUnmock("@/lib/supabase/server");
      vi.doUnmock("@/components/parity/marketing");
    }
  });

  it("sayfa Suspense sınırı kurmaz, her istekte çizilir; Ek Kredi de aynı ekranda doğrulanır", () => {
    const page = readFileSync("src/app/odeme/basarili/page.tsx", "utf8");
    expect(page).toContain('export const dynamic = "force-dynamic"');
    expect(page).not.toMatch(/<Suspense/);
    expect(existsSync("src/app/odeme/basarili/loading.tsx")).toBe(false);
    // Merkezi Kredi (3 Aralık 2026): Ek Kredi alımında başlık kredi miktarını söyler; adet vaadi yok.
    const component = readFileSync("src/components/billing/payment-activation.tsx", "utf8");
    expect(component).toContain("Ek Kredi");
    expect(component).not.toMatch(/~\d+ ders|ders hakkı/);
    const css = readFileSync("src/styles/payment-activation.css", "utf8");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
