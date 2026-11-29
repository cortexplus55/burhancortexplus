// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import {
  ANALYSIS_EMPTY_TEXT,
  MasteryAnalysis,
  MEASURE_LABEL,
  PersonalPlanPanel,
  REINFORCE_VISIBLE,
  STUDY_LABEL,
  allSuggestionsLabel,
  hasMapData,
  weakSuggestions,
} from "@/components/level-check/mastery-map";
import { buildMapUnit, type MapUnitInput } from "@/lib/mastery-map/plan";
import { withoutOutcomeCode } from "@/lib/learning/path-labels";
import { PREP_VIEW_EVENT, requestPrepView } from "@/lib/learning/prep-view";
import { fakeLevelApi } from "@/app/e2e/level-fake";

/*
  Hazırlık sayfası sekmeleri (29 Kasım 2026, ürün sahibinin isteği): ilk ekran başlık, özet ve çalışma yolu. Ünite
  seviye kontrolü, hakimiyet haritası, pekiştirme önerisi ve kişisel program kendi sekmelerinde; pekiştirme önerisinde
  müfredat kodu yok, ilk 5 satır ve "Tüm önerileri gör (N)"; veri yokken 12 boş ünite yerine tek yönlendirme kartı.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/p",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const weak = { alpha: 1, beta: 3, n: 2 };
const none = { alpha: 1, beta: 1, n: 0 };

function units(count: number, data: boolean): MapUnitInput[] {
  return Array.from({ length: count }, (_, u) => ({
    unitId: `kpss#${u + 1}`,
    title: `Ünite ${u + 1}`,
    order: u,
    selfRating: null,
    outcomes: [0, 1].map((o) => {
      const code = `KPSS.GC.TR.${u + 1}.${String.fromCharCode(97 + o)}`;
      return { outcomeId: `kpss#${u + 1}#${o}`, code, text: `${code} Ünite ${u + 1} kazanımı ${o + 1}.`, state: data ? weak : none, extra: 0 };
    }),
  }));
}

const NODES: HomeNode[] = [
  { id: "n0", kind: "lesson", title: "Ders", dayIndex: 1, sortOrder: 0, status: "ready" },
  { id: "n1", kind: "quiz", title: "Konu testi", dayIndex: 1, sortOrder: 1, status: "locked" },
];

function home(extra: Partial<Parameters<typeof ExamPrepHome>[0]> = {}) {
  return render(
    <ExamPrepHome
      prepId="p"
      title="KPSS Tarih (Genel Kültür) Hazırlığı"
      examType="KPSS"
      examDate={null}
      daysLabel=""
      progressPct={0}
      nodes={NODES}
      hasTopic
      needsIntro={false}
      startHref="/deneme-sinavlari"
      topicLabels={["Ünite 1"]}
      materials={[]}
      {...extra}
    />,
  );
}

describe("sekmeler", () => {
  it("belgeli hazırlıkta iki sekme: Çalışma Yolu ve İlerleme", () => {
    home();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.replace(/%\d+/, "").trim())).toEqual(["Çalışma Yolu", "İlerleme"]);
  });

  it("resmî müfredat hazırlığında dört sekme; varsayılan Çalışma Yolu ve sekmeler panelleri değiştirir", () => {
    home({ analysis: <p>ANALİZ İÇERİĞİ</p>, program: <p>PROGRAM İÇERİĞİ</p> });
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent?.replace(/%\d+/, "").trim())).toEqual(["Çalışma Yolu", "Kişisel Program", "Analiz & Pekiştirme", "İlerleme"]);
    expect(screen.getByRole("tab", { name: "Çalışma Yolu" }).getAttribute("aria-selected")).toBe("true");
    // İlk ekran: analiz ve program yolun üstünde değil.
    expect(screen.queryByText("ANALİZ İÇERİĞİ")).toBeNull();
    expect(screen.queryByText("PROGRAM İÇERİĞİ")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Kişisel Program" }));
    expect(screen.getByTestId("prep-panel-program").textContent).toContain("PROGRAM İÇERİĞİ");
    expect(screen.queryByText("ANALİZ İÇERİĞİ")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Analiz & Pekiştirme" }));
    expect(screen.getByTestId("prep-panel-analiz").textContent).toContain("ANALİZ İÇERİĞİ");
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe("cp-prep-tab-analiz");

    // Sekme içinden yola dönüş (olayla).
    window.scrollTo = vi.fn() as never;
    act(() => requestPrepView("yol"));
    expect(screen.getByRole("tab", { name: "Çalışma Yolu" }).getAttribute("aria-selected")).toBe("true");
  });

  it("bilinmeyen olay sekmeyi değiştirmez", () => {
    home({ analysis: <p>A</p>, program: <p>B</p> });
    act(() => {
      window.dispatchEvent(new CustomEvent(PREP_VIEW_EVENT, { detail: "yanlis" }));
    });
    expect(screen.getByRole("tab", { name: "Çalışma Yolu" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("pekiştirme önerisi", () => {
  it("kazanım kodu metinde görünmez", () => {
    expect(withoutOutcomeCode("KPSS.GC.TR.1.a İslamiyet öncesi Türk devletleri")).toBe("İslamiyet öncesi Türk devletleri");
    expect(withoutOutcomeCode("T.O.5.5 Metinde geçen anlam")).toBe("Metinde geçen anlam");
    expect(withoutOutcomeCode("M.Ö. 3000 yılında")).toBe("M.Ö. 3000 yılında");
  });

  it("öncelik: en düşük ustalık önce", () => {
    const list = units(3, true).map(buildMapUnit);
    list[2]!.outcomes[0]!.state = { alpha: 1, beta: 9, n: 3 };
    const ranked = weakSuggestions(list.map((unit) => buildMapUnit(unit)));
    expect(ranked[0]!.outcome.outcomeId).toBe("kpss#3#0");
  });

  it(`ilk ${REINFORCE_VISIBLE} satır sade liste; kalanı "Tüm önerileri gör (N)"; satırda kod yok, tek küçük düğme`, () => {
    render(<MasteryAnalysis prepId="p" units={units(12, true)} api={fakeLevelApi({ guest: false })} />);
    const panel = screen.getByTestId("mm-weak");
    const rows = within(panel).getAllByTestId("mm-weak-new-test");
    expect(rows).toHaveLength(REINFORCE_VISIBLE);
    for (const button of rows) {
      expect(button.textContent).toBe(STUDY_LABEL);
      expect(button.className).toBe("mm-go");
      expect(button.closest("li")!.textContent).not.toMatch(/KPSS\.GC/);
    }
    expect(panel.textContent).not.toMatch(/KPSS\.GC/);
    const more = screen.getByTestId("mm-weak-more");
    expect(more.textContent).toBe(allSuggestionsLabel(24));
    fireEvent.click(more);
    expect(within(panel).getAllByTestId("mm-weak-new-test")).toHaveLength(24);
    expect(more.textContent).toBe("Daha az göster");
  });

  it("5 ya da daha az öneride açma düğmesi yok", () => {
    render(<MasteryAnalysis prepId="p" units={units(2, true)} api={fakeLevelApi({ guest: false })} />);
    expect(screen.getAllByTestId("mm-weak-new-test")).toHaveLength(4);
    expect(screen.queryByTestId("mm-weak-more")).toBeNull();
  });
});

describe("veri yokken", () => {
  it("12 boş ünite yerine tek yönlendirme kartı ve tek 'Seviyeyi ölç' düğmesi", () => {
    const input = units(12, false);
    expect(hasMapData(input.map(buildMapUnit))).toBe(false);
    render(<MasteryAnalysis prepId="p" units={input} api={fakeLevelApi({ guest: false })} />);
    expect(screen.getByTestId("analysis-empty").textContent).toContain(ANALYSIS_EMPTY_TEXT);
    expect(screen.queryAllByTestId("mm-unit")).toHaveLength(0);
    expect(screen.queryByTestId("net-card")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: MEASURE_LABEL })).toBeTruthy();
  });

  it("ünite kontrolü varsa 'Seviyeyi ölç' kontrolü hemen başlatır; yoksa yola döner", async () => {
    render(<MasteryAnalysis prepId="p" units={units(3, false)} api={fakeLevelApi({ guest: false })} unitCheck={{ unitId: "e2e-prog#2", unitTitle: "Ünite 1" }} />);
    fireEvent.click(screen.getByRole("button", { name: MEASURE_LABEL }));
    expect(await screen.findByTestId("level-runner")).toBeTruthy();
    cleanup();

    const onView = vi.fn();
    window.addEventListener(PREP_VIEW_EVENT, onView);
    render(<MasteryAnalysis prepId="p" units={units(3, false)} api={fakeLevelApi({ guest: false })} />);
    fireEvent.click(screen.getByRole("button", { name: MEASURE_LABEL }));
    expect((onView.mock.calls[0]![0] as CustomEvent).detail).toBe("yol");
    window.removeEventListener(PREP_VIEW_EVENT, onView);
  });
});

describe("kişisel program", () => {
  it("özet şeridi (toplam, senin zamanın, kalan hedef, ünite) ve hizalı satırlar", () => {
    render(<PersonalPlanPanel units={units(4, true)} daysLeft={2} dailyMinutes={60} />);
    const strip = screen.getByTestId("plan-strip").textContent ?? "";
    for (const label of ["Toplam plan", "Senin zamanın", "Kalan hedef", "Ünite"]) expect(strip).toContain(label);
    expect(strip).toContain("2 gün × 60 dk");
    const rows = screen.getByTestId("plan-list").querySelectorAll("li.pp-row");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.querySelector(".pp-row-title")?.textContent).toMatch(/^Ünite \d+$/);
      expect(row.querySelector(".pp-hours")?.textContent).toMatch(/saat|dk/);
    }
  });
});

describe("hazırlık sayfası kaynağı", () => {
  const page = readFileSync("src/app/deneme-sinavlari/[prepId]/page.tsx", "utf8");
  it("analiz ve program yolun üstünde değil, ExamPrepHome'un sekmelerinde", () => {
    expect(page).not.toContain("<UnitLevelCheck");
    expect(page).not.toContain("<MasteryMap");
    expect(page).toMatch(/analysis=\{/);
    expect(page).toMatch(/program=\{/);
    // Kamp teklifi yolun sonunda (ilk ekranda yolun önüne geçmez).
    expect(page).toMatch(/pathFooter=\{camp \?/);
  });

  it("sıradaki adım kartı telefonda da akışta: sabit değil, ölçülen yükseklik ve alt pay yok (29 Kasım 2026)", () => {
    const css = readFileSync("src/styles/prep-home-cx.css", "utf8");
    expect(css).not.toMatch(/--cp-next-h/);
    expect(css).not.toMatch(/\.cp-path-next--locked \{\s*position: fixed;/);
  });
});
