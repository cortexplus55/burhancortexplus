// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { collectLiveUnits } from "@/components/parity/live-notebook/live-engine";
import { planNotebookVoice } from "@/components/parity/live-notebook/voice-plan";

function plan(html: string) {
  const scope = document.createElement("div");
  scope.className = "als-step-content";
  scope.innerHTML = html;
  return planNotebookVoice(collectLiveUnits(scope).map(({ el }) => el));
}
const words = (s: string) => s.split(" ").map(w => `<span class="lw">${w} </span>`).join("");
const prose = (html: string) => `<div class="als-slide"><div class="als-body"><p>${html}</p></div></div>`;

describe("Canlı Defter ses planı", () => {
  it("kelime konumlarını yazım birimlerine bağlar, boşlukları ve tek parçalık vurguyu korur", () => {
    const result = plan('<h1 class="als-heading">Başlık</h1>' + prose(
      '<span class="lw">   </span>' +
      '<span class="lw">Işık   </span><mark class="lw lw-hl">yeşil   yaprak</mark>' +
      '<span class="lw">için</span><span class="lw">gerekli.</span>',
    ));
    expect(result).toEqual([{
      text: "Işık yeşil yaprak için gerekli.",
      cues: [{ offset: 0, unit: 1 }, { offset: 5, unit: 2 }, { offset: 18, unit: 3 }, { offset: 23, unit: 4 }],
    }]);
  });

  it("KaTeX ve düz formülü birer kez okur, sesin sonraki konumu dönüştürülmüş metne aittir", () => {
    const html = '<span class="lw lw-atom"><span class="katex"><annotation encoding="application/x-tex">\\sqrt{9}</annotation><span>√9</span></span></span>' +
      '<span class="lw">ve</span><span class="lw lw-atom" data-lw-math="x^2">eski</span>' +
      '<span class="lw">.</span><span class="lw lw-atom">2+2=4</span>';
    const result = plan(prose(html));
    expect(result[0]).toEqual({
      text: "kök 9 ve x kare.",
      cues: [{ offset: 0, unit: 0 }, { offset: 6, unit: 1 }, { offset: 9, unit: 2 }],
    });
    expect(result[1]).toEqual({ text: "2 artı 2 eşittir 4", cues: [{ offset: 0, unit: 4 }] });
    expect(plan(prose('<span class="lw lw-atom">\\unknown{xyz}</span>'))).toEqual([]);
  });

  it("soruları, gizli çözümleri, kaynak dosyalarını ve denetimleri seslendirmez", () => {
    const skip = words("Bu okunmamalı");
    const question = `<section class="als-check"><div class="als-body">${skip}</div></section>`;
    expect(plan(question)).toEqual([]);
    const result = plan(question + prose(
      `<button>${skip}</button><span hidden>${skip}</span><span aria-hidden="true">${skip}</span>` +
      `<span class="als-source">${skip}</span><span data-lw-skip>${skip}</span>` +
      words("Konu anlatımı.") +
      `<span class="lw lw-block">Kart</span>`,
    ) + `<details><summary>Genel</summary>${prose(skip)}</details>`);
    expect(result.map(c => c.text)).toEqual(["Konu anlatımı."]);
  });

  it("kapanış ve özet maddelerini ayrı okur, sonraki konu önerilerini dahil etmez", () => {
    const result = plan(`<ul class="als-closing"><li><span class="als-closing-text">${words("Bir")}</span></li></ul>` +
      `<ul class="als-list"><li>${words("İki")}</li><li>${words("Üç")}</li></ul>` +
      `<ul class="als-list als-list--muted"><li>${words("Sıradaki")}</li></ul>`);
    expect(result.map(c => c.text)).toEqual(["Bir", "İki", "Üç"]);
  });

  it("Türkçe kısaltma, ondalık ve cümle sonlarını ayırt eder", () => {
    const result = plan(prose(words("Prof. Dr. Elif 3,5 saat çalıştı. T.C. tarihi nedir?")));
    expect(result.map(c => c.text)).toEqual(["Prof. Dr. Elif 3,5 saat çalıştı.", "T.C. tarihi nedir?"]);
  });

  it("uzun paragraflarda adım kaybetmeden kısa parçalar ve tam UTF-16 konumları üretir", () => {
    const tokens = Array.from({ length: 120 }, (_, i) => i < 24 ? "su" : i % 2 ? "özellikleri" : "ışığın");
    const chunks = plan(prose(words(tokens.join(" "))));
    expect(chunks.map(c => c.text).join(" ")).toBe(tokens.join(" "));
    expect(chunks.flatMap(c => c.cues.map(t => t.unit))).toEqual(tokens.map((_, i) => i));
    for (const { text, cues } of chunks) {
      expect(text.length).toBeLessThanOrEqual(80);
      expect(cues.length).toBeLessThanOrEqual(12);
      for (const { offset, unit } of cues) expect(text.slice(offset).startsWith(tokens[unit])).toBe(true);
    }
  });
});
