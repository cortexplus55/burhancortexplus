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

  it("sonuç: iki görünüm de incelemeyle aynı tek cevaplı soruları sayar", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/sonuc/page.tsx");
    expect(page).toContain('uiV2("deneme", user.id)');
    expect(page).toContain('createServiceClient().from("practice_exam_questions")');
    expect(page).toContain("isUsableExamQuestion(q)");
    expect(page).toContain("included.has(row.question_id)");
    expect(page).not.toContain("multiMcqScoringNote");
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
    // Kare çerçeve blokları seçici değildir (18 Aralık 2026, üst çubuğun kaydırmaya bağlı geçişi): adları bu dosyaya
    // özgü (`cx-deneme-`), yalnız bu dosyanın kurallarından çağrılır.
    const keyframes = css.match(/@keyframes\s+[\w-]+/g) ?? [];
    for (const name of keyframes) expect(name).toMatch(/^@keyframes cx-deneme-/);
    const rules = css.replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    for (const rule of rules.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      // @media ve @supports bloğunun içindeki kural da kapsam altında olmalı (18 Aralık 2026: dokunmatik, telefon ve
      // kaydırmaya bağlı geçiş kuralları).
      const selector = rule
        .slice(0, rule.lastIndexOf("{"))
        .replace(/^@(media|supports)[^{]*\{/, "")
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
  it("son tur (18 Aralık 2026): D/Y kendi kancası, şıklar, harita, düğme boyları, dokunma alanı, üst geçiş", () => {
    const runner = read("src/components/parity/exam-runner.tsx");
    // D/Y P10'un ortak kancasını taşımaz: ui.v2.sik açık, ui.v2.deneme kapalıyken şık gibi boyanıyordu.
    // Öğretici yanıt işleyicisinde de tür sınanır. Yalnız D/Y düğmelerinin JSX bloğunu incele.
    const start = runner.indexOf('{type === "true_false" &&');
    const end = runner.indexOf('{type === "numeric" &&', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const tf = runner.slice(start, end);
    expect(tf).not.toMatch(/data-cx-option=/);
    expect(tf).toContain('data-tf={on ? "on" : "off"}');
    expect(css).not.toMatch(/\.mock-exam-tf\[data-cx-option/);
    // Seçili hover'dan ayrı: iki basamak açık, 600, süs ✓ (ekran okuyucuya okunmaz).
    expect(css).toMatch(/\.mock-exam-tf\[data-tf="off"\]:hover \{\s*background: var\(--cx-bg-3\)/);
    expect(css).toMatch(/\.mock-exam-tf\[data-tf="on"\] \{\s*background: var\(--cx-bg-4\);[\s\S]*?font-weight: 600/);
    expect(css).toMatch(/\.mock-exam-tf\[data-tf="on"\]::before \{[\s\S]*?content: "✓" \/ "";/);
    // Deneme açıkken koşucu şıkları da yeni görünümde; kart bg-1 olduğu için boşta bg-2.
    expect(read("src/app/deneme-sinavlari/[prepId]/deneme/[examId]/page.tsx")).toContain('...(sik || deneme ? ["sik"] : [])');
    expect(css).toMatch(/\.mock-exam-card \[data-cx-option\] \{\s*background: var\(--cx-bg-2\);/);
    expect(css).toMatch(/\.mock-exam-card \[data-cx-option\]:focus-visible \{\s*outline: 1px solid var\(--cx-focus\);/);
    // Harita: yanıtlı hücre bg-2'den ayrı, geçerli soru zemin değiştirmez, token renkli iç halka.
    expect(css).toMatch(/\.mock-exam-cell\[data-answered\] \{\s*background: var\(--cx-brand-weak-plus\);/);
    expect(css).toMatch(/\.mock-exam-cell\[data-current\] \{\s*box-shadow: inset 0 0 0 var\(--cx-space-2\) var\(--cx-text-primary\);\s*\}/);
    // Düğme boyları tablodan: alt çubuk ve harita L, "Önceki" ve onay penceresi M.
    expect(css).toMatch(/:is\(\.mock-exam-footer, \.mock-exam-map\) \.cp-exam-continue--primary \{\s*height: var\(--cx-control-l\);/);
    expect(css).toMatch(/\.mock-exam-prev \{\s*gap: var\(--cx-space-6\);\s*height: var\(--cx-control-m\);\s*font: var\(--cx-t-button-s\);/);
    expect(css).toMatch(/\.mock-exam-modal :is\([^)]*\) \{[\s\S]*?padding-inline: var\(--cx-space-18\);\s*font: var\(--cx-t-button-s\);/);
    // Soru türü rozeti "Soru N" ile aynı üst veri yazısı; cevap alanının payı token'dan.
    expect(css).toMatch(/\.mock-exam-chip,\s*\[data-ui~="deneme"\] \.mock-exam-type \{\s*font: var\(--cx-t-meta-s\);/);
    expect(css).toMatch(/scroll-margin-bottom: calc\(var\(--cx-fade-edge\) \+ var\(--cx-control-l\) \+ var\(--cx-space-24\)\)/);
    // Telefonda 44 px dokunma alanı: sonuç sayfasının bağlantıları ve kayıt hatası düğmesi.
    const result = read("src/app/deneme-sinavlari/[prepId]/sonuc/page.tsx");
    expect(result).toContain('className="exam-result-back ');
    expect(result).toContain('className="exam-result-topic-link ');
    expect(css).toMatch(/\.exam-result-topic-link::after \{[\s\S]*?width: var\(--cx-tap-min\);\s*height: var\(--cx-tap-min\);/);
    expect(css).toMatch(/\.exam-result-step-link \{\s*display: inline-flex;\s*align-items: center;\s*min-height: var\(--cx-tap-min\);/);
    expect(css).toMatch(/\.mock-exam-save-error::after \{[\s\S]*?height: var\(--cx-tap-min\);/);
    // Üst çubuğun altında 64 px geçiş, yalnız kaydırınca (dururken ilerleme çizgisini örtmez).
    expect(css).toMatch(/@supports \(animation-timeline: scroll\(\)\) \{\s*\[data-ui~="deneme"\] \.mock-exam-topbar::after \{[\s\S]*?height: var\(--cx-fade-edge\);[\s\S]*?animation-timeline: scroll\(\);/);
  });
  it("açık uçlu cevap yazılırken alt çubuk akışa iner", () => {
    expect(css).toMatch(/\.mock-exam-root:has\(\.mock-exam-answer:focus\) \.mock-exam-footer \{\s*position: static/);
  });
});
