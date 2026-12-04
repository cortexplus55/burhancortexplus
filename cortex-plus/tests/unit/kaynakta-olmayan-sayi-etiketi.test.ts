/**
 * Kaynakta olmayan sayı "Genel bilgiden:" etiketi alır (4 Aralık 2026, ürün sahibinin kararı). Canlı kayıt: etiketsiz
 * cevapta kaynakta olmayan sayı `mixed_mode_missing_sections` ile modele gitmeden reddediliyor, sistemin bağladığı notta
 * etiketsiz kabul ediliyordu. Kod cümle yazmaz; yalnız etiket koyar, hepsi ya da hiçbiri.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ChatEvidence } from "@/lib/ai/chat-citations";
import { settlePedagogicalLabels } from "@/lib/ai/chat-answer-settle";
import { localDocumentCheck } from "@/lib/ai/document-answer-verification";
import {
  labelUnsupportedNumberParagraphs,
  NUMBER_DOC_LABEL,
  NUMBER_GENERAL_LABEL,
} from "@/lib/ai/document-number-label";
import { formatSourceSections } from "@/lib/ai/source-sections";
import { cleanV3Reply, V3_DOC_MARK, V3_GENERAL_MARK } from "@/lib/teacher/v3-reply";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const evidence: ChatEvidence[] = [
  { reference: 1, documentId: "d1", documentName: "not.pdf", pageNumber: 2, chunkId: "c1",
    content: "Sıvı basıncı derinlikle doğru orantılıdır: P = h · d · g. Yoğunluğu 1000 kg/m³ olan suda her 10 m'de basınç yaklaşık 1 atm artar." },
  { reference: 2, documentId: "d1", documentName: "not.pdf", pageNumber: 5, chunkId: "c2",
    content: "Kaldırma kuvveti cismin batan hacmi kadar sıvının ağırlığına eşittir." },
];
const question = "Sıvı basıncı nasıl değişir?";

describe("etiketsiz cevapta kaynakta olmayan sayı", () => {
  const answer = [
    "Sıvı basıncı derinlikle artar [1].",
    "Deniz seviyesinde atmosfer basıncı yaklaşık 101 kPa'dır [1].",
    "İstersen bir örnek çözelim mi?",
  ].join("\n\n");

  it("sayıyı taşıyan paragraf kendi satırındaki etiketle ayrılır, sonraki paragraf belge bölümünü yeniden açar", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence });
    expect(fix).not.toBeNull();
    expect(fix!.labeled).toBe(1);
    expect(fix!.content).toBe([
      "Sıvı basıncı derinlikle artar [1].",
      `${NUMBER_GENERAL_LABEL}\nDeniz seviyesinde atmosfer basıncı yaklaşık 101 kPa'dır.`,
      `${NUMBER_DOC_LABEL}\nİstersen bir örnek çözelim mi?`,
    ].join("\n\n"));
  });

  it("genel bilgi paragrafı sayfa atfı taşımaz; sayfa kartı yalnız kalan belge paragraflarından gelir", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence })!;
    const labeledPart = fix.content.split(`${NUMBER_DOC_LABEL}\n`)[0]!.split(`${NUMBER_GENERAL_LABEL}\n`)[1]!;
    expect(labeledPart).not.toMatch(/\[\d+\]/);
    expect(fix.citations.map((item) => item.reference)).toEqual([1]);
  });

  it("kod hiçbir kelime ya da sayı silmez ya da eklemez (yalnız etiket ve atıf işareti)", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence })!;
    const strip = (text: string) =>
      text.replace(/Genel bilgiden:|Belgeden:|\[\d+\]/g, "").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
    expect(strip(fix.content)).toBe(strip(answer));
  });

  it("ekranda genel bölüm yalnız o paragrafı kapsar: v3 işaretleri ve eski çizici etiketleri", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence })!;
    const v3 = cleanV3Reply(fix.content).body;
    const general = v3.indexOf(V3_GENERAL_MARK);
    const doc = v3.indexOf(V3_DOC_MARK);
    expect(general).toBeGreaterThan(-1);
    expect(v3.indexOf("101 kPa")).toBeGreaterThan(general);
    expect(doc).toBeGreaterThan(v3.indexOf("101 kPa"));
    expect(v3.indexOf("bir örnek çözelim")).toBeGreaterThan(doc);
    const legacy = formatSourceSections(fix.content);
    expect(legacy).toContain("Genel bilgiden — kaynak gösterilmez");
    expect(legacy.indexOf("Genel bilgiden — kaynak gösterilmez")).toBeLessThan(legacy.indexOf("101 kPa"));
  });

  it("etiket sayı içerdiği için sonraki 'pedagojik etiket' süzgecinden sağ çıkar", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence })!;
    expect(settlePedagogicalLabels(fix.content)).toContain(NUMBER_GENERAL_LABEL);
  });

  it("etiketli bölüm sonda ve arkasında yalnız işaret varsa belge etiketi eklenmez", () => {
    const text = "Sıvı basıncı derinlikle artar [1].\n\nAtmosfer basıncı yaklaşık 101 kPa'dır.\n\n[[kapsam:x]]";
    const fix = labelUnsupportedNumberParagraphs({ question, answer: text, evidence })!;
    expect(fix.content).not.toContain(NUMBER_DOC_LABEL);
    expect(fix.content.endsWith("[[kapsam:x]]")).toBe(true);
  });

  it("birden çok paragraf ve ayrı kümeler: her biri etiketlenir, aralarındaki belge paragrafı yeniden açılır", () => {
    const text = [
      "Atmosfer basıncı yaklaşık 101 kPa'dır.",
      "Kaldırma kuvveti batan hacimle ilgilidir [2].",
      "Suyun kaynama noktası 100 °C'dir.",
    ].join("\n\n");
    const fix = labelUnsupportedNumberParagraphs({ question, answer: text, evidence })!;
    expect(fix.labeled).toBe(2);
    expect(fix.content).toBe([
      `${NUMBER_GENERAL_LABEL}\nAtmosfer basıncı yaklaşık 101 kPa'dır.`,
      `${NUMBER_DOC_LABEL}\nKaldırma kuvveti batan hacimle ilgilidir [2].`,
      `${NUMBER_GENERAL_LABEL}\nSuyun kaynama noktası 100 °C'dir.`,
    ].join("\n\n"));
    expect(fix.citations.map((item) => item.reference)).toEqual([2]);
  });

  it("bütün cevap etiketlenirse belge atfı kalmaz", () => {
    const fix = labelUnsupportedNumberParagraphs({ question, answer: "Atmosfer basıncı yaklaşık 101 kPa'dır.", evidence })!;
    expect(fix.content).toBe(`${NUMBER_GENERAL_LABEL}\nAtmosfer basıncı yaklaşık 101 kPa'dır.`);
    expect(fix.citations).toEqual([]);
  });
});

describe("eski sıkı yol aynen sürer (null)", () => {
  const nullFor = (answer: string, ev: ChatEvidence[] = evidence, q = question) =>
    labelUnsupportedNumberParagraphs({ question: q, answer, evidence: ev });

  it("sayı kaynakta ya da soruda geçiyorsa etiketlenecek bir şey yok", () => {
    expect(nullFor("Her 10 m'de basınç yaklaşık 1 atm artar [1].")).toBeNull();
    expect(nullFor("Atmosfer basıncı yaklaşık 101 kPa'dır.", evidence, "101 kPa ne demek?")).toBeNull();
  });

  it("model kendi bölüm etiketini yazdıysa dokunulmaz", () => {
    expect(nullFor("Belgeden:\nBasınç artar [1].\n\nAtmosfer basıncı 101 kPa'dır.")).toBeNull();
    expect(nullFor("Genel bilgiden:\nAtmosfer basıncı 101 kPa'dır.")).toBeNull();
    expect(nullFor("Materyal dışı: Atmosfer basıncı 101 kPa'dır.")).toBeNull();
  });

  it("hesap ya da formül taşıyan paragraf: sayı kaynaktan türetilmiş olabilir", () => {
    expect(nullFor("Basınç artar [1].\n\nP = 1000 · 10 · 5 = 50000 Pa bulunur.")).toBeNull();
    expect(nullFor("Toplam 20 + 25 yani 45 m eder.")).toBeNull();
    expect(nullFor("Formül $P = h d g$ ile 4500 çıkar.")).toBeNull();
  });

  it("hesap paragrafı ve düz bir sayı bir aradaysa hiçbiri etiketlenmez (kısmi etiket yok)", () => {
    expect(nullFor("Atmosfer basıncı yaklaşık 101 kPa'dır.\n\nP = 1000 · 10 · 5 = 50000 Pa bulunur.")).toBeNull();
  });

  it("tablo, alıntı kutusu, kod ve formül bloğu etiket alamaz", () => {
    expect(nullFor("| Derinlik | Basınç |\n| 25 m | 3 atm |")).toBeNull();
    expect(nullFor("> ✅ Akılda kalsın: Su 100 °C'de kaynar.")).toBeNull();
    expect(nullFor("```\nx = 45\n```")).toBeNull();
    expect(nullFor("$$P = 450$$")).toBeNull();
  });

  it("paragraf 'belgede yazıyor' diyorsa etiketlenmez: belgeye mal edilen yanlış bilgi eski yolda yakalanır", () => {
    expect(nullFor("Belgede 101 kPa olarak yazıyor.")).toBeNull();
    expect(nullFor("Belgeye göre atmosfer basıncı 101 kPa'dır.")).toBeNull();
    expect(nullFor("Notlarında atmosfer basıncı 101 kPa diye geçiyor.")).toBeNull();
    expect(nullFor("Kaynağa göre atmosfer basıncı 101 kPa'dır.")).toBeNull();
  });

  it("kanıt yoksa dokunulmaz", () => {
    expect(nullFor("Atmosfer basıncı yaklaşık 101 kPa'dır.", [])).toBeNull();
  });
});

describe("sohbet ucu sözleşmesi", () => {
  const route = read("src/app/api/ai/chat/route.ts");

  it("etiketleme yalnız şüpheli sayı dalında, model denetiminden önce; katı mod aynen", () => {
    const label = route.indexOf("labelUnsupportedNumberParagraphs({ question: message, answer: content, evidence })");
    const modelCheck = route.indexOf("const verdict = await runModelCheck(false);");
    expect(label).toBeGreaterThan(route.indexOf("const local = localDocumentCheck({ question: message, answer: content, evidence });"));
    expect(label).toBeGreaterThan(-1);
    expect(modelCheck).toBeGreaterThan(label);
    expect(route).toContain("if (strict) checked = await runModelCheck(true);");
    expect(route).toContain('console.info("document_number_labeled"');
    expect(route).not.toContain('logOpsEvent("document_number_labeled"');
  });

  it("etiketli cevap kodun kendi yerel kontrolünden değil, etiketleyicinin sonucundan kabul edilir", () => {
    const block = route.slice(route.indexOf("const numberLabel ="), route.indexOf("const verdict = await runModelCheck(false);"));
    expect(block).toContain("checked = { ok: true, citations: numberLabel.citations, reasons: [] };");
    expect(block).not.toContain("localDocumentCheck(");
  });
});

describe("etiketli cevabı yerel kontrol yeniden okursa", () => {
  it("ilk etiketten sonrası 'genel bölüm' sayıldığı için kabul sonucu etiketleyiciden gelir, yerel kontrole bırakılmaz", () => {
    const answer = "Sıvı basıncı derinlikle artar [1].\n\nAtmosfer basıncı yaklaşık 101 kPa'dır.\n\nBir örnek daha çözelim mi [1]?";
    const fix = labelUnsupportedNumberParagraphs({ question, answer, evidence })!;
    // Belge paragrafı etiketli paragrafın ARKASINDA: bölme ilk etiketten sonrasını genel bölüm sayar.
    expect(localDocumentCheck({ question, answer: fix.content, evidence }).ok).toBe(false);
  });
});
