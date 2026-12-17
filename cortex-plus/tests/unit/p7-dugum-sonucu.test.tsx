// @vitest-environment jsdom
/*
  P7 (17 Aralık 2026, denetim planı): düğüm sonucu yön veren ekran. Bayrak `ui.v2.sonuc` (kapalı). Kabul: ilk görünen
  şey eksik sayısı; ekranda tek marka düğmesi; kart destesi kayar; veri sunucuda (iskelet yanıp sönmez). Puanlama
  değişmez.
*/
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari/p1/dugum/n1/sonuc",
  useParams: () => ({ prepId: "p1", nodeId: "n1" }),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

import { NodeResultV2, NEXT_STEP_LABEL, PRACTICE_AGAIN_LABEL } from "@/components/parity/node-result-v2";
import { ENTRY_PROMPT_KEY, STUDY_THIS_LABEL, BACK_TO_PATH_LABEL } from "@/components/parity/weak-area-deck";
import {
  isNodeResultPath,
  RESULT_DECK_MAX,
  resultHeadline,
  resultMonoLine,
  weakAreaDeck,
  type WeakAreaRow,
} from "@/lib/learning/result-deck";
import ExamNodeLoading from "@/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/loading";
import { UI_V2_KEYS } from "@/lib/ui-v2/flags";

const read = (path: string) => readFileSync(path, "utf8");

const ROWS: WeakAreaRow[] = [
  { id: "m1", claim: "İyonik bağın oluşumu", corrected: "Elektron alışverişiyle", questionPreview: "Elektron ortaklaşmasıyla" },
  { id: "m2", claim: "Mol kavramı", corrected: "6,02 × 10²³ tanecik", questionPreview: null },
  { id: "m3", claim: "Hız ile ivme farkı", corrected: null, questionPreview: "Aynı şey" },
];

beforeEach(() => {
  push.mockReset();
  window.sessionStorage.clear();
});
afterEach(() => cleanup());

describe("başlık, deste ve ölçü satırı (saf)", () => {
  it("eksik sayısı yanlış cevaptan; hepsi doğruysa Konu tamam; ölçümsüzde Adım tamam", () => {
    expect(resultHeadline({ score: 7, total: 10 })).toEqual({ text: "3 eksik bulundu", tone: "gaps", gaps: 3 });
    expect(resultHeadline({ score: 10, total: 10 })).toMatchObject({ text: "Konu tamam", tone: "done" });
    expect(resultHeadline({ score: null, total: 0 })).toMatchObject({ text: "Adım tamam", tone: "neutral" });
  });

  it("kartlar sırayla 'EN ZAYIF ALAN i/n', tek cümle teşhis; aynı alan bir kez; en çok altı", () => {
    const cards = weakAreaDeck([...ROWS, { ...ROWS[0]!, id: "m4" }]);
    expect(cards.map((card) => card.label)).toEqual(["EN ZAYIF ALAN 1/3", "EN ZAYIF ALAN 2/3", "EN ZAYIF ALAN 3/3"]);
    expect(cards[0]!.diagnosis).toBe("Doğrusu «Elektron alışverişiyle»; senin cevabın «Elektron ortaklaşmasıyla».");
    expect(cards[1]!.diagnosis).toBe("Doğrusu «6,02 × 10²³ tanecik».");
    expect(cards[2]!.diagnosis).toBe("Bu noktayı bir kez daha çalışmak gerekiyor.");
    for (const card of cards) expect(card.diagnosis.split(/[.!?]\s/).length).toBe(1);
    expect(cards[0]!.studyPrompt).toContain("«İyonik bağın oluşumu» noktasında yanıldım");
    const many = weakAreaDeck(Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, claim: `Alan ${i}`, corrected: "A", questionPreview: null })));
    expect(many).toHaveLength(RESULT_DECK_MAX);
  });

  it("ölçü satırı küçük: puan, doğruluk, süre, yıldız, artış", () => {
    expect(resultMonoLine({ score: 7, total: 10, pct: 70, minutes: 6, stars: 7, gain: 12 })).toBe(
      "Puan 7/10 · Doğruluk %70 · 6 dk · +7 yıldız · Hâkimiyet +%12",
    );
    expect(resultMonoLine({ score: 5, total: 8, pct: 63, minutes: null, scoreLabel: "Bildiğin kartlar" })).toBe("Kart 5/8 · Doğruluk %63");
    expect(resultMonoLine({ score: null, total: null, pct: null, minutes: 4 })).toBe("4 dk");
  });
});

function renderResult(score: number | null, total: number | null, rows: WeakAreaRow[] = ROWS) {
  const headline = resultHeadline({ score, total });
  return render(
    <NodeResultV2
      headline={headline}
      kicker="Konu testi · Kimya"
      mono={resultMonoLine({ score, total, pct: 70, minutes: 6 })}
      cards={headline.tone === "gaps" ? weakAreaDeck(rows) : []}
      prepId="p1"
      backHref="/deneme-sinavlari/p1"
      replayHref="/deneme-sinavlari/p1/dugum/n1"
      replayText="Tekrar incele"
      rewriteHref={null}
      attemptId="a1"
      nodeKind="quiz"
      levelHint={null}
    />,
  );
}

describe("ekran", () => {
  it("ilk görünen eksik sayısı; deste; tek marka düğmesi 'Bunu çalış' ve zayıf 'Yola dön'", () => {
    const { container } = renderResult(7, 10);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("3 eksik bulundu");
    expect(container.querySelector(".cx-result > h1")).toBe(container.querySelector("h1"));
    expect(container.querySelectorAll(".cx-result-card")).toHaveLength(3);
    expect(container.querySelectorAll(".is-brand")).toHaveLength(1);
    expect(screen.getByRole("button", { name: STUDY_THIS_LABEL }).className).toContain("is-brand");
    expect(screen.getByRole("link", { name: BACK_TO_PATH_LABEL }).getAttribute("href")).toBe("/deneme-sinavlari/p1");
    // Eski dört aşamalı kart ve büyük puan yok.
    expect(container.querySelector(".cp-node-result-score, .cp-node-result-stages, .cp-node-result-stats")).toBeNull();
  });

  it("'Bunu çalış' görünen kartın isteğini sohbetin yazma alanına koyar ve öğretmen sohbetini açar", () => {
    const { container } = renderResult(7, 10);
    const deck = container.querySelector(".cx-result-deck") as HTMLDivElement;
    Object.defineProperty(deck, "clientWidth", { value: 300, configurable: true });
    deck.scrollLeft = 300;
    fireEvent.scroll(deck);
    expect(container.querySelector(".cx-result-card[data-active]")?.getAttribute("aria-label")).toBe("EN ZAYIF ALAN 2/3");
    fireEvent.click(screen.getByRole("button", { name: STUDY_THIS_LABEL }));
    expect(window.sessionStorage.getItem(ENTRY_PROMPT_KEY)).toContain("«Mol kavramı» noktasında yanıldım");
    expect(push).toHaveBeenCalledWith("/deneme-sinavlari/p1/sohbet");
  });

  it("hepsi doğruysa 'Konu tamam' ve tek marka düğmesi 'Sıradaki adıma geç'", () => {
    const { container } = renderResult(10, 10);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Konu tamam");
    expect(container.querySelectorAll(".is-brand")).toHaveLength(1);
    expect(screen.getByRole("link", { name: NEXT_STEP_LABEL }).getAttribute("href")).toBe("/deneme-sinavlari/p1");
    expect(container.querySelector(".cx-result-deck")).toBeNull();
  });

  it("eksik var ama kayıt yoksa deste yok, tek marka düğmesi 'Tekrar çalış'", () => {
    const { container } = renderResult(6, 8, []);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2 eksik bulundu");
    expect(container.querySelectorAll(".is-brand")).toHaveLength(1);
    expect(screen.getByRole("link", { name: PRACTICE_AGAIN_LABEL })).toBeTruthy();
  });
});

describe("yükleniyor ekranı ve sayfa", () => {
  it("sonuç adresinde ders iskeleti değil durağan sonuç yer tutucusu (yanıp sönmez)", () => {
    expect(isNodeResultPath("/deneme-sinavlari/p1/dugum/n1/sonuc")).toBe(true);
    expect(isNodeResultPath("/deneme-sinavlari/p1/dugum/n1")).toBe(false);
    const { container } = render(<ExamNodeLoading />);
    expect(container.querySelector('[data-testid="result-skeleton"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="lesson-skeleton"], .animate-pulse')).toBeNull();
  });

  it("sayfa bayrağı okur; yeni ekranda zayıf alanlar bu denemenin yanılgı kayıtlarından, sahiplik süzgeciyle", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/sonuc/page.tsx");
    expect(page).toContain('uiV2("sonuc", user.id)');
    expect(page).toContain('.eq("attempt_id", attempt.id as string)');
    expect(page).toContain('.eq("user_id", user.id)');
    expect(page).toContain("<NodeResultV2");
    expect(UI_V2_KEYS).toContain("sonuc");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.sonuc"');
  });
});
