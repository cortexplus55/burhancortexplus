// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SubscriptionCards } from "@/components/parity/subscription-cards";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const shell = readFileSync("src/styles/parity-shell.css", "utf8");
const upgrade = readFileSync("src/styles/upgrade-gate.css", "utf8");
const pricing = readFileSync("src/styles/parity-app.css", "utf8");
const cards = readFileSync("src/components/parity/subscription-cards.tsx", "utf8");
const chat = readFileSync("src/components/chat/chat-panel.tsx", "utf8");

const plans = [
  {
    id: "plus-month",
    name: "Plus Aylık",
    description: null,
    price_try: 59900,
    credit_amount: 100,
    is_premium: true,
    billing_period: "monthly",
    tier: "plus",
    period_days: 30,
  },
  {
    id: "sigma-month",
    name: "Sigma Aylık",
    description: null,
    price_try: 99900,
    credit_amount: 300,
    is_premium: true,
    billing_period: "monthly",
    tier: "sigma",
    period_days: 30,
  },
];

describe("öğretmen ekranında yükseltme kartı yazma alanının yanında değil (8 Kasım 2026)", () => {
  it("yan kart ve onun yerleşimi kalktı; sohbette Plus tanıtımı yok", () => {
    expect(chat).not.toContain("UpgradeAside");
    expect(chat).not.toContain("cp-sor-composer-upgrade");
    expect(chat).not.toContain("cp-sor-composer-zone--aside");
    expect(chat).not.toContain("cp-sor-upgrade-row");
    expect(shell).not.toContain("composer-zone--aside");
    expect(shell).not.toContain("cp-sor-composer-upgrade");
    expect(upgrade).not.toContain("ug-aside");
  });
});

describe("fiyatlandırma: paketler, Ek Kredi ve kredi tablosu (Merkezi Kredi, 3 Aralık 2026)", () => {
  it("geniş tablo yok; satın alma önce, sonra Ek Kredi, en sonda 'Hangi özellik kaç kredi?'", () => {
    // Paket kilidi yok: plan karşılaştırma tablosu kalktı, yerini kredi tablosu aldı (dar ekranda taşma yok).
    expect(cards).not.toContain("min-w-[36rem]");
    expect(cards).not.toContain("tier-compare-cards");
    expect(pricing).toContain("overflow-wrap: anywhere");

    render(<SubscriptionCards plans={plans} guestMode checkoutEnabled={false} />);

    expect(screen.queryByRole("button", { name: /Planların tüm farklarını gör/ })).toBeNull();
    const plus = screen.getByTestId("plan-plus");
    const sigma = screen.getByTestId("plan-sigma");
    const topups = screen.getByTestId("topup-section");
    const table = screen.getByTestId("pay-credit-table");
    expect(plus.compareDocumentPosition(topups) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(topups.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Sigma kartı katlanmaz; adı ve kredisi yazılı.
    expect(sigma.textContent).toContain("Sigma");
    expect(sigma.textContent).toMatch(/Kredi/);
    expect(table.textContent).toContain("Hangi özellik kaç kredi?");
    expect(document.querySelector(".tier-compare-table")).toBeNull();
  });
});
