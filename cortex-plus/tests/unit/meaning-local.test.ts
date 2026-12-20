import { describe, expect, it } from "vitest";
import { localEquivalent } from "@/lib/learning/meaning-local";

// Önceden ayrılmış sözcükler. Büyük küçük harf dönüşümü bu işlevin işi değil.
const tokens = (s: string) => s ? s.split(" ") : [];
const check = (key: string, reply: string, prompt = "") =>
  localEquivalent(tokens(reply), tokens(key), tokens(prompt));

describe("Yerel ifade denetimi", () => {
  it.each([
    ["soru işareti", "soru işaretidir", ""],
    ["ankara", "yanıt ankara ' dır", ""],
    ["büyük ünlü uyumu", "cevabım büyük ünlü uyumudur", ""],
    ["kitap", "kitabı seçerim", "hangisini seçersin"],
    ["doğru seçenek", "doğru seçeneği", "hangi yanıtı seçerdin"],
    ["noktalı virgül", "noktalı virgül kullanılır", "hangi işaret kullanılır"],
    ["gölge", "gölge denir", "bu alana ne denir"],
    ["fiyat artar", "fiyat artış gösteriyor", ""],
    ["üretim artar", "üretimde artış olur", ""],
    ["maliyet azalır", "maliyette düşüş görülür", ""],
    ["hava basıncı azalma gösterir", "hava basıncında azalma olur", ""],
    ["yol uzadıkça süre artar", "yol uzadıkça süre yükseliyor", ""],
    ["hız değişmez", "hız sabit kalır", ""],
    ["sıcaklık aynı kalır", "sıcaklık değişmiyor", ""],
    ["A artar bu yüzden B azalır", "B azalıyor çünkü A artıyor", ""],
    ["ilk değer 2 derece artar", "ilk değer 2 derece artış gösterir", ""],
    ["bu olay kayba sebep olur", "bu olay kayba yol açıyor", ""],
    ["kuvvet hızı artırır", "kuvvet hızı yükseltiyor", ""],
    ["tüketimde azalma yaşanır", "tüketim düşer", ""],
    ["ısınma artar dolayısıyla ihtiyaç azalır", "ısınma artıyor bu nedenle ihtiyaç düşüyor", ""],
  ])("tüm öğeleri koruyan ifadeyi tanır: %s → %s", (key, reply, prompt) => {
    expect(check(key, reply, prompt)).toBe(true);
  });

  it.each([
    ["soru işareti", "soru işareti değil", ""],
    ["soru işareti", "soru işareti ve virgül", ""],
    ["ankara", "ankara ' da", ""],
    ["ankara", "bilmiyorum ankara", ""],
    ["noktalı virgül", "virgül kullanılır", "hangi işaret kullanılır"],
    ["noktalı virgül", "noktalı virgül kullanılır", "hangi işaret çıkarılır"],
    ["kitap", "kitabı", "hangi nesne yazılır"],
    ["güç artar", "güç artmaz", ""],
    ["maliyet azalır", "maliyette artış olur", ""],
    ["sıcaklık yükselir", "sıcaklık düşer", ""],
    ["üretim artar", "tüketimde artış olur", ""],
    ["yol uzadıkça süre artar", "süre uzadıkça yol artıyor", ""],
    ["yol uzadıkça süre artar", "süre artıyor", ""],
    ["hız sabit kalır", "hız sabit kalmaz", ""],
    ["güç artar", "güç artıyor fakat bazen düşer", ""],
    ["A artar bu yüzden B azalır", "A artar çünkü B azalır", ""],
    ["A artar bu yüzden B azalır", "B artar çünkü A azalır", ""],
    ["A artar bu yüzden B azalır", "B azalır çünkü A artar çünkü C artar", ""],
    ["hız 2 m/s artar", "hız 3 m/s yükselir", ""],
    ["güç 10 mW artar", "güç 10 MW artar", ""],
    ["X - 5", "X + 5", ""],
    ["A B değerini artırır", "B A değerini artırır", ""],
    ["oran artar", "oran artırır", ""],
    ["oran artar", "oran artar çünkü cevap böyle", ""],
    ["oran azalır", "oran düşmüyor", ""],
    ["hız değişir", "hız sabit kalır", ""],
    ["sıcaklık artar", "galiba sıcaklık yükselir", ""],
    ["", "", ""],
  ])("desteklenmeyen değişiklikte karar vermez: %s → %s", (key, reply, prompt) => {
    expect(check(key, reply, prompt)).toBe(false);
  });

  it("veriyi değiştirmez ve sınır dışı girdiyi reddeder", () => {
    const input = ["yanıt", "günlük", "fiyat", "artar"];
    Object.freeze(input);
    expect(localEquivalent(input, ["günlük", "fiyat", "artıyor"], [])).toBe(true);
    expect(input).toEqual(["yanıt", "günlük", "fiyat", "artar"]);
    const long = Array<string>(49).fill("x");
    expect(localEquivalent(long, long, [])).toBe(false);
    expect(localEquivalent(["çok uzun"], ["çok uzun"], [])).toBe(false);
  });
});
