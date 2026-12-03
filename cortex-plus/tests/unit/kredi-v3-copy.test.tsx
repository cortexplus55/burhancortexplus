// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { StudentShellProvider } from "@/lib/student/student-shell-context";
import { UpgradeSheet } from "@/components/paywall/upgrade-sheet";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";

/*
  Kredi v3 yeniden incelemesi (24 Ekim 2026), metin bulguları:
  1. /krediler ücretsiz kartı cüzdandaki her bakiyeye "Hediye" diyordu; eski ek paket ya da promosyon da
     olabilir → "Ek hakkın".
  2. /krediler ücretsiz sayaç satırlarını gizleyince "Araçlar'daki test ve kartlar da bu haktan düşer" ve
     "Anlatarak öğren mesaj sayılır" kuralı sayfadan kayboldu.
  3. Yükseltme kapısı sayıları elle yazıyor, davet hediyesinin hesap doğrulama koşulunu söylemiyordu.
  4. Podcast oynatıcısı ücretsiz hesabın Plus reddine "hakkın yetmedi · Hakkını gör" diyordu.
*/

vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari/prep-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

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
    canSpend: false,
    isAdmin: false,
    resetsAtLabel: "2 Kasım 2026 00:00",
    periodKind: "daily",
    usedPercent: 0,
    extraPercent: null,
    ...over,
  };
}

const free = account();
const plus = account({ audience: "plus", isPremium: true, showsUpgradeChrome: false, subscriptionBadge: "Plus", periodKind: "monthly" });

function inShell(acc: StudentAccountContext, node: ReactNode) {
  return render(<StudentShellProvider account={acc}>{node}</StudentShellProvider>);
}

describe("/krediler: Kredi & Kullanım (3 Aralık 2026, Merkezi Kredi)", () => {
  const page = read("src/app/krediler/page.tsx");

  it("eski sayaç kartı (haftalık ders, günlük mesaj, fotoğraf) yok; iki havuz ve tarife tek gövdeden", () => {
    expect(page).not.toMatch(/FirstLessonRow|freeExtraLine|FREE_METER_ROW|Bu haftaki ders|Bugünkü sohbet mesajı/);
    expect(page).toContain("<CreditUsageBody");
    expect(page).toContain('title="Kredi & Kullanım"');
  });
});

describe("yükseltme kapısı artık tek pencere: Yetersiz Kredi", () => {
  it("UpgradeSheet 'Plus'a yükselt', geri sayım ve haftalık hak yazmaz; Ek Kredi ve paket seçenekleri", () => {
    const { container } = inShell(free, <UpgradeSheet open onOpenChange={() => undefined} message="Hakkın doldu." />);
    const dialog = screen.getByRole("dialog", { name: "Yetersiz Kredi" });
    expect(dialog.textContent).not.toMatch(/Plus'a yükselt|Plus'ta açık|yenilenene kadar|haftalık/);
    expect(container.querySelector('a[data-pack="ek-kredi-200"]')?.textContent).toBe("200 Ek Kredi Al (₺199)");
    expect(container.querySelector('a[data-pack="ek-kredi-600"]')?.textContent).toBe("600 Ek Kredi Al (₺599)");
    expect(screen.getByRole("link", { name: "Paketleri İncele" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
  });
});

/** `/api/learning/podcast/audio` akışı: tek bir hata olayı. */
function streamedError(code: string) {
  const bytes = new TextEncoder().encode(`${JSON.stringify({ type: "error", code })}\n`);
  let sent = false;
  return {
    status: 200,
    ok: true,
    json: async () => null,
    body: {
      getReader: () => ({
        read: async () => {
          if (sent) return { done: true, value: undefined };
          sent = true;
          return { done: false, value: bytes };
        },
      }),
    },
  };
}

const chapters = [
  {
    title: "Giriş",
    lines: [
      { speaker: "ada", text: "Merhaba, bugün devletin unsurlarını konuşuyoruz." },
      { speaker: "kerem", text: "Üç unsur vardı, değil mi?" },
    ],
  },
];

async function renderPlayer(acc: StudentAccountContext, response: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => response));
  const view = inShell(acc, <ExamPodcastPlayer title="Podcast" chapters={chapters} onFinish={() => undefined} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return view;
}

describe("podcast oynatıcısı Plus reddini hesaba göre söyler (#4)", () => {
  it("ücretsiz hesap: akıştaki premium_required → 'Sesli dinleme Plus'ta', /pay", async () => {
    const { container } = await renderPlayer(free, streamedError("premium_required"));
    expect(container.textContent).toContain("Sesli dinleme Plus'ta; bölümleri metinden okuyabilirsin.");
    expect(container.textContent).not.toContain("hakkın yetmedi");
    const link = screen.getByRole("link", { name: "Plus'a geç" });
    expect(link.getAttribute("href")).toBe("/pay");
    expect(container.querySelector('a[href="/krediler"]')).toBeNull();
  });

  it("ücretsiz hesap: 402 premium_required de aynı", async () => {
    const { container } = await renderPlayer(free, { status: 402, ok: false, json: async () => ({ code: "premium_required" }) });
    expect(container.textContent).toContain("Sesli dinleme Plus'ta");
    expect(screen.getByRole("link", { name: "Plus'a geç" }).getAttribute("href")).toBe("/pay");
  });

  it("abone: eski cümle ve /krediler kalır", async () => {
    const { container } = await renderPlayer(plus, { status: 402, ok: false, json: async () => ({ code: "premium_required" }) });
    expect(container.textContent).toContain("Bu seslendirme için hakkın yetmedi.");
    expect(container.textContent).not.toContain("Sesli dinleme Plus'ta");
    expect(screen.getByRole("link", { name: "Hakkını gör" }).getAttribute("href")).toBe("/krediler");
  });

  it("abone: hakkı bitince yine ek paket, Plus satılmaz", async () => {
    const { container } = await renderPlayer(plus, streamedError("insufficient_credits"));
    expect(container.textContent).toContain("Bu ayki seslendirme hakkın doldu.");
    expect(screen.getByRole("link", { name: "Ek paket al" }).getAttribute("href")).toBe("/pay"); // 6 Kasım 2026: /paketler → /pay (yönlendirme turu yok)
  });
});
