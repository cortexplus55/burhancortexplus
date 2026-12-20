import { describe, expect, it } from "vitest";
import { cleanSentence, SpokenTextStream } from "@/lib/tutor/realtime/spoken-text";
import { groundingBlock, planGrounding, runGrounding } from "@/lib/tutor/realtime/voice-grounding";

describe("Sesli öğretmenin konuşma sırası", () => {
  it("uzun yanıtta ondalık sayıyı ve saati bölmez, tek seferde gelen metinde de sınırı aşmaz", () => {
    for (const value of ["1,25", "10:30"]) {
      const text = `Başlangıç değeri ${value} olarak verilmiş. Şimdi karşılaştıralım.`;
      const limit = text.indexOf(value) + 3;
      for (const size of [1, 7, text.length]) {
        const stream = new SpokenTextStream({ maxChars: limit });
        const parts: string[] = [];
        for (let i = 0; i < text.length; i += size) {
          parts.push(...stream.push(text.slice(i, i + size)).sentences);
        }
        parts.push(...stream.flush().sentences);
        expect(parts.every(part => part.length <= limit)).toBe(true);
        expect(parts.some(part => part.includes(value))).toBe(true);
        expect(parts.join(" ")).toBe(text);
      }
    }
  });

  it("denklem başındaki eksiyi korur, liste işaretini okumaz", () => {
    expect(cleanSentence("- 2,5 + 1 = -1,5")).toBe("−2,5 + 1 = -1,5");
    expect(cleanSentence("- x = 4")).toBe("−x = 4");
    expect(cleanSentence("- Önce işarete bak.")).toBe("Önce işarete bak.");
  });

  it("tekrar ve mola için web aramaz, belge isteğini korur", () => {
    for (const text of ["En son dediğini tekrarlar mısın?", "Şu an hiç anlamadım.", "Şu anda ara verelim."]) {
      const plan = planGrounding({ text, uncertain: [] });
      expect(plan.web).toBe(false);
      expect(plan.webQuery).toBe(null);
    }
    const plan = planGrounding({ text: "En son gösterdiğin sayfa 4 benim notlarımda mı?", uncertain: [] });
    expect(plan.documents).toBe(true);
    expect(plan.web).toBe(false);
  });

  it("aynı sözde güncellik veya tanıma belirsizliği varsa araştırmayı korur", () => {
    expect(planGrounding({ text: "En son dediğin kural bugün de geçerli mi?", uncertain: [] }).reasons).toEqual(["verify"]);
    expect(planGrounding({ text: "En son dediğin terim ne?", uncertain: ["terim"] }).reasons).toEqual(["uncertain"]);
  });

  it("belgeden okunamayan satırların yerine web sonucunu koymaz", async () => {
    const query = "Ders notlarımdaki güncel kural nedir?";
    const result = await runGrounding(planGrounding({ text: query, uncertain: [] }), {
      searchDocuments: async () => [{ documentName: "Not", pageNumber: 1, content: "  \n " }],
      searchWeb: async () => ({ text: "Web bulgusu" }),
      now: () => 0,
    }, { query, signal: new AbortController().signal });
    expect(result.documents).toEqual([]);
    expect(result.web).toEqual({ text: "Web bulgusu" });
    expect(result.missing).toEqual(["documents"]);
    expect(groundingBlock(result)).toContain("Web bulgusunu belgeye atfetme");
  });

  it("öğrenci sözü çoktan kesmişse arama başlatmaz", async () => {
    const controller = new AbortController();
    controller.abort();
    const query = "Ders notlarımdaki güncel kural nedir?";
    const calls: string[] = [];
    const result = await runGrounding(planGrounding({ text: query, uncertain: [] }), {
      searchDocuments: async () => { calls.push("documents"); return []; },
      searchWeb: async () => { calls.push("web"); return null; },
      now: () => 0,
    }, { query, signal: controller.signal });
    expect(calls).toEqual([]);
    expect(result.missing).toEqual(["documents", "web"]);
  });

  it("belge araması eşzamanlı hata verirse web sonucunu yine korur", async () => {
    const query = "Ders notlarımdaki güncel kural nedir?";
    const result = await runGrounding(planGrounding({ text: query, uncertain: [] }), {
      searchDocuments: () => { throw new Error("Belgeye ulaşılamadı"); },
      searchWeb: async () => ({ text: "Geçerli sonuç" }),
      now: () => 0,
    }, { query, signal: new AbortController().signal });
    expect(result.web).toEqual({ text: "Geçerli sonuç" });
    expect(result.missing).toEqual(["documents"]);
  });
});
