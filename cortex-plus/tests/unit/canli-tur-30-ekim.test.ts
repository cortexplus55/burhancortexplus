import { readFileSync } from "node:fs";
import { readSource } from "./helpers/node-sources";
import { describe, expect, it } from "vitest";
import { detectUnrelatedDocuments, mentionsSubject } from "@/lib/documents/material-similarity";
import { calmHeading } from "@/lib/learning/teacher-lesson";
import { openingStage, stepAfterMood } from "@/lib/learning/lesson-open";

/*
  Canlı tur 30 Ekim 2026: sıfırdan kurulan "Makroekonomi" hazırlığı (Ekonomi notu + bilerek eklenmiş alakasız Hukuk
  notu). Bulunan ve kapatılan kusurlar; örnekler farklı derslerden, derse özel kelime yok.
*/

function doc(id: string, fileName: string, text: string) {
  // Gerçek not birkaç sayfa; denetim en az 60 içerik sözcüğü ister.
  return { documentId: id, fileName, pages: [1, 2, 3].map((pageNumber) => ({ pageNumber, text })) };
}

const economy = doc(
  "eko",
  "Ekonomi-Kıtlık.pdf",
  "Kıtlık genel fiyat düzeyinin sürekli artmasıdır. Ekonomide para arzı, faiz ve merkez bankası politikası fiyatları etkiler. " +
    "Ekonomik büyüme, işsizlik ve kıtlık arasındaki ilişki ekonomi politikasının temelidir. TÜFE ve Yİ-ÜFE fiyat endeksleridir. " +
    "Para politikası araçları açık piyasa işlemleri, reeskont oranı ve zorunlu karşılıklardır. Bolluk fiyatların düşmesidir. " +
    "Seyreklik kıtlık oranının düşmesidir. Durgunluk durgunluk ile kıtlıkun birlikte görülmesidir. Ekonomi ölçümleri.",
);
const law = doc(
  "huk",
  "Hukuk-Sozlesme.pdf",
  "Sözleşme karşılıklı ve birbirine uygun irade açıklamalarıyla kurulur. İcap ve kabul sözleşmenin kuruluş unsurlarıdır. " +
    "Kanunda şekle bağlanan sözleşmelerde şekil şartı geçerlilik şartıdır. Taşınmaz satışı resmi şekle tabidir. Kefalet yazılı " +
    "şekilde yapılır. Kesin hükümsüzlük herkes tarafından ileri sürülebilir. Yanılma esaslı ise sözleşme iptal edilebilir. " +
    "Hesap yanlışlığı sözleşmenin geçerliliğini etkilemez, düzeltilir. Bağışlama vaadi yazılı olmalıdır. Rekabet yasağı.",
);

describe("bileşik ders adı belgede aranır", () => {
  it("'Makroekonomi' ders adı 'ekonomi' geçen belgede bulunur, hukuk belgesinde bulunmaz", () => {
    const stemsOf = (text: string) => {
      const map = new Map<string, number>();
      for (const word of text.toLocaleLowerCase("tr").replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 4)) {
        const stem = word.slice(0, 5);
        map.set(stem, (map.get(stem) ?? 0) + 1);
      }
      return map;
    };
    expect(mentionsSubject("Makroekonomi", stemsOf(economy.pages[0]!.text))).toBe(true);
    expect(mentionsSubject("Makroekonomi", stemsOf(law.pages[0]!.text))).toBe(false);
  });

  it("iki belgeli kurulumda alakasız belge artık yakalanır", () => {
    const unrelated = detectUnrelatedDocuments([economy, law], { subject: "Makroekonomi" });
    expect(unrelated.map((item) => item.fileName)).toEqual(["Hukuk-Sozlesme.pdf"]);
  });
});

describe("kısaltmalı başlık bozulmaz", () => {
  it("içinde küçük harfli kelime olan başlık bağırma sayılmaz; tümü büyük harf başlık yine düzeltilir", () => {
    expect(calmHeading("TÜFE ve Yİ-ÜFE")).toBe("TÜFE ve Yİ-ÜFE");
    expect(calmHeading("DNA ile RNA Farkı")).toBe("DNA ile RNA Farkı");
    expect(calmHeading("KITLIK VE PARA POLİTİKASI")).not.toBe("KITLIK VE PARA POLİTİKASI");
  });
});

describe("ders açılışı tek kart, renk anahtarı vaat etmez", () => {
  it("ruh halinden sonra ve bugün ruh hali verildiyse doğrudan 'Ders oluştur' kartı", () => {
    expect(stepAfterMood("lesson")).toBe("setup");
    expect(openingStage("lesson", { familiarityKnown: true, moodToday: true })).toBe("setup");
  });

  it("giriş kartının renk anahtarı 'sınavda çıkar' demez", () => {
    const steps = readSource("src/components/parity/exam-lesson-steps.tsx");
    expect(steps).not.toContain("işaretli yerler sınavda çıkar");
    expect(steps).not.toContain("sınavda sık sorulan kilit bilgi");
    expect(steps).toContain("konunun kilit bilgisi");
  });
});

describe("yeni hazırlığın ilk dersi (3 Aralık 2026, Merkezi Kredi)", () => {
  it("kurulum hiçbir dersi önceden yazdırmaz; ilk ders öğrenci açınca hızlı işlemle yazılır", () => {
    const create = readSource("src/app/api/learning/exam-prep/create/route.ts");
    expect(create).not.toContain("firstLesson");
    // Tek istisna (10 Aralık 2026, T-2): ilk hazırlığın ilk dersi imzalı istekle, kredisiz önden yazılır.
    expect(create.replace(/\w*FirstLessonPrefetch\w*|prefetchOrigin/g, "")).not.toContain("Prefetch");
    const route = readSource("src/app/api/learning/exam-prep/node/route.ts");
    expect(route).toContain("fast: true,");
    expect(route).not.toContain("firstLesson:");
    expect(route).not.toContain("parsed.data.firstLesson");
  });
});

describe("'Sınavda sık çıkar' rozeti yalnız azınlığı ayırırsa", () => {
  it("bütün konularda ya da çoğunda gösterilmez, azınlıkta gösterilir", async () => {
    const { examHeavyBadgeVisible } = await import("@/lib/learning/exam-wizard-copy");
    expect(examHeavyBadgeVisible([true, true, true, true])).toBe(false);
    expect(examHeavyBadgeVisible([true, true, true, false])).toBe(false);
    expect(examHeavyBadgeVisible([true, false, true, false])).toBe(true);
    expect(examHeavyBadgeVisible([true, false, false, false, false])).toBe(true);
    expect(examHeavyBadgeVisible([false, false])).toBe(false);
  });
});

describe("sohbet: genel bilgi başlığı ve kaynak çipleri", () => {
  it("cümleye yapışan başlık kendi satırına alınır; yalnız genel bilgi cevabında çip yok", async () => {
    const { formatSourceSections, generalOnlyAnswer, GENERAL_HEADING } = await import("@/lib/ai/source-sections");
    const out = formatSourceSections("Belgede bu sayı geçmiyor.#### Genel bilgiden — kaynak gösterilmez\nFisher denklemi MV = PY'dir.");
    expect(out).toContain(`\n\n${GENERAL_HEADING}\n\n`);
    expect(out).not.toMatch(/\S#### /);
    expect(generalOnlyAnswer("Genel bilgiden: Fisher denklemi MV = PY'dir.")).toBe(true);
    expect(generalOnlyAnswer("Belgeden: TÜFE hanehalkını ölçer [1].\n\nGenel bilgiden: Endeks aylık açıklanır.")).toBe(false);
    const view = readSource("src/components/chat/tutor-reply-view.tsx");
    expect(view).toContain("(generalOnlyAnswer(content) ? [] : view.citations)");
  });
});
