import { expect, it } from "vitest";
import { readDeckCommand, readPdfDeckCommand } from "@/lib/tutor/deck-intent";
import { asksForExplanation } from "@/lib/tutor/realtime/live-board";

it.each([
  "Bu PDF’den 5 kart hazırla",
  "Bu PDF'ten 5 tane kart oluştur.",
  "Bilge, bu pdfden bana beş kart hazırlar mısın?",
  "Bu PDF ten beş adet bilgi kartı yap",
])("tek dosya komutunu genel konudan ve tahtadan ayırır · %s", text => {
  expect(readPdfDeckCommand(text)).toEqual({ kind: "flashcards", topic: null, count: 5 });
  expect(readDeckCommand(text)).toBeNull();
  expect(asksForExplanation(text)).toBe(false);
});

it("doğru yanlış kartı sayısını da aynı kuralla çözer", () => {
  expect(readPdfDeckCommand("Bu PDF’ten altı doğru yanlış kartı hazırla")).toEqual({
    kind: "true_false", count: 6, topic: null,
  });
});

it("başka kaynak, aktarma, iki sayı ve olumsuz sözde dosya komutu çıkarmaz", () => {
  for (const text of [
    "Bu konudan 5 kart hazırla", "A.pdf’den 5 kart hazırla", "Bu PDF’den değil B’den 5 kart hazırla",
    "Bu PDF’den 5 kart hazırlama", "Bu PDF’den 5 veya 6 kart hazırla", "Bu PDF’den 5 kart hazırla ve anlat",
    "Bu PDF’den 5 kart hazırla demedim", "“Bu PDF’den 5 kart hazırla”", "Bu PDF’den kart hazırla",
    "Bu PDF’den 5 kart hazırla kaç kredi", "Bu PDF’den fotosentezden 5 kart hazırla",
    "Örneğin bu PDF’den 5 kart hazırla", "Bu PDF’den 5 kart hazırla diye yazdım",
  ]) expect(readPdfDeckCommand(text), text).toBeNull();
});
