import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { examResultBar, EXAM_RESULT_COPY } from "@/lib/learning/mock-exam/result-view";

/* P11 (17 Aralık 2026, bayrak ui.v2.deneme, kapalı): deneme koşucusu, inceleme ve sonuç ekranı. */

const read = (path: string) => readFileSync(path, "utf8");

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
    expect(page).toContain("{deneme ? (\n          <ExamResultV2");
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
      const selector = rule.slice(0, rule.indexOf("{")).trim();
      if (selector.startsWith(".cx-exam-result")) continue;
      for (const part of selector.split(",")) expect(part.trim()).toMatch(/^\[data-ui~="deneme"\] /);
    }
    expect(css).toMatch(/\.mock-exam-topbar \{[\s\S]*?backdrop-filter: none/);
    expect(css).toMatch(/\.exam-review-hero,[\s\S]*?backdrop-filter: none/);
    expect(css).toMatch(/\[data-timer="urgent"\] \{[\s\S]*?animation: none/);
    expect(css).toMatch(/\.mock-exam-progress \{[\s\S]*?height: 6px/);
  });
  it("açık uçlu cevap yazılırken alt çubuk akışa iner", () => {
    expect(css).toMatch(/\.mock-exam-root:has\(\.mock-exam-answer:focus\) \.mock-exam-footer \{\s*position: static/);
  });
});
