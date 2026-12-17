// @vitest-environment jsdom
/*
  P6 (17 Aralık 2026, denetim planı): Sınavlar listesi taranabilir satır kartları. Bayrak `ui.v2.sinavlar` (kapalı).
  Kabul: liste kartlarında tek yüzey; silme yanlışlıkla tetiklenmez ("…" menüsü ya da sola kaydırma, ikisi de onaylı);
  yüzdeler tek biçimde ("%75"). Bayrak kapalıyken bugünkü görünüm.
*/
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));

import { ParityExamPrep, type ExamPrepCard } from "@/components/parity/exam-prep";
import { PREP_ROW_PROGRESS_LABEL } from "@/components/parity/prep-row-card";
import { clampPercent, trPercent } from "@/lib/format/percent";
import { examCardProgressLine } from "@/lib/mobile/exam-list";
import { UI_V2_KEYS } from "@/lib/ui-v2/flags";

const read = (path: string) => readFileSync(path, "utf8");

const CARDS: ExamPrepCard[] = [
  {
    id: "p1",
    title: "Biyoloji: Hücre bölünmeleri",
    examType: "YKS",
    progressPct: 34.4,
    daysLabel: "12 gün kaldı",
    topicsDone: 2,
    topicsTotal: 6,
    targetScore: 80,
    dated: true,
    continueHref: "/deneme-sinavlari/p1",
    next: { kind: "podcast", kindLabel: "Podcast Dinle", heading: "Mayoz bölünme", minutes: 6, href: "/deneme-sinavlari/p1/dugum/n4" },
  },
  {
    id: "p2",
    title: "Matematik: Fonksiyonlar",
    examType: "Okul",
    progressPct: 0,
    daysLabel: "Yola başla",
    topicsDone: 0,
    topicsTotal: 4,
    targetScore: null,
    continueHref: "/deneme-sinavlari/p2",
    next: null,
  },
];

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 404 }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("yüzde tek yardımcıdan", () => {
  it("Türkçe biçim, yuvarlanır ve 0-100'e çekilir", () => {
    expect(trPercent(75)).toBe("%75");
    expect(trPercent(34.4)).toBe("%34");
    expect(trPercent(-3)).toBe("%0");
    expect(trPercent(140)).toBe("%100");
    expect(trPercent(Number.NaN)).toBe("%0");
    expect(clampPercent(99.6)).toBe(100);
  });

  it("uygulamadaki listenin satırı aynı yardımcıdan, çıktı bugünkü gibi", () => {
    expect(examCardProgressLine(34, 80)).toBe("%34 tamamlandı · Hedef %80");
    expect(examCardProgressLine(0, null)).toBe("%0 tamamlandı");
  });
});

describe("bayrak açıkken satır kartları", () => {
  function renderRows() {
    return render(<ParityExamPrep cards={CARDS} userId={null} rowCards />);
  }

  it("tek yüzey: satır kartı, büyük yüzde ve alt etiket; iç yüzey, alt bant ve tutamak yok", () => {
    const { container } = renderRows();
    const rows = container.querySelectorAll(".cx-prep-row");
    expect(rows).toHaveLength(2);
    expect(container.querySelector(".cp-prep-card, .cp-prep-card-foot, .cp-prep-meter-knob")).toBeNull();
    const first = rows[0] as HTMLElement;
    expect(first.querySelector(".cx-prep-row-subject")?.textContent).toBe("YKS");
    expect(first.querySelector(".cx-prep-row-score strong")?.textContent).toBe("%34");
    expect(first.querySelector(".cx-prep-row-score small")?.textContent).toBe(PREP_ROW_PROGRESS_LABEL);
    expect(first.querySelector(".cx-prep-row-main")?.getAttribute("href")).toBe("/deneme-sinavlari/p1/dugum/n4");
    // Hedef: 6 px çubukta ince çentik; ekran okuyucuda hedef yazılı.
    expect((first.querySelector(".cx-prep-row-bar b") as HTMLElement | null)?.style.left).toBe("80%");
    expect(first.textContent).toContain("Hedef puan %80");
    expect((rows[1] as HTMLElement).querySelector(".cx-prep-row-bar b")).toBeNull();
  });

  it("emoji karolar yerine ikonlu bölümlü seçici (aynı üç sayfa)", () => {
    const { container } = renderRows();
    expect(container.querySelector(".cp-catalog-tiles")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Hazır hazırlıklar" });
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/deneme-sinavlari/okulum",
      "/deneme-sinavlari/mufredat",
      "/deneme-sinavlari/resmi",
    ]);
    expect(nav.querySelectorAll("svg")).toHaveLength(3);
  });

  it("silme yalnız '…' menüsünden ve onay penceresiyle; menü Esc ile kapanır", () => {
    renderRows();
    expect(screen.queryByRole("menuitem", { name: /Hazırlığı sil/ })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const more = screen.getByRole("button", { name: "Seçenekler: Biyoloji: Hücre bölünmeleri" });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: /Hazırlığı sil/ }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("alertdialog").textContent).toContain("Biyoloji: Hücre bölünmeleri");
    // Onaylanmadan silme isteği gitmez.
    expect((globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.some(([url, init]) => String(url).includes("/details") && (init as RequestInit | undefined)?.method === "DELETE")).toBe(false);
  });

  it("telefonda sola kaydırınca 'Sil' çıkar ve aynı onayı açar; dokunuş kartı açmaz", () => {
    const { container } = renderRows();
    const row = container.querySelector(".cx-prep-row") as HTMLElement;
    const track = row.querySelector(".cx-prep-row-track") as HTMLElement;
    fireEvent.pointerDown(track, { pointerType: "touch", clientX: 300, clientY: 100 });
    fireEvent.pointerMove(track, { pointerType: "touch", clientX: 230, clientY: 104 });
    fireEvent.pointerUp(track, { pointerType: "touch", clientX: 230, clientY: 104 });
    expect(row.hasAttribute("data-swiped")).toBe(true);
    const link = row.querySelector(".cx-prep-row-main") as HTMLAnchorElement;
    // fireEvent: olay engellendiyse false döner.
    expect(fireEvent.click(link)).toBe(false);
    expect(row.hasAttribute("data-swiped")).toBe(false);
    // Yeniden kaydır, "Sil"e dokun: onay penceresi.
    fireEvent.pointerDown(track, { pointerType: "touch", clientX: 300, clientY: 100 });
    fireEvent.pointerMove(track, { pointerType: "touch", clientX: 230, clientY: 102 });
    fireEvent.pointerUp(track, { pointerType: "touch", clientX: 230, clientY: 102 });
    fireEvent.click(screen.getByRole("button", { name: "Hazırlığı sil: Biyoloji: Hücre bölünmeleri" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("dikey kaydırma kartı kaydırmaz; fare sürüklemesi de", () => {
    const { container } = renderRows();
    const row = container.querySelector(".cx-prep-row") as HTMLElement;
    const track = row.querySelector(".cx-prep-row-track") as HTMLElement;
    fireEvent.pointerDown(track, { pointerType: "touch", clientX: 300, clientY: 100 });
    fireEvent.pointerMove(track, { pointerType: "touch", clientX: 260, clientY: 220 });
    expect(row.hasAttribute("data-swiped")).toBe(false);
    fireEvent.pointerDown(track, { pointerType: "mouse", clientX: 300, clientY: 100 });
    fireEvent.pointerMove(track, { pointerType: "mouse", clientX: 200, clientY: 100 });
    expect(row.hasAttribute("data-swiped")).toBe(false);
  });
});

describe("bayrak kapalıyken bugünkü görünüm", () => {
  it("eski kartlar, 3B karolar ve köşedeki silme düğmesi", () => {
    const { container } = render(<ParityExamPrep cards={CARDS} userId={null} />);
    expect(container.querySelector(".cx-prep-row, .cx-catalog-seg")).toBeNull();
    expect(container.querySelectorAll(".cp-prep-card")).toHaveLength(2);
    expect(container.querySelector(".cp-catalog-tiles")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hazırlığı sil: Biyoloji: Hücre bölünmeleri" })).toBeTruthy();
  });
});

describe("sayfa ve bayrak", () => {
  it("sayfa bayrağı okur; yeni görünümde tepedeki gün bandı yok; anahtar tanımlı", () => {
    const page = read("src/app/deneme-sinavlari/page.tsx");
    expect(page).toContain('uiV2("sinavlar", user.id)');
    expect(page).toContain("countdown={rowCards ? null : countdown}");
    expect(page).toContain("rowCards={rowCards}");
    expect(UI_V2_KEYS).toContain("sinavlar");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.sinavlar"');
  });
});
