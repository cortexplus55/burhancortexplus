// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/p1",
  useSearchParams: () => new URLSearchParams(),
}));

import { PrepExpressCard } from "@/components/parity/prep-express-card";
import { EXPRESS_COPY } from "@/lib/learning/express-mode";

/*
  K5 Ekspres mod kartı: rozet ("Sınava 2 gün" / "Sınav bugün"), tek eylem (cam düğme; hazırlık sayfasının tek marka
  düğmesi "Devam et"), uç sıradaki adımın adresini verir, sayfa oraya gider. Hata okunur, düğme yeniden açılır.
*/

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

function stubFetch(status: number, body: unknown) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

describe("ekspres kartı", () => {
  it("kapalıyken: rozet, not ve 'Ekspres modu aç'; basınca uç çağrılır ve adrese gidilir", async () => {
    const calls = stubFetch(200, { ok: true, step: "lesson", href: "/deneme-sinavlari/p1/dugum/x1" });
    render(<PrepExpressCard prepId="p1" days={2} examDay={false} active={false} />);
    expect(screen.getByRole("region", { name: EXPRESS_COPY.label })).toBeTruthy();
    expect(screen.getByText("Sınava 2 gün")).toBeTruthy();
    expect(screen.getByText(EXPRESS_COPY.note)).toBeTruthy();
    const button = screen.getByRole("button", { name: EXPRESS_COPY.open });
    expect(button.className).toContain("cx-glass");
    expect(button.className).not.toContain("cx-brand");
    fireEvent.click(button);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/deneme-sinavlari/p1/dugum/x1"));
    expect(calls).toEqual([{ url: "/api/learning/exam-prep/express", body: { prepId: "p1" } }]);
  });

  it("açıkken: 'Sıradaki adıma geç'; sınav günü rozeti", () => {
    stubFetch(200, {});
    render(<PrepExpressCard prepId="p1" days={0} examDay active />);
    expect(screen.getByText("Sınav bugün")).toBeTruthy();
    expect(screen.getByText(EXPRESS_COPY.activeNote)).toBeTruthy();
    expect(screen.getByRole("button", { name: EXPRESS_COPY.next })).toBeTruthy();
  });

  it("pencere kapandıysa sunucunun cümlesi, öbür hatalarda sabit cümle; düğme yeniden açılır", async () => {
    stubFetch(409, { error: EXPRESS_COPY.closed, code: "express_window_closed" });
    render(<PrepExpressCard prepId="p1" days={1} examDay={false} active={false} />);
    fireEvent.click(screen.getByRole("button", { name: EXPRESS_COPY.open }));
    expect((await screen.findByRole("alert")).textContent).toBe(EXPRESS_COPY.closed);
    expect((screen.getByRole("button", { name: EXPRESS_COPY.open }) as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    stubFetch(503, { error: "express_unavailable" });
    render(<PrepExpressCard prepId="p1" days={1} examDay={false} active={false} />);
    fireEvent.click(screen.getByRole("button", { name: EXPRESS_COPY.open }));
    expect((await screen.findByRole("alert")).textContent).toBe(EXPRESS_COPY.failed);
    expect(push).not.toHaveBeenCalled();
  });

  it("tasarım: yalnız token, kenarlıksız kart, köşe 24, odak 1 px cx-focus 3 px, dokunma 44 px", () => {
    const css = readFileSync("src/styles/prep-express.css", "utf8");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/border:\s*1px/);
    expect(css).toContain("border-radius: var(--cx-radius-l)");
    expect(css).toContain("background: var(--cx-bg-1)");
    expect(css).toContain("outline: 1px solid var(--cx-focus)");
    expect(css).toContain("outline-offset: 3px");
    expect(css).toContain("min-height: var(--cx-tap-min)");
    // Ham px yok: boşluk, dokunma, yazı ve simge token'dan. Tek istisna depo kuralının odak çizgisi (token yok).
    const declarations = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(/[;{}]/)
      .map((line) => line.trim())
      .filter((line) => line.includes(":") && !/^outline(-offset)?\s*:/.test(line));
    expect(declarations.filter((line) => /\b\d+(\.\d+)?px\b/.test(line))).toEqual([]);
    // Yazı ölçeği v1 sistemden (--cx-t-*, --cx-ls-*), eski takımdan değil.
    expect(css).not.toMatch(/var\(--t-|var\(--ls-/);
    expect(css).toContain("font: var(--cx-t-title-m)");
  });

  it("hazırlık sayfası: kart yalnız Çalışma Yolu sekmesinde ve verildiğinde", () => {
    const home = readFileSync("src/components/parity/exam-prep-home.tsx", "utf8");
    expect(home).toContain('{view === "yol" && express ? <PrepExpressCard prepId={prepId} {...express} /> : null}');
    expect(home).toContain("express = null,");
  });
});
