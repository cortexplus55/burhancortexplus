// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { HOME_SEND_EVENT } from "@/lib/ui/home-events";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { FOUNDER_CREDIT_LABEL } from "@/lib/credits/chip-label";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari/x/dugum/y",
  useRouter: () => ({ replace: vi.fn(), push, refresh: vi.fn() }),
}));

vi.mock("@/components/parity/gamification", () => ({
  readStreakFromStorage: () => 0,
  GamificationGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/parity/parity-dialog-host", () => ({
  ParityDialogHost: () => null,
  MenuDialogUrlSync: () => null,
}));

vi.mock("@/components/paywall/plus-limit-banner", () => ({
  PlusLimitBanner: () => null,
}));

vi.mock("@/components/paywall/promo-banner", () => ({
  PromoBanner: () => null,
}));

vi.mock("@/components/parity/exam-chat-menu", () => ({
  ExamChatMenu: () => null,
}));

import { ParitySorShell } from "@/components/parity/sor-shell";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function account(over: Partial<StudentAccountContext> = {}): StudentAccountContext {
  return {
    audience: "free",
    balance: 8,
    freeAllowanceRemaining: 0,
    isPremium: true,
    showsUpgradeChrome: false,
    subscriptionBadge: "Plus",
    subscriptionAllowance: null,
    subscriptionPeriodEnd: null,
    canSpend: true,
    isAdmin: false,
    resetsAtLabel: "26 Eylül 2026 03:00",
    periodKind: "monthly",
    usedPercent: 0,
    extraPercent: null,
    ...over,
  };
}

/*
  13 Kasım 2026 (kabuk, ürün sahibinin kararı): bütün öğrenci sayfalarında ana ekranın üst çubuğu. Kurucu çipi
  ("Kurucu · Sınırsız") ve plan rozeti çubukta yok (renk disiplini: Plus'ta rozet yok); seri kredi gibi görünmez.
  Önceki kural (14: sınav ve uygulama kabuğunda kurucu çipi) bilerek değişti.
*/
describe("sor-shell kurucu", () => {
  for (const chrome of ["exam", "app", "focus"] as const) {
    it(`${chrome} kabuğunda yeni üst çubuk; kurucu çipi yok, seri kredi gibi görünmez`, () => {
      const { container } = render(
        <ParitySorShell
          userInitial="K"
          streak={8}
          account={account({ isAdmin: true, canSpend: true, showsUpgradeChrome: false })}
          chrome={chrome}
        >
          <div>ders</div>
        </ParitySorShell>,
      );
      expect(container.querySelector("header.cx-home-top")).not.toBeNull();
      expect(container.querySelector(".cp-founder-chip")).toBeNull();
      expect(container.textContent).not.toContain(FOUNDER_CREDIT_LABEL);
      const streak = container.querySelector(".cx-home-streak");
      expect(streak?.getAttribute("aria-label")).toMatch(/Seri:\s*8/);
      expect(container.querySelector(".cp-sor-credit-chip")).toBeNull();
    });
  }

  it("oturum kabuğunda (ders, test, fiyat) çubuk ve logo yok; fiyatta tek cam kapat", () => {
    const session = render(
      <ParitySorShell userInitial="K" account={account()} chrome="session">
        <div>ders</div>
      </ParitySorShell>,
    );
    expect(session.container.querySelector("header")).toBeNull();
    expect(session.container.querySelector(".cx-home-logo")).toBeNull();
    expect(session.container.querySelector(".cp-sor-bottomnav")).toBeNull();
    expect(session.container.querySelector(".cx-shell-close")).toBeNull();
    session.unmount();
    const pay = render(
      <ParitySorShell userInitial="K" account={account()} chrome="session" closeHref="/ogretmen">
        <div>fiyat</div>
      </ParitySorShell>,
    );
    expect(pay.container.querySelector("header")).toBeNull();
    const close = pay.container.querySelector(".cx-shell-close");
    expect(close?.getAttribute("href")).toBe("/ogretmen");
    expect(close?.getAttribute("aria-label")).toBe("Kapat");
  });

  it("Başla (10 Aralık 2026, PR-4B): eylem listesini açar; Soru yaz, sohbet dinliyorsa aynı dokunuşta orada açılır", async () => {
    const { container } = render(
      <ParitySorShell userInitial="K" account={account()} chrome="app">
        <div>sınavlar</div>
      </ParitySorShell>,
    );
    push.mockClear();
    const start = container.querySelector(".cx-home-start")!;
    expect(start.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(start);
    expect(push).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Ne yapmak istersin?" });
    expect(start.getAttribute("aria-expanded")).toBe("true");
    const write = within(dialog).getByRole("link", { name: /Soru yaz/ });
    expect(write.getAttribute("href")).toBe("/ogretmen?gonder=yaz");
    const seen: string[] = [];
    const listen = (event: Event) => {
      seen.push((event as CustomEvent<{ kind: string }>).detail.kind);
      event.preventDefault();
    };
    window.addEventListener(HOME_SEND_EVENT, listen);
    const allowed = fireEvent.click(write);
    window.removeEventListener(HOME_SEND_EVENT, listen);
    expect(seen).toEqual(["yaz"]);
    expect(allowed).toBe(false);
  });

  it("alt sayfalarda içeriğin sol üstünde Geri; hazırlık sayfasının kendisinde ve oturumda yok", () => {
    const sub = render(
      <ParitySorShell userInitial="K" account={account()} chrome="focus" backHref="/deneme-sinavlari/p1">
        <div>podcast kurulumu</div>
      </ParitySorShell>,
    );
    const back = sub.container.querySelector(".cx-shell-back-link");
    expect(back?.getAttribute("href")).toBe("/deneme-sinavlari/p1");
    expect(back?.textContent).toContain("Geri");
    // Üst çubukta değil.
    expect(sub.container.querySelector("header .cx-shell-back-link")).toBeNull();
    sub.unmount();
    for (const props of [{ chrome: "focus" as const, minimalTop: true }, { chrome: "session" as const }]) {
      const other = render(
        <ParitySorShell userInitial="K" account={account()} backHref="/deneme-sinavlari" {...props}>
          <div>sayfa</div>
        </ParitySorShell>,
      );
      expect(other.container.querySelector(".cx-shell-back-link")).toBeNull();
      other.unmount();
    }
  });

  it("fiyatın Kapat düğmesi: uygulama içinde gelinmediyse ana ekrana gider", () => {
    const { container } = render(
      <ParitySorShell userInitial="K" account={account()} chrome="session" closeHref="/ogretmen">
        <div>fiyat</div>
      </ParitySorShell>,
    );
    push.mockClear();
    fireEvent.click(container.querySelector(".cx-shell-close")!);
    expect(push).toHaveBeenCalledWith("/ogretmen");
  });
});
