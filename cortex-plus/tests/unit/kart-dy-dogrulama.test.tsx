// @vitest-environment jsdom
/*
  Kart ve Doğru/Yanlış doğrulama kuralı (1 Aralık 2026, Çalışma Stüdyosu denetimi).

  1. Kart ön yüzü tek başına anlaşılır: "Verilen formülde …", "Bu koşulda …", "Şekildeki …" gibi kartta olmayan bir
     içeriğe gönderen ön yüz reddedilir, motor eksik kadar yenisini ister. Ön yüzün kendisi içeriği taşıyorsa
     ("Verilen formülde P = F/A; …") kart geçer. Yazar ve denetçi aynı kuralı okur.
  2. Doğru/Yanlış sonucunda öğrenci yanlış cevaplayınca açıklamanın hemen üstünde "Doğrusu: Doğru" ya da "Doğrusu:
     Yanlış"; açıklamadaki doğru hâl ekranda "✏️ Doğru ifade:" ile başlar (kayıt ve üretim "✏️ Doğrusu:" kalır).
*/
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("server-only", () => ({}));
import { danglingFrontReference } from "@/lib/learning/card-standalone";
import {
  CARD_STANDALONE_RULE,
  cardStructureIssues,
  cardsFixSystem,
  cardsSystem,
  cardsVerifySystem,
  teacherCardsLoop,
} from "@/lib/learning/teacher-cards";
import {
  TF_CORRECTION_DISPLAY_PREFIX,
  TF_CORRECTION_PREFIX,
  trueFalseExplanation,
  trueFalseExplanationForDisplay,
  trueFalseTruthLabel,
} from "@/lib/learning/true-false-quality";
import { TrueFalseFocusCard } from "@/components/learning/true-false-focus-card";
import { TrueFalseTruthLine } from "@/components/learning/true-false-truth-line";

afterEach(cleanup);

describe("kart ön yüzü tek başına anlaşılır", () => {
  it.each([
    ["fizik", "Verilen formülde A artarsa P ne olur?"],
    ["kimya", "Bu koşulda tepkime hangi yöne kayar?"],
    ["matematik", "Yukarıdaki ifadenin türevi nedir?"],
    ["geometri", "Şekildeki üçgenin alanı kaçtır?"],
    ["istatistik", "Tablodaki verilere göre en yüksek değer hangisidir?"],
    ["hukuk", "Bu durumda mahkeme hangi kararı verir?"],
    ["tarih", "Söz konusu antlaşma hangi yüzyılda imzalanmıştır?"],
    ["ekonomi", "Grafikteki eğim neyi gösterir?"],
    ["biyoloji", "Önceki soruda bulunan değerin yarısı kaçtır?"],
    ["edebiyat", "Aşağıdaki cümlede hangi söz sanatı vardır?"],
  ])("%s: kartta olmayan içeriğe gönderme yakalanır", (_ders, front) => {
    expect(danglingFrontReference(front), front).toBeTruthy();
    expect(cardStructureIssues({ front, back: "Kısa cevap." }).join(" ")).toMatch(/tek başına anlaşılmıyor/);
  });

  it.each([
    ["fizik: formül ön yüzde", "Verilen formülde P = F/A; A artarsa P ne olur?"],
    ["kimya: koşul önceki cümlede", "Sabit sıcaklıkta gazın hacmi yarıya inerse bu durumda basınç ne olur?"],
    ["matematik: ifade iki noktadan sonra", "Aşağıdaki ifadeyi sadeleştir: 2x + 4x"],
    ["biyoloji: tanım iki noktadan sonra", "Verilen tanıma uyan kavram hangisidir: canlının besinleri parçalayarak enerji üretmesi"],
    ["biyoloji: sıfat cümleciği", "Hücreye verilen sinyal hangi reseptörle alınır?"],
    ["biyoloji: önceki evre içerik", "Mitozda metafazdan önceki evre hangisidir?"],
    ["fizik: anlatım biçimi", "Cisim sabit hızla düz bir yolda ilerliyor; bu şekilde hareket eden cismin ivmesi nedir?"],
    ["istatistik: tablo ön yüzde", "Tablodaki en büyük değer hangisidir? | x | 2 | 5 |"],
    ["tarih: kendi içinde", "Tanzimat Fermanı hangi tarihte ilan edildi?"],
    ["hukuk: söz konusu olan", "Yokluk halinde söz konusu olan hukuki sonuç nedir?"],
  ])("%s: gönderme yok ya da ön yüzde karşılanıyor", (_ders, front) => {
    expect(danglingFrontReference(front), front).toBeNull();
  });

  it("yazar, düzeltici ve denetçi aynı kuralı okur", () => {
    expect(cardsSystem("document")).toContain(CARD_STANDALONE_RULE);
    expect(cardsSystem("topic")).toContain(CARD_STANDALONE_RULE);
    expect(cardsFixSystem("document")).toContain(CARD_STANDALONE_RULE);
    expect(cardsVerifySystem("document")).toContain(`I) Ön yüz kartta olmayan bir içeriğe gönderme yapıyor`);
    expect(cardsVerifySystem("document")).toContain(CARD_STANDALONE_RULE);
    expect(cardsVerifySystem("document")).toContain("A-I 'high'");
  });

  it("döngü: gönderen kart düşer, motor eksik kadar yenisini ister", async () => {
    const first = {
      cards: [
        { front: "Verilen formülde A artarsa P ne olur?", back: "P azalır.", difficulty: "hard" },
        { front: "Bu koşulda denge hangi yöne kayar?", back: "Ürünler yönüne.", difficulty: "medium" },
        { front: "Basınç ile kuvvet arasındaki ilişki nedir?", back: "Aynı yüzeyde kuvvet artarsa basınç artar.", difficulty: "medium" },
        { front: "Mitozun hangi evresinde kromozomlar ekvatora dizilir?", back: "Metafaz.", difficulty: "easy" },
      ],
    };
    const second = {
      cards: [{ front: "Sabit sıcaklıkta gazın hacmi yarıya inerse basınç ne olur?", back: "İki katına çıkar; P·V sabittir.", difficulty: "medium" }],
    };
    const asks: number[] = [];
    const ask = vi.fn(async (_system: string, user: string) => {
      asks.push(Number(/KART SAYISI: (\d+)/.exec(user)?.[1]));
      return asks.length === 1 ? first : second;
    });
    const loop = await teacherCardsLoop(ask, { topicLabel: "Basınç", prepTitle: "Fen", pages: [{ page: 1, text: "…" }], count: 3 });
    const fronts = loop.cards.map((card) => card.front);
    expect(fronts).toHaveLength(3);
    expect(fronts).not.toContain("Verilen formülde A artarsa P ne olur?");
    expect(fronts).not.toContain("Bu koşulda denge hangi yöne kayar?");
    expect(fronts).toContain("Sabit sıcaklıkta gazın hacmi yarıya inerse basınç ne olur?");
    // İlk taslak yedekle (3 + 2), ikinci taslak yalnız eksik kadar.
    expect(asks).toEqual([5, 1]);
    expect(loop.rejected.map((row) => row.item.front)).toEqual([
      "Verilen formülde A artarsa P ne olur?",
      "Bu koşulda denge hangi yöne kayar?",
    ]);
  });
});

describe("Doğru/Yanlış sonucunda 'Doğrusu' satırı", () => {
  const wrongStatement = {
    text: "Isı yalnız katılarda iletilir.",
    correct: false,
    explanation: "✏️ Doğrusu: Isı katı, sıvı ve gazlarda iletilir. İletim tanecik etkileşimiyle olur.",
    correctedStatement: "Isı katı, sıvı ve gazlarda iletilir.",
  };

  it("etiket tam olarak 'Doğrusu: Doğru' / 'Doğrusu: Yanlış'", () => {
    expect(trueFalseTruthLabel(true)).toBe("Doğrusu: Doğru");
    expect(trueFalseTruthLabel(false)).toBe("Doğrusu: Yanlış");
  });

  it("ekranda doğru hâl '✏️ Doğru ifade:' ile başlar; kayıt biçimi değişmez", () => {
    expect(trueFalseExplanation(wrongStatement).startsWith(TF_CORRECTION_PREFIX)).toBe(true);
    const shown = trueFalseExplanationForDisplay(wrongStatement);
    expect(shown.startsWith(TF_CORRECTION_DISPLAY_PREFIX)).toBe(true);
    expect(shown).not.toContain("Doğrusu");
    // Model kalın ya da kalemsiz yazdıysa da aynı ekran biçimi.
    expect(trueFalseExplanationForDisplay({ ...wrongStatement, explanation: "**Doğrusu:** Isı katı, sıvı ve gazlarda iletilir." })).toBe(
      "✏️ Doğru ifade: Isı katı, sıvı ve gazlarda iletilir.",
    );
    // Doğru önermenin açıklamasına dokunulmaz.
    expect(trueFalseExplanationForDisplay({ text: "x", correct: true, explanation: "Enerji korunur." })).toBe("Enerji korunur.");
  });

  it("odak kartı: yanlış cevapta açıklamanın hemen üstünde, doğru cevapta yok", () => {
    const props = {
      index: 0,
      total: 2,
      statement: wrongStatement.text,
      correct: false,
      revealed: true,
      explanation: trueFalseExplanationForDisplay(wrongStatement),
      nextLabel: "Sonraki önerme",
      onPick: () => {},
      onNext: () => {},
    };
    const { container } = render(<TrueFalseFocusCard {...props} picked={true} />);
    const line = screen.getByText("Doğrusu: Yanlış");
    expect(line.nextElementSibling?.className).toBe("tf-focus-explain");
    expect(container.querySelector(".tf-focus-explain")?.textContent).toMatch(/^✏️ Doğru ifade: /);
    cleanup();
    render(<TrueFalseFocusCard {...props} picked={false} />);
    expect(screen.queryByText(/^Doğrusu: /)).toBeNull();
    cleanup();
    render(<TrueFalseFocusCard {...props} correct={true} picked={false} explanation="Doğru bir önerme." />);
    expect(screen.getByText("Doğrusu: Doğru")).toBeTruthy();
  });

  it("tek bileşen bütün D/Y yüzeylerinde", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (path: string) => readFileSync(path, "utf8");
    for (const file of [
      "src/components/learning/true-false-focus-card.tsx",
      "src/components/learning/studio/true-false-studio.tsx",
      "src/components/parity/exam-lesson-steps.tsx",
      "src/components/parity/prep-review-session.tsx",
    ]) {
      expect(read(file), file).toContain("<TrueFalseTruthLine");
    }
    for (const file of [
      "src/components/learning/studio/true-false-studio.tsx",
      "src/components/parity/exam-node/true-false.tsx",
      "src/components/landing/tour/product-screens.tsx",
    ]) {
      expect(read(file), file).toContain("trueFalseExplanationForDisplay(");
      expect(read(file), file).not.toMatch(/trueFalseExplanation\(/);
    }
    render(<TrueFalseTruthLine truth />);
    expect(screen.getByText("Doğrusu: Doğru").getAttribute("data-truth")).toBe("dogru");
  });

  it("Çalışma Stüdyosu: yanlış cevapta satır açıklamanın üstünde, kaçırılanlar listesinde de", async () => {
    // Stüdyo ağ ve oturum ister; sıralama kaynaktan doğrulanır.
    const { readFileSync } = await import("node:fs");
    const studio = readFileSync("src/components/learning/studio/true-false-studio.tsx", "utf8");
    const reveal = studio.indexOf("picked !== item.correct ? <TrueFalseTruthLine truth={item.correct} />");
    expect(reveal).toBeGreaterThan(0);
    expect(studio.indexOf('<p className="ls-explain">', reveal)).toBeGreaterThan(reveal);
    const missed = studio.indexOf("<TrueFalseTruthLine truth={entry.correct} />");
    expect(missed).toBeGreaterThan(0);
    expect(studio.indexOf('<p className="ls-missed-why">', missed)).toBeGreaterThan(missed);
  });

  it("günü gelen tekrar ve ders içi soru: 'Doğrusu' etiketi doğru hâlde 'Doğru ifade' olur", async () => {
    const { readFileSync } = await import("node:fs");
    const review = readFileSync("src/components/parity/prep-review-session.tsx", "utf8");
    expect(review).toContain("<strong>Doğru ifade:</strong>");
    expect(review).not.toContain("<strong>Doğrusu:</strong>");
    const lesson = readFileSync("src/components/parity/exam-lesson-steps.tsx", "utf8");
    expect(lesson).toContain('<span className="als-tag als-tag--ok">Doğru ifade</span>');
    expect(lesson.indexOf("<TrueFalseTruthLine truth={answerIndex === tf.right} />")).toBeLessThan(
      lesson.indexOf("<Explanation", lesson.indexOf("<TrueFalseTruthLine truth={answerIndex === tf.right} />")),
    );
  });

  it("örnekler genel: ifade çevirisi her ders için aynı", () => {
    const law = { text: "Ehliyet herkeste aynıdır.", correct: false, explanation: "Doğrusu şu: Ehliyet kişiye göre değişir." };
    expect(trueFalseExplanationForDisplay(law)).toBe("✏️ Doğru ifade: Ehliyet kişiye göre değişir.");
  });
});
