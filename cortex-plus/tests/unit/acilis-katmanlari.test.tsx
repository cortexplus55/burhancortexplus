// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_LAYER_WINDOW_MS,
  autoLayerHolder,
  isAutoLayerSnoozed,
  noteRouteView,
  onFirstScreen,
  releaseAutoLayer,
  requestAutoLayer,
  resetAutoLayers,
  snoozeAutoLayer,
} from "@/lib/ui/auto-layer";

/*
  P1 (12 Aralık 2026): kendiliğinden açılan katmanların tek sırası. Uygulamanın açıldığı ilk ekranda hiçbir katman
  kendiliğinden açılmaz; oturum başına en çok bir katman; aynı anda isteyenlerden önceliklisi kazanır; "Şimdi değil"
  7 gün hatırlanır. Ruh hali sorusu sohbetin başında satır içi hap (katman değil).
*/

beforeEach(() => {
  resetAutoLayers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(AUTO_LAYER_WINDOW_MS + 10);
  return promise;
}

describe("kendiliğinden açılan katmanların sırası", () => {
  it("ilk ekranda hiçbir katman açılmaz; sayfa geçişinden sonra açılır", async () => {
    noteRouteView("/ogretmen");
    expect(onFirstScreen()).toBe(true);
    expect(await settle(requestAutoLayer("streak_welcome"))).toBe(false);
    noteRouteView("/deneme-sinavlari");
    expect(onFirstScreen()).toBe(false);
    expect(await settle(requestAutoLayer("streak_welcome"))).toBe(true);
  });

  it("aynı yolun yeniden çizimi sayfa geçişi sayılmaz", () => {
    noteRouteView("/ogretmen");
    noteRouteView("/ogretmen");
    expect(onFirstScreen()).toBe(true);
  });

  it("aynı anda isteyenlerden önceliklisi kazanır; aynı anda iki katman görünmez", async () => {
    noteRouteView("/a");
    noteRouteView("/b");
    const badge = requestAutoLayer("badge_unlock");
    const streak = requestAutoLayer("streak_welcome");
    const trial = requestAutoLayer("trial_offer");
    await vi.advanceTimersByTimeAsync(AUTO_LAYER_WINDOW_MS + 10);
    expect([await badge, await streak, await trial]).toEqual([false, false, true]);
    expect(autoLayerHolder()).toBe("trial_offer");
  });

  it("oturum başına en çok bir katman: kapandıktan sonra bile ikincisi açılmaz", async () => {
    noteRouteView("/a");
    noteRouteView("/b");
    expect(await settle(requestAutoLayer("badge_unlock"))).toBe(true);
    releaseAutoLayer("badge_unlock");
    noteRouteView("/c");
    expect(await settle(requestAutoLayer("streak_welcome"))).toBe(false);
  });

  it("'Şimdi değil' 7 gün hatırlanır, sonra yeniden sorulabilir", () => {
    const now = Date.UTC(2026, 11, 12);
    snoozeAutoLayer("streak_welcome", now);
    expect(isAutoLayerSnoozed("streak_welcome", now + 6 * 24 * 60 * 60_000)).toBe(true);
    expect(isAutoLayerSnoozed("streak_welcome", now + 7 * 24 * 60 * 60_000 + 1)).toBe(false);
  });

  it("ertelenen katman sıraya girmez", async () => {
    noteRouteView("/a");
    noteRouteView("/b");
    snoozeAutoLayer("badge_unlock");
    expect(await settle(requestAutoLayer("badge_unlock"))).toBe(false);
  });
});

describe("bağlanan katmanlar", () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
  it("seri karşılaması, rozet ve deneme teklifi sıradan geçer; eski tek yuva ve DOM yoklaması kalktı", () => {
    for (const file of [
      "src/components/parity/gamification.tsx",
      "src/components/parity/badge-unlock-notice.tsx",
      "src/components/billing/trial-offer-host.tsx",
    ]) {
      const source = read(file);
      expect(source).toContain("useAutoLayer(");
      expect(source).not.toContain("claimModalSlot");
    }
    expect(read("src/components/billing/trial-offer-host.tsx")).not.toContain(`querySelector('[aria-modal="true"]`);
  });

  it("seri ve rozet penceresi arka plana dokununca kapanır", () => {
    for (const file of ["src/components/parity/gamification.tsx", "src/components/parity/badge-unlock-notice.tsx"]) {
      expect(read(file)).toMatch(/event\.target === event\.currentTarget/);
    }
  });

  it("ruh hali hapı sohbetin başında satır içi; sabit konumlu değil", () => {
    const css = read("src/styles/daily-mood.css");
    const bubble = css.slice(css.indexOf(".cx-mood-bubble {"), css.indexOf("}", css.indexOf(".cx-mood-bubble {")));
    expect(bubble).not.toMatch(/position:\s*fixed/);
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("{welcomeOpen ? moodBubble : null}");
    expect(panel.match(/\{moodBubble\}/g)).toBeNull();
  });
});
