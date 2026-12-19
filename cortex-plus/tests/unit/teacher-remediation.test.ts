import { describe, expect, it } from "vitest";
import { gradeSectionCheck } from "@/lib/learning/lesson-play";
import { correctionMessage, followUp, methodHint } from "@/lib/learning/response-evidence";
import { meaningInput, parseMeaning } from "@/lib/learning/answer-meaning";

describe("Öğretim ve not ayrı kalır", () => {
  it.each([
    ["Bir koşulun gerekli olması yeterli olduğunu gösterir mi?", "kare"],
    ["Sabit parayla satın alınan miktar fiyat değişiminden nasıl etkilenir?", "birim fiyata"],
    ["What is stored by return compared with what you see after print?", "değişkene"],
    ["Yerel saat hangi yerde daha erken ilerler?", "doğudan"],
    ["Metinde anlatıcı bunu kimin gözünden aktarıyor?", "kişi ekleri"],
    ["Kuvvet değişmezken yüzey büyürse basınç nasıl değişir?", "paylaştır"],
    ["What does not have to mean?", "Olumsuzluk"],
    ["Burada bir olasılık mı anlatılmış?", "emin"],
    ["Hangi olay daha önce gerçekleşmiştir?", "kartlara"],
    ["Sanatçı bu notada nasıl çalmalı?", "tempoda"],
  ])("ölçmeden görünür soruya göre yöntem öğretir (%s)", (prompt, word) => {
    const check = { type: "explain" as const, prompt, expectedPoints: ["Özel ölçüt"], explanation: "Gizli açıklama", whyWrong: "Gizli neden" };
    for (const text of ["Yardım eder misin?", "Henüz çıkaramadım."]) {
      const result = gradeSectionCheck(check, { text });
      expect(result.unmeasured).toBe(true);
      expect(result.message?.includes(word)).toBe(true);
      expect(result.expectedPoints === undefined && result.explanation === undefined).toBe(true);
      expect(JSON.stringify(result).includes("Gizli")).toBe(false);
    }
  });
  it("sayısal soruda ipucu ile çözüm ayrıdır", () => {
    expect(followUp("Miktar aynı oranda artarsa kaç tane olur?", "numerical").includes("birim")).toBe(true);
    expect(methodHint("İfadeyi kendi kelimelerinle açıkla.") === undefined).toBe(true);
  });
  it("yalnızca ölçülmüş hatada o sorunun açıklamasını gösterir", () => {
    const explanation = "Yavaşlama ile durma aynı şey değildir.";
    const check = { type: "explain" as const, prompt: "Yavaşlayınca ne olur?", explanation, expectedPoints: ["Hız azalır"] };
    const wrong = gradeSectionCheck(check, { text: "Hız sıfır olur" }, { misconceptions: [{ phrase: "Hız sıfır olur", point: 0 }] });
    expect(wrong.correct).toBe(false);
    expect(wrong.message).toBe(explanation);
    expect(correctionMessage(explanation, "https://example.org")).toBe(explanation);
    expect(correctionMessage("<p>Bu bir işaret</p>").includes("<p>")).toBe(false);
  });
  it("sorunun izin verdiği alternatifler ile tahmini ayırır", () => {
    const criterion = "Giriş kartla ya da kodla mümkündür.";
    const check = { type: "explain" as const, prompt: "Kapıyı açmanın yollarını anlat.", explanation: "İki yöntem de geçerli.", expectedPoints: [criterion] };
    const student = "Kapıdan kartı okutarak veya kodu girerek geçebiliriz.";
    const input = meaningInput(check, student)!;
    expect(meaningInput(check, "Kart veya kod")).toBeNull();
    expect(meaningInput(check, student + " Emin değilim.")).toBeNull();
    expect(meaningInput({ ...check, expectedPoints: ["Yalnızca kart geçerli."] }, student)).toBeNull();
    const verify = (studentQuote: string) => parseMeaning(input, {
      clean: true, items: [{ relation: "same", studentQuote, referenceQuote: criterion }],
    });
    expect(verify("kartı okutarak")).toBeNull();
    expect(verify(student)?.correct).toBe(true);
  });
  it("iki rol açıkça yer değiştirmişse alıntıları kendi öznesine bağlar", () => {
    const criteria = ["Kırmızı yalnızca kalem ya da silgi alır.", "Mavi yalnızca kitap alır."];
    const q = ["Kırmızı sadece kitap alır.", "Mavi kalem veya silgi alır."];
    const input = { question: "İki grubun malzemeleri neler?", criteria,
      source: "Gruplar farklı malzemeler kullanır.", student: q.join(" ") };
    const verify = (relation: string) => parseMeaning(input, { clean: true, items: q.map((studentQuote, i) => ({
      relation, studentQuote, referenceQuote: criteria[i],
    })) });
    expect(verify("opposite")?.correct).toBe(false);
    expect(verify("same")).toBeNull();
    q[1] = "Mavi kalem veya kitap alır.";
    input.student = q.join(" ");
    expect(verify("opposite")).toBeNull();
  });
  it("uzunluğu birim kare ve küp sayısıyla karıştırmaz", () => {
    const verify = (point: string, student: string) => parseMeaning({
      question: "Şeklin ölçüsü nedir?", criteria: [point], source: point, student,
    }, { clean: true, items: [{ relation: "same", studentQuote: student, referenceQuote: point }] });
    expect(verify("Çevre 24 cm", "Çevre toplam 24 santim.")?.correct).toBe(true);
    expect(verify("Alan 32 cm²", "İçine 32 tane bir santimetrekarelik kare sığar.")?.correct).toBe(true);
    expect(verify("Hacim 7 m³", "7 adet bir metreküplük küp var.")?.correct).toBe(true);
    for (const change of ["bir metrekarelik kare", "iki santimetrekarelik kare", "bir santimetreküplük küp",
      "bir santimetrelik kare", "bir santimetrekarelik küp"]) {
      expect(verify("Alan 32 cm²", "İçine 32 tane " + change + " sığar.")).toBeNull();
    }
  });
});
