// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { actionCreditCost, CREDIT_COSTS } from "@/lib/credits/config";
import {
  askBarText,
  HOME_CHIPS,
  homeChipHref,
  plusGroups,
  prepDayBadge,
  prepTabLabel,
  PLUS_ALL_TOOLS,
  type HomePrep,
} from "@/lib/mobile/home";
import { STUDIOS } from "@/lib/parity/studios";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => "/ogretmen" }));

vi.mock("@/lib/platform/native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/native")>()),
  triggerHaptic: vi.fn(async () => undefined),
}));

afterEach(cleanup);

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const PREP: HomePrep = {
  prepId: "p1",
  title: "Biyoloji · Hücre Bölünmeleri",
  subject: "Biyoloji",
  progressPct: 34,
  daysLeft: 12,
  steps: [
    { kind: "lesson", kindLabel: "Konu anlatımı", heading: "Mayoz bölünme", minutes: 12, href: "/deneme-sinavlari/p1/dugum/n1" },
    { kind: "quiz", kindLabel: "Konu testi", heading: "Mayoz bölünme", minutes: 8, href: "/deneme-sinavlari/p1/dugum/n2" },
  ],
  status: null,
};

describe("mobil ana ekran kuralları (saf)", () => {
  it("kalan gün rozeti: bugün, yarın, N gün; tarihsiz ve geçmişte rozet yok", () => {
    expect(prepDayBadge(0)).toBe("Bugün");
    expect(prepDayBadge(1)).toBe("Yarın");
    expect(prepDayBadge(12)).toBe("12 gün kaldı");
    expect(prepDayBadge(null)).toBeNull();
    expect(prepDayBadge(-1)).toBeNull();
  });

  it("kartın dosya sekmesi yüzde ve ders", () => {
    expect(prepTabLabel(PREP)).toBe("%34 · Biyoloji");
    expect(prepTabLabel({ ...PREP, subject: null })).toBe("%34");
  });

  it("öğretmenine sor çubuğu son konuşmanın konusunu anar, yoksa düz çağrı", () => {
    expect(askBarText("Hücre bölünmesi")).toBe("«Hücre bölünmesi» konusunda kaldığın yerden sor");
    expect(askBarText(null)).toBe("Öğretmenine sor");
    expect(askBarText("   ")).toBe("Öğretmenine sor");
  });

  it("hızlı çipler stüdyolara gider; video son çalışılan hazırlığın video sayfasına", () => {
    expect(HOME_CHIPS.map((chip) => chip.title)).toEqual([
      "Soru çöz",
      "Konu testi",
      "Kartlar",
      "Doğru/Yanlış",
      "Podcast",
      "Yazılı deneme",
      "Sözlü sınav",
    ]);
    for (const chip of HOME_CHIPS) {
      const studio = STUDIOS.find((item) => item.id === chip.id);
      expect(studio, chip.id).toBeTruthy();
      expect(homeChipHref(chip.id, "p1")).toBe(studio!.href);
    }
  });
});

describe('"+" eylem sayfasının grupları', () => {
  const groups = plusGroups("p1");

  it("sıra: Öğretmenine gönder, Çalışma planı, Ders ve tekrar, Kendini dene", () => {
    expect(groups.map((group) => group.title)).toEqual(["Öğretmenine gönder", "Çalışma planı", "Ders ve tekrar", "Kendini dene"]);
    expect(groups[0].items.map((item) => item.title)).toEqual(["Kamera", "Fotoğraflar", "Dosyalar", "Soru yaz"]);
    expect(groups[0].items.every((item) => item.href.startsWith("/ogretmen?gonder="))).toBe(true);
    expect(groups[1]).toMatchObject({ featured: true, items: [{ title: "Sınav hazırlığı kur", href: "/deneme-sinavlari/olustur" }] });
    expect(PLUS_ALL_TOOLS).toEqual({ title: "Tüm araçlar", href: "/araclar" });
  });

  it("her stüdyo satırının bedeli kredi tablosundan; radyo 0 Kredi", () => {
    const rows = [...groups[2].items, ...groups[3].items];
    const byId = new Map(rows.map((row) => [row.id, row.cost]));
    expect(byId.get("radyo")).toBe("0 Kredi");
    expect(byId.get("anlat")).toBe(`${CREDIT_COSTS.oral_exam} Kredi`);
    for (const row of rows) {
      const studio = STUDIOS.find((item) => item.id === row.id)!;
      if (studio.action) expect(row.cost, row.id).toBe(`${actionCreditCost(studio.action)} Kredi`);
      expect(row.cost, row.id).toMatch(/^\d+ Kredi$/);
    }
    expect(groups[2].items.map((item) => item.id)).toEqual(["flashcard", "podcast", "radyo", "video", "anlat"]);
    expect(groups[3].items.map((item) => item.id)).toEqual(["quiz", "dogru-yanlis", "sozlu", "yazili"]);
  });

  it("video son çalışılan hazırlığın video sayfasına; hazırlık yoksa hazırlıklara", () => {
    expect(groups[2].items.find((item) => item.id === "video")?.href).toBe("/deneme-sinavlari/p1/video");
    expect(plusGroups(null)[2].items.find((item) => item.id === "video")?.href).toBe("/deneme-sinavlari");
  });

  it("oyun, simülasyon ve paket kilidi yok", () => {
    const text = JSON.stringify(plusGroups(null));
    expect(text).not.toMatch(/oyun|simülasyon|Plus'a özel|Plus'ta/i);
  });
});

describe("mobil tema katmanı", () => {
  const css = read("src/styles/native-theme.css");

  it("her kural yalnız uygulamada (html.cx-native) geçerli", () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...body.matchAll(/([^{};]+)\{/g)].map((match) => match[1].trim()).filter((selector) => !selector.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(2);
    for (const selector of selectors) {
      // Üst düzey virgüller (":is(a, b)" içindekiler ve kaçışlı "\(" değil).
      const parts: string[] = [];
      let depth = 0;
      let current = "";
      for (let i = 0; i < selector.length; i += 1) {
        const char = selector[i];
        if (char === "\\") {
          current += char + (selector[i + 1] ?? "");
          i += 1;
          continue;
        }
        if (char === "(") depth += 1;
        if (char === ")") depth -= 1;
        if (char === "," && depth === 0) {
          parts.push(current);
          current = "";
        } else current += char;
      }
      parts.push(current);
      for (const part of parts) expect(part.trim(), part).toMatch(/^html\.cx-native/);
    }
  });

  it("birincil eylem beyaz hap; kurdele yalnız ilerleme ve vurguda", () => {
    expect(css).toMatch(/--cx-gradient-brand:\s*#ffffff;/);
    expect(css).toMatch(/--cx-text-on-brand:\s*#050506;/);
    expect(css).toMatch(/--cx-bg-0:\s*#050506;/);
    expect(css).toMatch(/--cx-gradient-signature:\s*var\(--cx-ribbon\)/);
  });

  it("kök düzen katmanı ve yazı tipi değişkenlerini yükler; yazı tipleri önden indirilmez (web kullanmaz)", () => {
    // 10 Aralık 2026 (PR-4B): tema bütün uygulama ekranlarına (yalnız html.cx-native altında).
    const layout = read("src/app/layout.tsx");
    expect(layout).toMatch(/import "@\/styles\/native-theme\.css";/);
    expect(layout).toContain("${FIRST_RUN_FONT_CLASS}");
    const fonts = read("src/components/native/first-run/first-run-fonts.ts");
    // Dört yazı tipi × iki kesit (latin, latin-ext): sekiz aile, hepsi önden indirilmez.
    expect(fonts.match(/^\s*preload: false,$/gm)?.length).toBe(8);
  });

  it("yeni öğrenci metinlerinde teknoloji etiketi yok", () => {
    for (const file of [
      "src/lib/mobile/home.ts",
      "src/components/mobile/mobile-home.tsx",
      "src/components/mobile/plus-sheet.tsx",
      "src/components/mobile/mobile-tab-bar.tsx",
    ]) {
      const source = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(source, file).not.toMatch(/yapay zek|\bAI\b|Plus'a özel/i);
    }
  });
});

describe("mobil bileşenler", () => {
  it("alt çubuk: dört sekme ve ayrı +; + açılınca etiketi Kapat olur", async () => {
    const { MobileTabBar } = await import("@/components/mobile/mobile-tab-bar");
    const onPlus = vi.fn();
    const { rerender } = render(<MobileTabBar active="home" plusOpen={false} onPlus={onPlus} />);
    const nav = screen.getByRole("navigation", { name: "Ana gezinme" });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Ana Sayfa", "Sınavlar", "Profil"]);
    expect(within(nav).getByRole("button", { name: "Kütüphane" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ana Sayfa" }).getAttribute("aria-current")).toBe("page");
    const plus = screen.getByRole("button", { name: "Yeni" });
    expect(plus.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(plus);
    expect(onPlus).toHaveBeenCalledTimes(1);
    rerender(<MobileTabBar active="plus" plusOpen onPlus={onPlus} />);
    expect(screen.getByRole("button", { name: "Kapat" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("link", { current: "page" })).toBeNull();
  });

  it("+ sayfası grupları ve bedelleri çizer; seçince kapanır", async () => {
    const { PlusSheet, PLUS_SHEET_TITLE } = await import("@/components/mobile/plus-sheet");
    const onOpenChange = vi.fn();
    render(<PlusSheet open onOpenChange={onOpenChange} lastPrepId="p1" />);
    const dialog = await screen.findByRole("dialog", { name: PLUS_SHEET_TITLE });
    for (const title of ["Öğretmenine gönder", "Çalışma planı", "Ders ve tekrar", "Kendini dene"]) {
      expect(within(dialog).getByRole("heading", { name: title })).toBeTruthy();
    }
    const radio = within(dialog).getByRole("link", { name: /Sınav Radyosu/ });
    expect(radio.textContent).toMatch(/0 Kredi/);
    expect(within(dialog).getByRole("link", { name: /Tüm araçlar/ }).getAttribute("href")).toBe("/araclar");
    fireEvent.click(within(dialog).getByRole("link", { name: /Kamera/ }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ana ekran: çipler, tek birincil Devam et, iki hazırlıkta sayfa noktaları", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    const second: HomePrep = { ...PREP, prepId: "p2", title: "Matematik · Türev", subject: "Matematik", daysLeft: 0 };
    render(<MobileHome preps={[PREP, second]} lastPrepId="p1" resumeTopic="Hücre bölünmesi" />);
    expect(screen.getByRole("navigation", { name: "Hızlı eylemler" }).querySelectorAll("a")).toHaveLength(HOME_CHIPS.length);
    const continues = screen.getAllByRole("link", { name: /Devam et/ });
    expect(continues).toHaveLength(2);
    expect(continues.filter((link) => link.className === "cxm-continue")).toHaveLength(1);
    expect(continues[0].getAttribute("href")).toBe("/deneme-sinavlari/p1/dugum/n1");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getByText("Bugün")).toBeTruthy();
    expect(screen.getByText("12 gün kaldı")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Hücre bölünmesi/ })).toBeTruthy();
  });

  it("Öğretmenine sor: sohbet dinliyorsa ilk sözü orada açar, yoksa ana ekrana gider", async () => {
    const { HOME_START_EVENT } = await import("@/lib/ui/home-events");
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    render(<MobileHome preps={[PREP]} lastPrepId="p1" resumeTopic={null} />);
    nav.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Öğretmenine sor/ }));
    expect(nav.push).toHaveBeenCalledWith("/ogretmen?basla=1");
    nav.push.mockClear();
    const listen = (event: Event) => event.preventDefault();
    window.addEventListener(HOME_START_EVENT, listen);
    fireEvent.click(screen.getByRole("button", { name: /Öğretmenine sor/ }));
    window.removeEventListener(HOME_START_EVENT, listen);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("ana ekran: hazırlık yoksa ilk adım (çağıranın verdiği) çizilir, kart çizilmez", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    render(<MobileHome preps={[]} lastPrepId={null} resumeTopic={null} emptyState={<p>İlk adım</p>} />);
    expect(screen.getByText("İlk adım")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Devam et/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Öğretmenine sor/ })).toBeTruthy();
  });
});

describe('"+" sayfasının kısa açıklamaları', () => {
  it("her stüdyo satırının tek satırlık açıklaması var ve 360 px'te sığacak kadar kısa", async () => {
    const { PLUS_SHORT_BLURBS } = await import("@/lib/mobile/home");
    for (const group of plusGroups("p1").slice(1)) {
      for (const item of group.items) {
        expect(item.blurb.length, item.id).toBeLessThanOrEqual(38);
        if (item.id !== "hazirlik") expect(PLUS_SHORT_BLURBS[item.id], item.id).toBe(item.blurb);
      }
    }
  });
});
