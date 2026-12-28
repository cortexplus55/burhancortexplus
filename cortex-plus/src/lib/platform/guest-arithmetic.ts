import type { Sample } from "./guest-lesson";

type Header = Pick<Sample, "subject" | "topic" | "minutes" | "follow">;
export const generatedTopics = {
  ratio: {
    subject: "Matematik", topic: "Doğru orantı", minutes: 5,
    follow: ["Bir parçanın değerini bul", "Tarifi daha fazla kişi için uyarla"],
  },
  fraction: {
    subject: "Matematik", topic: "Bir çokluğun kesrini bulma", minutes: 5,
    follow: ["Birim kesri bul", "Kalan miktarı hesapla"],
  },
} satisfies Record<string, Header>;

// Değişkenler cihazda üretilir. Aynı ders içinde örnek, ses, ipucu ve cevap anahtarı
// birlikte sabit kalır. Örnekteki sayılar ve öğrenci cevabı plana aktarılmaz.
export function arithmeticExample(id: keyof typeof generatedTopics, seed: number): Sample {
  const part = 2 + seed % 8;
  const groups = 4 + (seed >>> 3) % 3;
  const total = groups * part;
  const answer = part * 3;
  const index = (seed >>> 5) % 3;
  const options: [string, string, string] = ["", "", ""];
  options[index] = String(answer);
  options[(index + 1) % 3] = String(part);
  options[(index + 2) % 3] = String(2 * part);
  const common = { ...generatedTopics[id], options, answer: index };
  if (id === "fraction") return {
    ...common,
    lines: [
      "Bir sayının kesrini bulmak için önce eş parçalardan birinin değerini bulalım.",
      total + " bilyeyi " + groups + " eş gruba ayırırsak her grupta " + part + " bilye olur. İki grupta toplam " + 2 * part + " bilye var.",
      "Peki, bu eş gruplardan üçünü alırsan kaç bilyen olur?",
    ],
    notes: [total + " ÷ " + groups + " = " + part, "2/" + groups + " × " + total + " = " + 2 * part, "3/" + groups + " × " + total + " = ?"],
    hint: "Bir grupta " + part + " bilye var. Üç eş grubun toplamını bul.",
    explanation: "Önce paydaya böldün, sonra payla çarptın. 3 × " + part + " = " + answer + " bilye.",
  };
  return {
    ...common,
    lines: [
      "Aynı tarifte kişi sayısıyla malzeme miktarı doğru orantılıdır. Önce bir kişiye düşen miktarı bulalım.",
      groups + " kişi için " + total + " kaşık un gerekiyorsa kişi başına " + part + " kaşık düşer. İki kişi için " + 2 * part + " kaşık gerekir.",
      "Aynı tarifi üç kişi için hazırlıyorsun. Kaç kaşık un kullanırsın?",
    ],
    notes: [groups + " kişi için " + total + " kaşık", total + " ÷ " + groups + " = " + part, "3 × " + part + " = ?"],
    hint: "Her kişi için " + part + " kaşık gerekiyor. Üç kişiyi düşün.",
    explanation: "Kişi başına " + part + " kaşık gerekir. Üç kişi için 3 × " + part + " = " + answer + " kaşık.",
  };
}
