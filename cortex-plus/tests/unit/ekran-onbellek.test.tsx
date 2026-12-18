// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Sayfa geçişleri (4 Aralık 2026, ürün sahibinin kararları: "anında eskisi, arkada tazele" ve "ana sekmelerde anında
  iskelet"). Ölçüm: daha önce açılmış bir ekrana dönmek bile 1,1–1,9 sn, hazırlık sayfası 1,9–2,2 sn sürüyordu; anında
  açılan iki yer iskeleti olan ders sayfası (0,04 sn) ve geri tuşuydu (0,05 sn).
*/

const nav = vi.hoisted(() => ({ pathname: "/deneme-sinavlari" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { ShellSkeleton, skeletonKind } from "@/components/parity/shell-skeleton";
import { refreshOnce, resetRouteFreshnessForTests, seenBefore, useRefreshCachedRender } from "@/lib/ui/route-freshness";
import { rememberShell, resetShellSnapshotForTests } from "@/lib/ui/shell-snapshot";
import { hydrateCredits, resetCreditStoreForTests } from "@/lib/credits/wallet-store";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

beforeEach(() => {
  resetRouteFreshnessForTests();
  resetShellSnapshotForTests();
  resetCreditStoreForTests();
  nav.pathname = "/deneme-sinavlari";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("anında eskisi, arkada tazele", () => {
  it("istemci önbelleği açık: açılan ekran 5 dakika cihazda", () => {
    expect(read("next.config.ts")).toMatch(/staleTimes:\s*\{\s*dynamic:\s*300\s*\}/);
  });

  it("ilk görülen çizim yenilenmez; önbellekten yeniden gösterilen çizim arkada bir kez yenilenir", () => {
    const router = { refresh: vi.fn() };
    const first = renderHook(({ id }) => useRefreshCachedRender(id, router), { initialProps: { id: "a" } });
    expect(router.refresh).not.toHaveBeenCalled();
    first.unmount();
    // Aynı çizim (aynı kimlik) yeniden takıldı: önbellekten geldi.
    renderHook(() => useRefreshCachedRender("a", router));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // Yenilemeden gelen yeni çizim yeni kimlik taşır: döngü yok.
    renderHook(() => useRefreshCachedRender("b", router));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("kabuk ve sayfa aynı geçişte isterse tek yenileme", () => {
    const router = { refresh: vi.fn() };
    seenBefore("x");
    seenBefore("y");
    renderHook(() => {
      useRefreshCachedRender("x", router);
      useRefreshCachedRender("y", router);
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(refreshOnce(router, Date.now() + 5_000)).toBe(true);
  });

  it("kimliği sunucu verir: kabuk yükleyicisi, ana sayfa, hazırlık sohbeti, yönetim paneli", () => {
    expect(read("src/lib/student/parity-shell-props.ts")).toContain("renderId: randomUUID()");
    expect(read("src/app/ogretmen/page.tsx")).toContain("renderId={randomUUID()}");
    expect(read("src/app/deneme-sinavlari/[prepId]/sohbet/page.tsx")).toContain("renderId={crypto.randomUUID()}");
    expect(read("src/components/admin/admin-shell.tsx")).toContain("<RenderFreshness renderId={crypto.randomUUID()} />");
    expect(read("src/components/parity/sor-shell.tsx")).toContain("useRefreshCachedRender(renderId, router);");
    // Hazırlık sayfasının eski kancası ortak kancaya bağlı (aynı geçişte tek yenileme).
    expect(read("src/components/parity/exam-prep-home.tsx")).toContain("useRefreshCachedRender(renderId, router);");
  });
});

describe("anında iskelet", () => {
  it("adresten biçim: ana sayfa, liste, hazırlık, stüdyo, profil; ders, test, video ve tekrar tam ekran", () => {
    expect(skeletonKind("/ogretmen")).toBe("home");
    expect(skeletonKind("/deneme-sinavlari")).toBe("list");
    expect(skeletonKind("/dokumanlar")).toBe("list");
    expect(skeletonKind("/deneme-sinavlari/abc")).toBe("prep");
    expect(skeletonKind("/deneme-sinavlari/olustur")).toBe("page");
    expect(skeletonKind("/deneme-sinavlari/abc/podcast")).toBe("page");
    expect(skeletonKind("/araclar")).toBe("grid");
    expect(skeletonKind("/profil")).toBe("profile");
    for (const session of ["/deneme-sinavlari/abc/dugum/n1", "/deneme-sinavlari/abc/deneme/e1", "/deneme-sinavlari/abc/video", "/deneme-sinavlari/abc/tekrar", "/deneme-sinavlari/abc/ders/l1"]) {
      expect(skeletonKind(session)).toBe("session");
    }
    expect(skeletonKind("/deneme-sinavlari/abc/deneme/kurulum")).toBe("page");
  });

  it("dokunulan sekme hemen seçili; son görünen kabuğun serisi, adı ve kredisi çubukta", () => {
    rememberShell({ name: "Deniz", initial: "D", identity: { kind: "plus", look: "plus", label: "Plus", mark: "+", daysLeft: null, aria: "Profil, Plus plan" }, streak: 7 });
    hydrateCredits({ periodCredits: 100, periodCreditsTotal: 600, periodExpiresAt: null, bonusTopupCredits: 20, totalCredits: 120, unlimited: false });
    nav.pathname = "/deneme-sinavlari";
    render(<ShellSkeleton />);
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toContain("Sınavlar");
    expect(screen.getByText("Deniz")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("120")).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
  });

  it("ilk açılışta (kopya yok) nötr yer tutucu; tam ekran oturumda çubuk yok", () => {
    nav.pathname = "/deneme-sinavlari";
    const { container, unmount } = render(<ShellSkeleton />);
    expect(container.querySelector(".cx-home-top")).toBeTruthy();
    expect(container.querySelector(".cx-home-credits-num")?.textContent).toBe("–");
    unmount();
    nav.pathname = "/deneme-sinavlari/abc/video";
    const session = render(<ShellSkeleton />);
    expect(session.container.querySelector(".cx-home-top")).toBeNull();
    expect(session.container.querySelector(".cp-sor-bottomnav")).toBeNull();
  });

  it("altı ekranda yükleme dosyası ve hepsi aynı iskelet; kabuk kopyayı her çizimde yazar", () => {
    for (const route of ["ogretmen", "deneme-sinavlari", "deneme-sinavlari/[prepId]", "araclar", "profil", "dokumanlar"]) {
      const file = `src/app/${route}/loading.tsx`;
      expect(existsSync(file)).toBe(true);
      expect(read(file)).toContain("return <ShellSkeleton />;");
    }
    // P12 (ui.v2.sakin): kopya sakin bilgisini de taşır; iskelet sakin çizilir.
    expect(read("src/components/parity/sor-shell.tsx")).toContain("rememberShell({ name: displayName, initial, identity, streak: streakCount, calm, titanyum });");
  });

  it("act uyarısı olmadan yeniden çizilir (veri ve oturum okumaz)", () => {
    const source = read("src/components/parity/shell-skeleton.tsx");
    expect(source).not.toMatch(/\bfetch\(|createClient|requireUser|getSession|await /);
    act(() => {
      render(<ShellSkeleton />);
    });
  });
});
