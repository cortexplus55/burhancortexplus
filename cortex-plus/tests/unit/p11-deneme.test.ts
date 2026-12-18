import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { examResultBar, EXAM_RESULT_COPY } from "@/lib/learning/mock-exam/result-view";

/* P11 (17 Aralık 2026, bayrak ui.v2.deneme, kapalı): deneme koşucusu, inceleme ve sonuç ekranı. */

const read = (path: string) => readFileSync(path, "utf8");

/** Seçici listesini yalnız parantez dışındaki virgüllerden böler. */
function topLevelSelectors(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of selector) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}

describe("soru başına çubuk", () => {
  it("soru sırasıyla; değerlendirmesi olmayan soru boş; etiket sayıları söyler", () => {
    const bar = examResultBar(["q1", "q2", "q3", "q4"], [
      { questionId: "q3", verdict: "yanlis" },
      { questionId: "q1", verdict: "dogru" },
      { questionId: "q2", verdict: "kismen" },
    ]);
    expect(bar.cells).toEqual(["dogru", "kismen", "yanlis", "bos"]);
    expect(bar.label).toBe("4 soru: 1 doğru, 1 kısmen, 1 yanlış, 1 boş");
  });
  it("sıra yoksa değerlendirme sırası; hiç yoksa boş", () => {
    expect(examResultBar([], [{ questionId: "a", verdict: "dogru" }]).cells).toEqual(["dogru"]);
    expect(examResultBar([], []).label).toBe("");
  });
});

describe("sayfalar", () => {
  it("bayrak tanımlı ve panelde", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"deneme"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.deneme"');
  });

  it("sonuç: bayrak açıkken büyük puan, çubuk ve tek ana düğme; kapalıyken soru sırası sorgusu yok", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/sonuc/page.tsx");
    expect(page).toContain('uiV2("deneme", user.id)');
    expect(page).toMatch(/deneme && attempt\?\.exam_id\s*\?\s*await supabase\.from\("practice_exam_questions"\)/);
    // Girinti ve satır sonundan bağımsız (18 Aralık 2026: gövde UiScope ile sarıldı, girinti iki boşluk arttı).
    expect(page).toMatch(/\{deneme \? \(\s*<ExamResultV2/);
    expect(page).toContain('<UiScope keys={deneme ? ["deneme"] : []}>');
    expect(page).toContain("?filtre=yanlis");
    expect(EXAM_RESULT_COPY.study).toBe("Yanlışlarımı çalış");
    // Ana düğme tek: öbür yollar sade bağlantı.
    const v2 = page.slice(page.indexOf("function ExamResultV2"));
    expect(v2.match(/cx-exam-result-cta/g)).toHaveLength(1);
  });

  it("inceleme: ?filtre=yanlis doğru olmayanlarla açar; koşucu ve inceleme sarmalayıcıyla", () => {
    const incele = read("src/app/deneme-sinavlari/[prepId]/deneme/[examId]/incele/page.tsx");
    expect(incele).toContain('initialFilter={filtre === "yanlis" ? "wrong" : "all"}');
    expect(incele).toContain('<UiScope keys={deneme ? ["deneme"] : []}>');
    expect(read("src/components/parity/exam-question-review-client.tsx")).toContain("useState<\"all\" | \"correct\" | \"wrong\">(initialFilter)");
    expect(read("src/app/deneme-sinavlari/[prepId]/deneme/[examId]/page.tsx")).toContain('...(deneme ? ["deneme"] : [])');
  });
});

describe("görünüm", () => {
  const css = read("src/styles/ui-v2-deneme.css").replace(/\/\*[\s\S]*?\*\//g, "");
  it("koşucu ve inceleme kuralları yalnız sarmalayıcı altında; bulanıklık ve sonsuz yanıp sönme kalkar", () => {
    for (const rule of css.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      // @media bloğunun içindeki kural da kapsam altında olmalı (18 Aralık 2026: dokunmatik ve telefon kuralları).
      const selector = rule
        .slice(0, rule.lastIndexOf("{"))
        .replace(/^@media[^{]*\{/, "")
        .trim();
      // Sonuç kuralları da sarmalayıcı altında (18 Aralık 2026: sonuç sayfası UiScope ile sarıldı). Seçici listesi
      // yalnız en dış virgüllerden bölünür (`:is(a, b)` içindeki virgül ayrı seçici değil).
      for (const part of topLevelSelectors(selector)) expect(part.trim()).toMatch(/^\[data-ui~="deneme"\] /);
    }
    expect(css).toMatch(/\.mock-exam-topbar \{[\s\S]*?backdrop-filter: none/);
    expect(css).toMatch(/\.exam-review-hero,[\s\S]*?backdrop-filter: none/);
    expect(css).toMatch(/\[data-timer="urgent"\] \{[\s\S]*?animation: none/);
    // 6 px token'dan (--cx-progress-h, 18 Aralık 2026: ham px yerine token).
    expect(css).toMatch(/\.mock-exam-progress \{[\s\S]*?height: var\(--cx-progress-h\)/);
  });
  it("tasarım sistemi: token, tek ana eylem, odak, num-l gradyan rakam (18 Aralık 2026)", () => {
    // Ham renk ve token yedeği yok; ham px yalnız odak halkası (1 px / 3 px) ve kırılma noktası.
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/var\(--[a-z0-9-]+,/);
    const px = css.replace(/outline: 1px|outline-offset: 3px|@media \(max-width: \d+px\)/g, "").match(/\d+px/g);
    expect(px).toBeNull();
    expect(css).toMatch(/:focus-visible \{\s*outline: 1px solid var\(--cx-focus\);\s*outline-offset: 3px;/);
    expect(css).toMatch(/\.cx-exam-result-cta \{[\s\S]*?background: var\(--cx-gradient-brand\);[\s\S]*?color: var\(--cx-text-on-brand\);/);
    // Anlam rengi eşlemeleri tam sınıf sözcüğüyle: `hover:` önekli ve saydam varyantlar yakalanmaz.
    expect(css).not.toMatch(/\[class\*="(text|bg)-(emerald|rose|amber|violet)-(\d+)?"\]/);
    const page = read("src/app/deneme-sinavlari/[prepId]/sonuc/page.tsx");
    expect(page).toContain('className="cx-exam-result-score cx-t-num-l"');
    expect(read("src/components/parity/exam-question-review-client.tsx")).toContain("data-cx-option={answerOptionState({");
  });
  it("açık uçlu cevap yazılırken alt çubuk akışa iner", () => {
    expect(css).toMatch(/\.mock-exam-root:has\(\.mock-exam-answer:focus\) \.mock-exam-footer \{\s*position: static/);
  });
});
