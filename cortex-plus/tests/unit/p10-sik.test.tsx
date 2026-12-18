// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { answerOptionState, ANSWER_OPTION_STATUS } from "@/lib/learning/answer-option";
import { AnswerOptionStatus } from "@/components/learning/answer-option-status";
import { useUiScopeOnPage } from "@/lib/ui-v2/use-in-scope";

/* P10 (17 Aralık 2026, bayrak ui.v2.sik, kapalı): cevap şıkları tek bileşen görünümü. */

const read = (path: string) => readFileSync(path, "utf8");
afterEach(() => cleanup());

describe("şık durumu", () => {
  it("cevaptan önce seçili/boşta; sonra doğru, yanlış, kaçırılan", () => {
    expect(answerOptionState({ revealed: false, selected: true, correct: true })).toBe("selected");
    expect(answerOptionState({ revealed: false, selected: false, correct: true })).toBe("idle");
    expect(answerOptionState({ revealed: true, selected: true, correct: true })).toBe("right");
    expect(answerOptionState({ revealed: true, selected: true, correct: false })).toBe("wrong");
    // Tek cevaplıda seçilmeyen doğru yeşil (doğruyu açıklamadan aramasın); çok cevaplıda "kaçırıldı".
    expect(answerOptionState({ revealed: true, selected: false, correct: true })).toBe("right");
    expect(answerOptionState({ revealed: true, selected: false, correct: true, multi: true })).toBe("missed");
    expect(answerOptionState({ revealed: true, selected: false, correct: false })).toBe("idle");
    expect(ANSWER_OPTION_STATUS).toEqual({ right: "Doğru", wrong: "Yanlış", missed: "Kaçırıldı" });
  });

  it("ekran okuyucu metni yalnız bayrak açıkken", async () => {
    function Harness() {
      const on = useUiScopeOnPage("sik");
      return <AnswerOptionStatus state="missed" on={on} />;
    }
    const off = render(<Harness />);
    expect(screen.queryByText("Kaçırıldı")).toBeNull();
    off.unmount();
    await act(async () => {
      render(
        <div data-ui="sik">
          <Harness />
        </div>,
      );
    });
    expect(screen.getByText("Kaçırıldı").className).toContain("cx-sr-only");
  });
});

describe("yedi yer aynı kancayı yazar", () => {
  const places: Array<[string, RegExp]> = [
    ["src/components/parity/exam-quiz-play.tsx", /data-cx-option=\{showGreen \? "right"/],
    ["src/components/parity/exam-lesson-steps.tsx", /data-cx-option=\{answerOptionState\(/],
    ["src/components/parity/exam-runner.tsx", /data-cx-option=\{on \? "selected" : "idle"\}/],
    ["src/components/duel/duel-play.tsx", /data-cx-option="idle"/],
    ["src/components/parity/prep-review-session.tsx", /data-cx-option=\{answerOptionState\(/],
    ["src/components/learning/studio/quiz-studio.tsx", /data-cx-option=\{answerOptionState\(/],
    ["src/components/learning/twin-question-card.tsx", /data-cx-option=\{answerOptionState\(/],
  ];
  it.each(places)("%s", (file, hook) => {
    const source = read(file);
    expect(source).toMatch(hook);
    expect(source).toContain("data-cx-letter");
  });

  it("sayfalar sarmalayıcıyı bayrakla çizer", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"sik"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.sik"');
    for (const page of [
      "src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/page.tsx",
      "src/app/deneme-sinavlari/[prepId]/deneme/[examId]/page.tsx",
      "src/app/duello/[code]/page.tsx",
      "src/app/deneme-sinavlari/[prepId]/tekrar/page.tsx",
      "src/app/studio/quiz/page.tsx",
    ]) {
      const source = read(page);
      expect(source, page).toMatch(/uiV2\("sik", user(Id|\.id)\)/);
      expect(source, page).toContain('import "@/styles/ui-v2-sik.css"');
    }
  });
});

describe("görünüm", () => {
  const css = read("src/styles/ui-v2-sik.css").replace(/\/\*[\s\S]*?\*\//g, "");
  it("kurallar yalnız sarmalayıcının altında", () => {
    for (const rule of css.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{")).trim();
      if (selector.startsWith(".cx-sr-only")) continue;
      for (const part of selector.split(",")) expect(part.trim()).toMatch(/^\[data-ui~="sik"\] /);
    }
  });
  it("en az 56 px, 40 px harf rozeti, kaçırılan doğru yeşil işaret", () => {
    expect(css).toMatch(/\[data-cx-option\] \{[\s\S]*?min-height: 56px/);
    // 18 Aralık 2026: rozet ölçüsü ham px yerine token (--cx-control-s = 40 px; değer aynı).
    expect(css).toMatch(/\[data-cx-letter\] \{[\s\S]*?width: var\(--cx-control-s\);[\s\S]*?height: var\(--cx-control-s\)/);
    expect(css).toMatch(/\[data-cx-option="missed"\] \[data-cx-letter\] \{[\s\S]*?color: var\(--cx-success\)/);
    expect(css).not.toMatch(/warning|amber|#f59e0b/);
  });

  /* 18 Aralık 2026, tasarım denetimi: token, odak, hareket, basamak. */
  it("yalnız token: ham renk ve yedek değer yok; odak 1 px / 3 px", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(css).not.toMatch(/var\(--[\w-]+,/);
    expect(css).toMatch(/\[data-cx-option\]:focus-visible \{\s*outline: 1px solid var\(--cx-focus\);\s*outline-offset: 3px;/);
  });
  it("gölge, parlama, sarsıntı, kayma yok", () => {
    expect(css).toMatch(/\[data-cx-option\]\[data-cx-option\] \{[\s\S]*?box-shadow: none;\s*animation: none;\s*transform: none;/);
  });
  it("şık kabının bir üst basamağı: kap bg-1 olan yerlerde bg-2, ikiz soruda bg-3", () => {
    expect(css).toMatch(/\.cp-duel-card \[data-cx-option\]\[data-cx-option="idle"\],[\s\S]*?background: var\(--cx-bg-2\)/);
    expect(css).toMatch(/\.als-check:not\(\[data-ui~="ders"\] \.als-check\) \[data-cx-option\]\[data-cx-option="idle"\] \{[\s\S]*?background: var\(--cx-bg-2\)/);
    expect(css).toMatch(/\.cp-twin \[data-cx-option\]\[data-cx-option="idle"\] \{\s*background: var\(--cx-bg-3\)/);
    // Bekleme kartındaki kısa tekrar da bg-1 kap (prep-review.css .cp-review--embedded).
    expect(css).toMatch(/\.cp-review--embedded \[data-cx-option\]\[data-cx-option="idle"\],[\s\S]*?background: var\(--cx-bg-2\)/);
  });
  it("kayan rozette boştaki harf okunur (text-disabled değil), üzerine gelince text-primary", () => {
    expect(css).toMatch(/\.cp-review--embedded \[data-cx-option\]\[data-cx-option="idle"\] \[data-cx-letter\],[\s\S]*?\{\s*background: var\(--cx-bg-3\);\s*color: var\(--cx-text-secondary\);/);
    expect(css).toMatch(/\.cp-twin \[data-cx-option\]\[data-cx-option="idle"\] \[data-cx-letter\] \{\s*color: var\(--cx-text-secondary\);/);
    expect(css).toMatch(/\.cp-twin \[data-cx-option\]\[data-cx-option="selected"\] \[data-cx-letter\] \{\s*background: var\(--cx-bg-3\);\s*color: var\(--cx-text-primary\);/);
  });
  it("'Doğru yanıt' rozeti küçük rozet (20) ve doğru şıkta harf rozetinin çifti", () => {
    expect(css).toMatch(/\.cp-quiz-correct-badge \{[\s\S]*?min-height: var\(--cx-space-20\)/);
    expect(css).toMatch(/\[data-cx-option="right"\] \.cp-quiz-correct-badge \{\s*background: var\(--cx-success\);\s*color: var\(--cx-text-inverted\);/);
  });
  it("ders içi testte durum metni harf ile metinden sonra (esnek metin kalsın)", () => {
    const source = read("src/components/parity/exam-lesson-steps.tsx");
    const block = source.slice(source.indexOf("const optionState = answerOptionState({ revealed, selected: isPicked"));
    expect(block.indexOf("<RichBody text={option}")).toBeLessThan(block.indexOf("<AnswerOptionStatus"));
  });
});
