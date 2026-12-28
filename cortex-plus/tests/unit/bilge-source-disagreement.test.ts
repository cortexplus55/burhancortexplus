import { it, expect } from "vitest";
import { sourceDisagreement } from "@/lib/ai/source-disagreement";
const a = { documentId: "a", documentName: "Deney.pdf", pageNumber: 7, content: "Ortam sıcaklığı: −3,5 °C." };
const b = { ...a, documentId: "b", pageNumber: 4, content: "Ortam sıcaklığı = 3,5 °C." };
const query = "Ortam sıcaklığı nedir?";
it("aynı adlı iki belgenin işaretleri ve sayfaları korunur", () => {
  expect(sourceDisagreement(query, [a, b])).toMatchObject({
    first: { page: a, value: "−3,5 °C" }, second: { page: b, value: "3,5 °C" },
  });
});
it.each([{ content: "Ortam sıcaklığı: -3.50 °C." }, { content: "Ortam sıcaklığı: 38 °F." },
  { pageNumber: null }, { documentId: "a" }, { content: "Çözelti sıcaklığı: 45 °C." },
  { content: "Ortam sıcaklığı: 4-6 °C." }])("eşdeğer, eksik ve karşılaştırılamayan satırlarda tahmin yok", patch => {
    expect(sourceDisagreement(query, [a, { ...b, ...patch }])).toBeNull();
  });
it("başka bir soruda aynı satırı öne çıkarmaz", () => {
  expect(sourceDisagreement("Deney ne zaman yapıldı?", [a, b])).toBeNull();
});
