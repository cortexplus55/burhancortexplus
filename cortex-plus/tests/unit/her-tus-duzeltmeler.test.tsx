// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import { openStepLabel } from "@/lib/learning/path-step-access";
import { FIXTURE_CALLBACK_EVENT, fixtureAsyncCallback, fixtureCallback } from "@/app/e2e/fixture-callback";

/*
  Her tuş taramasının bulduğu kusurların düzeltmeleri (11 Aralık 2026, L-9A): yoldaki etkin adıma dokunmak artık
  görünür bir şey yapar (odak kartın "Aç" düğmesine, kart kısa vurgu); örnek ekranların üst bileşen olayı yayınlanır;
  kurucunun "Sınırsız" göstergesi 380 px'ten dar ekranda yalnız simge.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => cleanup());

const lesson: HomeNode = { id: "lesson-1", kind: "lesson", title: "Giriş Dersi", dayIndex: 1, sortOrder: 0, status: "ready" };
const quiz: HomeNode = { id: "quiz-1", kind: "quiz", title: "Konu testi", dayIndex: 2, sortOrder: 1, status: "locked" };

describe("yoldaki etkin adım", () => {
  it("dokununca odak sıradaki kartın Aç düğmesine geçer ve kart vurgulanır", () => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(
      <ExamPrepHome
        prepId="prep-1"
        title="Termodinamik"
        examType="Okul"
        examDate={null}
        daysLabel=""
        progressPct={0}
        nodes={[lesson, quiz]}
        hasTopic
        needsIntro={false}
        startHref="/deneme-sinavlari/prep-1/sonraki"
        topicCount={1}
        topicsDone={0}
        topicLabels={["Sistemler"]}
        materials={[]}
      />,
    );
    const node = container.querySelector<HTMLButtonElement>(".cp-exam-trail-node--ready")!;
    fireEvent.click(node);
    const open = screen.getByRole("link", { name: openStepLabel("lesson") });
    expect(document.activeElement).toBe(open);
    const card = container.querySelector<HTMLElement>(".cp-path-next")!;
    expect(card.dataset.attention).toBe("1");
    vi.advanceTimersByTime(1300);
    expect(card.dataset.attention).toBeUndefined();
    vi.useRealTimers();
  });
});

describe("örnek ekran olayı", () => {
  it("üst bileşen olayını adıyla yayınlar; zaman uyumsuz sürümü de", async () => {
    const seen: string[] = [];
    const listen = (event: Event) => seen.push((event as CustomEvent<string>).detail);
    window.addEventListener(FIXTURE_CALLBACK_EVENT, listen);
    fixtureCallback("onFinish")("arg");
    await fixtureAsyncCallback("start")();
    window.removeEventListener(FIXTURE_CALLBACK_EVENT, listen);
    expect(seen).toEqual(["onFinish", "start"]);
  });
});

describe("dar ekranda kurucu göstergesi", () => {
  it("380 px'ten dar ekranda 'Sınırsız' sözcüğü görünmez, ad erişilebilir adda", () => {
    const css = readFileSync(path.join(__dirname, "..", "..", "src", "styles", "cx-shell.css"), "utf8");
    expect(css).toMatch(/@media \(max-width: 379px\) \{\s*\.cx-home-credits\.is-unlimited \.cx-home-credits-num \{[^}]*clip: rect\(0 0 0 0\)/);
  });
});

describe("uygulama temasında görünmez yazı", () => {
  const css = (file: string) => readFileSync(path.join(__dirname, "..", "..", "src", "styles", file), "utf8");

  it("koyu yazı listesi :where() ile düşük özgüllükte: ikincil hâller kendi yazı rengini korur", () => {
    const native = css("native-theme.css");
    expect(native).toMatch(/html\.cx-native\.dark\s*:where\(\s*\.apw-cta,/);
    expect(native).not.toMatch(/html\.cx-native\.dark\s*:is\(\s*\.apw-cta,/);
    // Seviye kontrolünün ana düğmesi listede (beyaz zeminde beyaz yazı kalıyordu).
    expect(native).toMatch(/:where\([^{]*\.lc-cta,[^{]*\)\s*\{\s*color: var\(--c-on-action\);/);
  });

  it("seçili hızlı sınav düğmesi ve ders düğmesi zeminine göre yazı alır", () => {
    const native = css("native-theme.css");
    expect(native).toMatch(/html\.cx-native\.dark \.apw \.apw-tracks :is\(\.apw-quick-btn--on, \.apw-quick-btn--on:hover\) \{\s*color: var\(--c-on-action\);/);
    expect(native).toMatch(/html\.cx-native\.dark :where\(\.als-cta\) \{\s*color: var\(--als-on-action, var\(--c-on-action\)\);/);
    // Kareli Defter'de ders düğmesinin zemini çivit: yazısı beyaz kalır.
    expect(css("live-notebook.css")).toMatch(/--als-action: #4338ca;\s*--als-on-action: #ffffff;/);
  });
});
