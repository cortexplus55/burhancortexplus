// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { actionCreditCost, CREDIT_COSTS } from "@/lib/credits/config";
import {
  askBarParts,
  HOME_CHIPS,
  homeChipHref,
  MOBILE_HOME_CHIPS,
  plusGroups,
  prepDayBadge,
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
// Mikrofon ses motorunu dokunuşta uyandırır; jsdom ses çalamaz.
vi.mock("@/lib/tutor/realtime/voice-playback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tutor/realtime/voice-playback")>()),
  primeVoiceEngine: vi.fn(),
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

  it("soru çubuğu öğretmen karakterinin adını yönelme ekiyle anar (T-1)", () => {
    expect(askBarParts("Bilge")).toEqual({ name: "Bilge", rest: "'ye sor ya da konuş" });
    expect(askBarParts("Aras")).toEqual({ name: "Aras", rest: "'a sor ya da konuş" });
    expect(askBarParts("Duru")).toEqual({ name: "Duru", rest: "'ya sor ya da konuş" });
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
      // "Tahtada anlat" (11 Aralık 2026) stüdyo değil: kendi eylem kodu.
      if (row.id === "tahta") {
        expect(row.cost).toBe(`${actionCreditCost("BOARD_LESSON_GENERATE")} Kredi`);
        continue;
      }
      const studio = STUDIOS.find((item) => item.id === row.id)!;
      if (studio.action) expect(row.cost, row.id).toBe(`${actionCreditCost(studio.action)} Kredi`);
      expect(row.cost, row.id).toMatch(/^\d+ Kredi$/);
    }
    expect(groups[2].items.map((item) => item.id)).toEqual(["tahta", "flashcard", "podcast", "radyo", "video", "anlat"]);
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
      "src/components/mobile/mobile-first-screen.tsx",
      "src/lib/mobile/first-screen.ts",
    ]) {
      const source = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(source, file).not.toMatch(/yapay zek|\bAI\b|Plus'a özel/i);
    }
  });
});

describe("mobil bileşenler", () => {
  it("alt çubuk (T-1): yalnız simge, dört sekme ve ayrı +; + açılınca etiketi Kapat olur", async () => {
    const { StudentBottomNav } = await import("@/components/parity/student-bottom-nav");
    const onPlus = vi.fn();
    const { rerender } = render(<StudentBottomNav pathname="/ogretmen" profileLabel="Profil" plusOpen={false} onPlus={onPlus} />);
    const nav = screen.getByRole("navigation", { name: "Ana gezinme" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(["Ana Sayfa", "Sınavlar", "Profil"]);
    expect(links.every((link) => (link.textContent ?? "").trim() === "")).toBe(true);
    expect(within(nav).getByRole("button", { name: "Kütüphane" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ana Sayfa" }).getAttribute("aria-current")).toBe("page");
    const plus = screen.getByRole("button", { name: "Yeni" });
    expect(plus.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(plus);
    expect(onPlus).toHaveBeenCalledTimes(1);
    rerender(<StudentBottomNav pathname="/araclar" profileLabel="Profil" plusOpen onPlus={onPlus} />);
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

  it("ana ekran (T-1, P4): sınav şeridi, halka, sabit satırlar, tek Devam et, çip yok, soru çubuğu", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    const second: HomePrep = { ...PREP, prepId: "p2", title: "Matematik · Türev", subject: "Matematik", daysLeft: 3, examDate: "2026-12-13" };
    render(
      <MobileHome
        preps={[{ ...PREP, examDate: "2026-12-22", readinessPct: 47 }, second]}
        lastPrepId="p1"
        characterName="Bilge"
      />,
    );
    const strip = screen.getByRole("navigation", { name: "Sınavların" });
    const boxes = within(strip).getAllByRole("button");
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual(["13 ARA, 3 gün", "22 ARA, 12 gün"]);
    expect(boxes[1].getAttribute("aria-pressed")).toBe("true");
    expect(within(strip).getByRole("link", { name: "Yeni sınav hazırlığı" }).getAttribute("href")).toBe("/deneme-sinavlari/olustur");
    expect(screen.getByRole("img", { name: "Hazırlık yüzde 47" })).toBeTruthy();
    const continues = screen.getAllByRole("link", { name: /Devam et/ });
    expect(continues).toHaveLength(1);
    expect(continues[0].getAttribute("href")).toBe("/deneme-sinavlari/p1/dugum/n1");
    // P4 (12 Aralık 2026): çipler ana ekrandan kalktı (aynı seçenekler "+" sayfasında); halkanın altında üç sabit satır.
    expect(screen.queryByRole("navigation", { name: "Hızlı eylemler" })).toBeNull();
    expect(MOBILE_HOME_CHIPS.map((chip) => chip.title)).toEqual(["Soru çöz", "Konu testi", "Kartlar", "Doğru/Yanlış"]);
    expect(Array.from(document.querySelectorAll(".cxm-fact dt")).map((node) => node.textContent)).toEqual(["Sınav", "Hedef", "Biten ders"]);
    fireEvent.click(boxes[0]);
    expect(boxes[0].getAttribute("aria-pressed")).toBe("true");
    expect(document.cookie).toContain("cp_focus_prep=p2");
    expect(screen.getByText(/Bilge/).closest("button")?.textContent).toBe("Bilge'ye sor ya da konuş");
  });

  it("soru çubuğu: sohbet dinliyorsa ilk sözü orada açar, yoksa ana ekrana gider; mikrofon sesli görüşmeyi ister", async () => {
    const { HOME_START_EVENT, HOME_VOICE_EVENT } = await import("@/lib/ui/home-events");
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    render(<MobileHome preps={[PREP]} lastPrepId="p1" characterName="Aras" />);
    nav.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Aras'a sor ya da konuş/ }));
    expect(nav.push).toHaveBeenCalledWith("/ogretmen?basla=1");
    nav.push.mockClear();
    const listen = (event: Event) => event.preventDefault();
    window.addEventListener(HOME_START_EVENT, listen);
    fireEvent.click(screen.getByRole("button", { name: /Aras'a sor ya da konuş/ }));
    window.removeEventListener(HOME_START_EVENT, listen);
    expect(nav.push).not.toHaveBeenCalled();
    const voice = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(HOME_VOICE_EVENT, voice);
    fireEvent.click(screen.getByRole("button", { name: "Sesli konuş" }));
    window.removeEventListener(HOME_VOICE_EVENT, voice);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("ana ekran: hazırlık yoksa ilk ekran (çağıranın verdiği) çizilir, halka ve Devam et yok", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    render(<MobileHome preps={[]} lastPrepId={null} characterName="Bilge" emptyState={<p>İlk adım</p>} />);
    expect(screen.getByText("İlk adım")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Devam et/ })).toBeNull();
    expect(screen.queryByRole("img", { name: /Hazırlık yüzde/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Bilge'ye sor ya da konuş/ })).toBeTruthy();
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
