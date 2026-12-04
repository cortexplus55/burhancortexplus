import { describe, expect, it } from "vitest";
import { SpokenTextStream, VOICE_LEAD_CLAUSE_MIN_CHARS } from "@/lib/tutor/realtime/spoken-text";

/*
  Turun ilk parçası erken seslendirilir (4 Aralık 2026, canlı ölçüm): ilk sesin hazır olma süresi ilk cümlenin
  uzunluğuyla artıyor; ilk cümle, cümle sonu gelmeden VOICE_LEAD_CLAUSE_MIN_CHARS'ı geçmiş ilk virgülde kesilir.
  Örnek metinler genel; davranış dersten bağımsız.
*/

const ANSWER =
  "Bu kavram iki büyüklük arasındaki ilişkiyi anlatır, yani biri artınca öteki de belli bir oranda değişir. " +
  "Örneğin birinci büyüklük iki katına çıkarsa, ikincisi de iki katına çıkar. Bunu bir örnekle pekiştirelim mi?";

function streamed(text: string, step: number, options?: ConstructorParameters<typeof SpokenTextStream>[0]) {
  const stream = new SpokenTextStream(options);
  const out: string[] = [];
  for (let index = 0; index < text.length; index += step) out.push(...stream.push(text.slice(index, index + step)).sentences);
  out.push(...stream.flush().sentences);
  return out;
}

describe("ilk parça erken", () => {
  it("ilk cümle, 25 karakteri geçmiş ilk virgülde bölünür; sonraki cümleler bütün kalır", () => {
    expect(VOICE_LEAD_CLAUSE_MIN_CHARS).toBe(25);
    const expected = [
      "Bu kavram iki büyüklük arasındaki ilişkiyi anlatır,",
      "yani biri artınca öteki de belli bir oranda değişir.",
      "Örneğin birinci büyüklük iki katına çıkarsa, ikincisi de iki katına çıkar.",
      "Bunu bir örnekle pekiştirelim mi?",
    ];
    // Akışın parça boyu sonucu değiştirmez (tek seferde, harf harf, küçük parçalar).
    expect(streamed(ANSWER, ANSWER.length)).toEqual(expected);
    expect(streamed(ANSWER, 1)).toEqual(expected);
    expect(streamed(ANSWER, 7)).toEqual(expected);
    // Metin kaybolmaz.
    expect(expected.join(" ")).toBe(ANSWER);
  });

  it("25 karakterden önceki virgülde ve ondalık virgülde bölünmez", () => {
    const text = "Evet, bu doğru ve oran tam olarak 3,5 kat artar çünkü iki değer birlikte büyür. Devam edelim mi?";
    expect(streamed(text, 3)).toEqual([
      "Evet, bu doğru ve oran tam olarak 3,5 kat artar çünkü iki değer birlikte büyür.",
      "Devam edelim mi?",
    ]);
  });

  it("virgülsüz kısa ilk cümle olduğu gibi gelir; kapatılabilir (null)", () => {
    expect(streamed("Kısa bir cevap. İkinci cümle, burada virgül var ama bölünmez çünkü ilk değil.", 4)).toEqual([
      "Kısa bir cevap.",
      "İkinci cümle, burada virgül var ama bölünmez çünkü ilk değil.",
    ]);
    expect(streamed(ANSWER, 5, { leadClauseMinChars: null })[0]).toBe(
      "Bu kavram iki büyüklük arasındaki ilişkiyi anlatır, yani biri artınca öteki de belli bir oranda değişir.",
    );
  });

  it("tahta kartından önce gelen metin de ilk parça sayılır", () => {
    const text =
      "Formül şöyle. [[tahta|formula|Oran|$a=b$]] Burada a ile b birlikte büyür, yani biri artınca öteki de artar.";
    const stream = new SpokenTextStream();
    const out = [...stream.push(text).sentences, ...stream.flush().sentences];
    expect(out).toEqual(["Formül şöyle.", "Burada a ile b birlikte büyür, yani biri artınca öteki de artar."]);
  });
});
