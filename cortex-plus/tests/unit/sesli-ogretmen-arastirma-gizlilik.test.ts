import { describe, expect, it, vi } from "vitest";
import type OpenAI from "openai";
import { groundingBlock, webQueryFor } from "@/lib/tutor/realtime/voice-grounding";
import { searchVoiceWeb, WEB_SEARCH_INSTRUCTION } from "@/lib/tutor/realtime/voice-speech";

/*
  Sesli öğretmenin web araması: ders bağlamı ve kişisel bilgi sınırı (4 Aralık 2026, canlı ölçümde yakalandı: bozuk
  duyulmuş bir ders terimi, aramada gerçek bir kişinin adı ve iş yeriyle eşleşti ve öğretmen bunu söyledi).
*/

describe("sesli öğretmen: araştırma gizliliği", () => {
  it("arama yönergesi ders bağlamını ve yaşayan kişilerin kişisel bilgisini yazmamayı söyler; isteğe gider", async () => {
    expect(WEB_SEARCH_INSTRUCTION).toContain("ders bağlamında");
    expect(WEB_SEARCH_INSTRUCTION).toContain("ses tanımada bozulmuş olabilir");
    expect(WEB_SEARCH_INSTRUCTION).toContain("Yaşayan bir kişinin adını, iletişim, adres, iş ya da kişisel bilgisini hiç yazma");
    expect(WEB_SEARCH_INSTRUCTION).toContain("Kişi kaydı, rehber, firma, meslek odası ve sosyal medya sayfalarını kaynak alma");
    expect(WEB_SEARCH_INSTRUCTION).toContain("tarihî ve bilimsel kişiler ders konusudur");
    const create = vi.fn(async () => ({ output_text: "Özet.", usage: { input_tokens: 5, output_tokens: 2 } }));
    const client = { responses: { create } } as unknown as OpenAI;
    await searchVoiceWeb(client, { query: "soru", signal: new AbortController().signal });
    const body = (create.mock.calls[0] as unknown as [{ input: string }])[0];
    expect(body.input.startsWith(WEB_SEARCH_INSTRUCTION)).toBe(true);
  });

  it("belirsiz kelimeli sorgu ders terimi olarak çerçevelenir; belirsiz kelime yoksa söz olduğu gibi", () => {
    const query = webQueryFor("Bu kelime ne demek?", ["kelime"]);
    expect(query.startsWith('Ders ya da sınav konusu olarak "kelime" diye bir terim var mı')).toBe(true);
    expect(query).toContain("benzer sesli akademik terimi düşün");
    expect(query).toContain("Bağlam: Bu kelime ne demek?");
    expect(webQueryFor("Bu kelime ne demek?", [])).toBe("Bu kelime ne demek?");
  });

  it("öğretmene giden araştırma bloğu kişisel bilgiyi söylememesini hatırlatır", () => {
    const block = groundingBlock({ documents: [], web: { text: "Bulgu." }, missing: [], ms: 10 }) ?? "";
    expect(block).toContain("yaşayan bir kişinin adı, iletişim, iş ya da kişisel bilgisi varsa öğrenciye söyleme");
    expect(block).toContain("Bulgu.");
  });
});
