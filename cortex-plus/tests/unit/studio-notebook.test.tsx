// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useLivePrefs } from "@/components/parity/live-notebook/live-prefs";
import { LIVE_PREF_KEYS } from "@/lib/learning/live-writing";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Canlı Defter · mobilde ilk ders", () => {
  it("yarım kalan dersi değiştirmez, yeni derste kâğıda geçer ve dönüşte hatırlar", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const view = renderHook((fresh: boolean) => useLivePrefs(fresh), { initialProps: false });
    expect(view.result.current.look).toBe("gece");
    expect(localStorage.getItem(LIVE_PREF_KEYS.look)).toBeNull();
    view.rerender(true);
    expect(view.result.current.look).toBe("defter");
    view.rerender(false);
    expect(view.result.current.look).toBe("defter");
  });

  it("kullanıcının Gece tercihi yeni derste de korunur", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    localStorage.setItem(LIVE_PREF_KEYS.look, "gece");
    expect(renderHook(() => useLivePrefs(true)).result.current.look).toBe("gece");
  });

  it("masaüstü görünümünü değiştirmez", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(renderHook(() => useLivePrefs(true)).result.current.look).toBe("gece");
    expect(localStorage.getItem(LIVE_PREF_KEYS.look)).toBeNull();
  });
});
