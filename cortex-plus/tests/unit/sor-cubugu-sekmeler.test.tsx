// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { askBarOnPath } from "@/lib/mobile/ask-bar-routes";

/*
  Sor çubuğu sekmelerde (11 Aralık 2026, ürün sahibinin kararı): Sınavlar (liste, "Sınav hazırlıklarım", hazırlık
  ekranı), Stüdyo ve Kütüphane sayfalarında kabuk çizer; ana ekranda ana ekranın kendisi çizer. Kurulum sihirbazı,
  resmî kurulum, ders / test oturumları ve fiyat ekranı kendi eylem çubuklarını taşır, listede yok.
*/

const route = vi.hoisted(() => ({ path: "/deneme-sinavlari", push: vi.fn(), prime: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.path,
  useRouter: () => ({ replace: vi.fn(), push: route.push, refresh: vi.fn() }),
}));
vi.mock("@/lib/tutor/realtime/voice-playback", () => ({ primeVoiceEngine: route.prime }));
vi.mock("@/components/parity/gamification", () => ({
  readStreakFromStorage: () => 0,
  GamificationGate: () => null,
}));
vi.mock("@/components/parity/parity-dialog-host", () => ({ ParityDialogHost: () => null, MenuDialogUrlSync: () => null }));
vi.mock("@/components/paywall/plus-limit-banner", () => ({ PlusLimitBanner: () => null }));
vi.mock("@/components/paywall/promo-banner", () => ({ PromoBanner: () => null }));
vi.mock("@/components/parity/exam-chat-menu", () => ({ ExamChatMenu: () => null }));

import { ParitySorShell } from "@/components/parity/sor-shell";
import { HOME_START_EVENT, HOME_VOICE_EVENT, HOME_VOICE_HREF } from "@/lib/ui/home-events";
import { ASK_BAR_VOICE_LABEL } from "@/lib/mobile/home";

afterEach(() => cleanup());

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const account = {
  audience: "plus",
  balance: 0,
  freeAllowanceRemaining: 0,
  isPremium: true,
  showsUpgradeChrome: false,
  subscriptionBadge: "Plus",
  subscriptionAllowance: null,
  subscriptionPeriodEnd: null,
  canSpend: true,
  isAdmin: false,
  resetsAtLabel: "",
  periodKind: "monthly",
  usedPercent: 0,
  extraPercent: null,
} as unknown as StudentAccountContext;

describe("çubuğun sayfaları (saf)", () => {
  it("sekmelerin kendi sayfaları", () => {
    for (const path of [
      "/deneme-sinavlari",
      "/deneme-sinavlari/",
      "/deneme-sinavlari/hazirliklarim",
      "/deneme-sinavlari/2c1f0a6e-1111-4b2a-9c3d-123456789abc",
      "/deneme-sinavlari/2c1f0a6e?sekme=ilerleme",
      "/araclar",
      "/dokumanlar",
      "/yanlislarim",
      "/sinav-radyosu",
      "/siniflar",
      "/sohbetler",
    ]) {
      expect(askBarOnPath(path), path).toBe(true);
    }
  });

  it("ana ekran, kurulumlar, oturumlar ve alt sayfalar yok", () => {
    for (const path of [
      "/ogretmen",
      "/",
      "/profil",
      "/deneme-sinavlari/olustur",
      "/deneme-sinavlari/resmi",
      "/deneme-sinavlari/okulum",
      "/deneme-sinavlari/mufredat",
      "/deneme-sinavlari/ara",
      "/deneme-sinavlari/p1/dugum/n1",
      "/deneme-sinavlari/p1/sinav-sabahi",
      "/araclar/sozlu",
      "/studio/quiz",
      "/dokumanlar/abc",
      "/pay",
      null,
      undefined,
    ]) {
      expect(askBarOnPath(path), String(path)).toBe(false);
    }
  });
});

describe("kabuk çubuğu çizer", () => {
  function shell(pathname: string, props: Partial<Parameters<typeof ParitySorShell>[0]> = {}) {
    route.path = pathname;
    return render(
      <ParitySorShell userInitial="Ö" account={account} {...props}>
        <div>sayfa</div>
      </ParitySorShell>,
    );
  }
  const bars = (container: HTMLElement) => container.querySelectorAll('[data-ask-bar][data-placement="shell"]');

  it("Sınavlar, Stüdyo ve Kütüphane sayfasında karakterin adıyla; alt çubuktan önce boşlukla", () => {
    const { container } = shell("/deneme-sinavlari", { teacherCharacterName: "Duru" });
    expect(bars(container)).toHaveLength(1);
    expect(container.querySelector(".cxm-askbar-main")?.textContent).toBe("Duru'ya sor ya da konuş");
    const spacer = container.querySelector(".cxm-askbar-spacer");
    const nav = container.querySelector("[data-bottom-nav]");
    expect(spacer).not.toBeNull();
    expect(spacer!.compareDocumentPosition(nav!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    expect(bars(shell("/araclar").container)).toHaveLength(1);
    cleanup();
    expect(bars(shell("/dokumanlar").container)).toHaveLength(1);
  });

  it("hazırlık ekranında (odak kabuğu) da; oturumda ve fiyat ekranında yok", () => {
    expect(bars(shell("/deneme-sinavlari/p1", { chrome: "focus", minimalTop: true }).container)).toHaveLength(1);
    cleanup();
    expect(bars(shell("/deneme-sinavlari/p1", { chrome: "session" }).container)).toHaveLength(0);
    cleanup();
    expect(bars(shell("/deneme-sinavlari", { closeHref: "/ogretmen" }).container)).toHaveLength(0);
  });

  it("ana ekranda kabuk çizmez (ana ekranın kendi çubuğu var); karakter verilmezse varsayılan", () => {
    expect(bars(shell("/ogretmen").container)).toHaveLength(0);
    cleanup();
    const { container } = shell("/siniflar");
    expect(container.querySelector(".cxm-askbar-main")?.textContent).toBe("Bilge'ye sor ya da konuş");
  });

  it("örnek ekran açıkça isteyebilir ya da kapatabilir", () => {
    expect(bars(shell("/e2e/mobil/sinavlar-liste", { askBar: true }).container)).toHaveLength(1);
    cleanup();
    expect(bars(shell("/deneme-sinavlari", { askBar: false }).container)).toHaveLength(0);
  });

  it("yükleyici öğretmenin adını oturum belirtecindeki seçimden verir (ağ isteği yok)", () => {
    const loader = read("src/lib/student/parity-shell-props.ts");
    expect(loader).toMatch(/teacherCharacterName: teacherCharacter\(teacherCharacterFromMetadata\(sessionData\?\.session\?\.user\?\.user_metadata\)\)\.name/);
  });
});

describe("mikrofon her sekmede sesli görüşmeyi açar", () => {
  function shell(pathname: string, search = "") {
    route.path = pathname;
    window.history.replaceState(null, "", `${pathname}${search}`);
    return render(
      <ParitySorShell userInitial="Ö" account={account} teacherCharacterName="Duru">
        <div>sayfa</div>
      </ParitySorShell>,
    );
  }

  it("sekmede (sohbet bu sayfada değil): ses motoru dokunuşta uyanır, öğretmen ekranı sesli görüşmeyle açılır", () => {
    route.push.mockClear();
    route.prime.mockClear();
    shell("/deneme-sinavlari");
    fireEvent.click(screen.getByRole("button", { name: ASK_BAR_VOICE_LABEL, hidden: true }));
    expect(route.prime).toHaveBeenCalledTimes(1);
    expect(route.push).toHaveBeenCalledTimes(1);
    expect(route.push).toHaveBeenCalledWith(HOME_VOICE_HREF);
    expect(HOME_VOICE_HREF).toBe("/ogretmen?konus=1");
    // Yazılı sohbetin adresi değil.
    expect(route.push).not.toHaveBeenCalledWith("/ogretmen?basla=1");
  });

  it("sohbet bu sayfada ama sesli görüşme yoksa (öğretmen v3 kapalı) yazılı sohbet burada açılır", () => {
    route.push.mockClear();
    const start = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(HOME_START_EVENT, start);
    shell("/deneme-sinavlari");
    fireEvent.click(screen.getByRole("button", { name: ASK_BAR_VOICE_LABEL, hidden: true }));
    window.removeEventListener(HOME_START_EVENT, start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(route.push).not.toHaveBeenCalled();
  });

  it("sesli görüşme bu sayfada dinleniyorsa sayfa değişmez, yazılı sohbet istenmez", () => {
    route.push.mockClear();
    const voice = vi.fn((event: Event) => event.preventDefault());
    const start = vi.fn();
    window.addEventListener(HOME_VOICE_EVENT, voice);
    window.addEventListener(HOME_START_EVENT, start);
    shell("/araclar");
    fireEvent.click(screen.getByRole("button", { name: ASK_BAR_VOICE_LABEL, hidden: true }));
    window.removeEventListener(HOME_VOICE_EVENT, voice);
    window.removeEventListener(HOME_START_EVENT, start);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(route.push).not.toHaveBeenCalled();
  });

  it("öğretmen ekranına `?konus=1` ile varınca sesli görüşme başlar, adres temizlenir", () => {
    const voice = vi.fn((event: Event) => event.preventDefault());
    const start = vi.fn();
    window.addEventListener(HOME_VOICE_EVENT, voice);
    window.addEventListener(HOME_START_EVENT, start);
    shell("/ogretmen", "?konus=1&sohbet=abc");
    window.removeEventListener(HOME_VOICE_EVENT, voice);
    window.removeEventListener(HOME_START_EVENT, start);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(window.location.pathname + window.location.search).toBe("/ogretmen?sohbet=abc");
  });

  it("sesli görüşmeyi dinleyen yoksa yazılı sohbet açılır; başka sayfada ya da parametresiz hiçbir şey olmaz", () => {
    const start = vi.fn();
    const voice = vi.fn();
    window.addEventListener(HOME_START_EVENT, start);
    window.addEventListener(HOME_VOICE_EVENT, voice);
    shell("/ogretmen", "?konus=1");
    expect(voice).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    cleanup();
    shell("/ogretmen");
    shell("/deneme-sinavlari", "?konus=1");
    window.removeEventListener(HOME_START_EVENT, start);
    window.removeEventListener(HOME_VOICE_EVENT, voice);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  });
});
