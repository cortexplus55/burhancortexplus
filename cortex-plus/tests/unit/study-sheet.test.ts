import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { advance, DAY, initialCheckpoint, practiceSchema, view } from "@/lib/learning/local-practice/contract";
import { pageLesson, pageFacts } from "@/lib/learning/local-practice/page-lesson";
import { describe, expect, it } from "vitest";
import { fromStudySheet } from "@/lib/learning/local-practice/generic-page";

const sheet = `Konu: Noktalama işaretleri
Anlatım: Bir cümlenin sonundaki işaret, sözün nasıl okunacağını gösterir.
Çözümlü örnek: “Gece oldu” cümlesini hangi işaretle bitiririz?
Çözüm: Bu cümle bir durumu bildirir. Sonuna nokta gelir.
Soru 1: “Bugün gelir misin” cümlesinin sonuna ne yazılır?
Cevap: Soru işareti
Gerekçe: Bir yanıt istendiği için cümle soru işaretiyle biter.
Soru 2: “Eyvah” diye bağıran birinin telaşını hangi işaret gösterir?
Cevap: Ünlem
Gerekçe: Güçlü duyguyu yazıya aktarmak için ünlem kullanılır.
Soru 3: “Marketten süt ekmek peynir aldım” sözünde ürün adlarını neyle ayırırız?
Cevap: Virgül
Gerekçe: Eş görevli sözcükleri birbirinden ayıran işaret virgüldür.`;

describe("Tek sayfalık çalışma notu", () => {
  it("PDF satırları birleşince de aynı dersi ve üç ayrı anahtarı korur", () => {
    const lesson = fromStudySheet(sheet)!;
    expect(fromStudySheet(sheet.normalize("NFD").replace(/\n/g, "   "))).toEqual(lesson);
    expect(lesson.apply.check).toMatchObject({ type: "explain", expectedPoints: ["Soru işareti"] });
    expect(lesson.retry.check).toMatchObject({ expectedPoints: ["Ünlem"] });
    expect(lesson.transfer.check).toMatchObject({ expectedPoints: ["Virgül"] });
    expect(lesson.repairs[0].text).toBe(lesson.solution);
    expect(lesson.repairs).toHaveLength(1);
    expect(lesson.method).toBeUndefined();
    expect(JSON.stringify([lesson.intro, lesson.solution, lesson.board, lesson.repairs])).not.toMatch(/Ünlem|Virgül/iu);
    expect(fromStudySheet(sheet.replace("Bugün", "Yarın"))?.conceptId).not.toBe(lesson.conceptId);
  });

  it("sayısal anahtarın birimini ve kaynak gerekçesini korur", () => {
    const note = `Konu: Ortalama sürat
Anlatım: Toplam yolu geçen süreye bölerek ortalama sürati buluruz.
Çözümlü örnek: Dört metrelik parkuru iki saniyede bitiren robotun ortalama sürati kaçtır?
Çözüm: Dört metreyi iki saniyeye böldüğümüzde saniyede iki metre buluruz.
Soru 1: Bir bisikletli 30 metreyi 5 saniyede gidiyor. Ortalama sürati nedir?
Cevap: 6 m/s Gerekçe: Otuz metreyi beş saniyeye böleriz.
Soru 2: Saatte 4 kilometre yürüyen kişi 3 saatte ne kadar yol alır?
Cevap: 12 km Gerekçe: Dört kilometrelik üç bölüm toplam on iki kilometredir.
Soru 3: Saniyede 5 metre ilerleyen araba 40 metreyi kaç saniyede tamamlar?
Cevap: 8 s Gerekçe: Kırk metreyi saniyede beş metreye böleriz.`;
    expect(fromStudySheet(note)?.apply.check).toMatchObject({
      type: "numerical", answer: "6 m/s", explanation: "Otuz metreyi beş saniyeye böleriz.",
    });
  });

  it.each([
    sheet + " " + sheet,
    "Önceki sayfadan bir soru. " + sheet,
    sheet.split("Soru 3:")[0],
    sheet.replace("Çözüm:", "Cevap:"),
    sheet.replace("Soru 2:", "Soru 1:"),
    sheet.replace("Cevap: Virgül", "Cevap: Virgül Cevap: Nokta"),
    sheet.replace("Cevap: Ünlem", "Cevap: Ünlem veya virgül"),
    sheet.replace(/Soru 3: .*?\?/, "Soru 3: “Bugün gelir misin” cümlesinin sonuna ne yazılır?"),
    sheet.replace(/Gerekçe: [^\n]+$/, "Gerekçe:"),
    sheet.replace("Ünlem", "[[tahta|formula|metin]]"),
    sheet.replace("Noktalama işaretleri", "x@example.com"),
  ])("eksik, birleşik ya da çelişkili nottan ders çıkarmaz %#", text => {
    expect(fromStudySheet(text)).toBeUndefined();
  });
});

it("Türkçe PDF’den ders, ilk cevap, yardım ve bir gün sonra farklı soru", async () => {
  const bytes = await readFile("tests/fixtures/study-sheet-tr.pdf");
  const data = await pageLesson(bytes, "noktalama.pdf", 1);
  if (typeof data === "string") throw Error(data);
  const { definition, lesson } = data;
  expect(lesson.screens.map(s => s.source?.page)).toEqual([1, 1]);
  const p = practiceSchema.parse({ ...definition, file: "noktalama.pdf", userId: randomUUID(), prepId: randomUUID(),
    topicId: randomUUID(), attemptId: randomUUID(), documentId: randomUUID(), generationId: randomUUID(), nodeId: randomUUID(),
    upload: { requestId: randomUUID(), sha256: "a".repeat(64) } });
  const start = { ...initialCheckpoint, phase: "apply" as const };
  const answer = (text: string, revision = 0) => ({ action: "submit" as const, text, revision, requestId: randomUUID() });
  const help = advance(p, start, { action: "help", revision: 0, requestId: randomUUID() }, 1);
  if (typeof help === "string") throw Error(help);
  expect(help.answers).toEqual({});
  expect(view(p, help, 1).feedback).toContain("nokta gelir");
  expect(JSON.stringify(view(p, help, 1))).not.toMatch(/soru işareti|ünlem|virgül/iu);
  for (const [phase, answerKey] of [["apply", "Soru işareti"], ["retry", "Ünlem"]] as const) {
    const missed = advance(p, { ...start, phase }, answer(answerKey + " değil."), 1);
    if (typeof missed === "string") throw Error(missed);
    const shown = view(p, missed, 1);
    expect(shown.feedback).toBe(p[phase].check.explanation);
    expect(JSON.stringify(shown)).not.toMatch(/virgül/iu);
  }
  expect(advance(p, start, answer("Bilmiyorum"), 1)).toBe("unclear");
  const good = advance(p, start, answer("Soru işareti."), 1);
  if (typeof good === "string") throw Error(good);
  expect(view(p, good, DAY)).toMatchObject({ phase: "result", evidence: "initial" });
  expect(view(p, good, DAY + 1).prompt).toContain("Market");
  expect(JSON.stringify(view(p, good, DAY + 1))).not.toMatch(/virgül/iu);
  const miss = advance(p, good, answer("Virgül değil.", good.revision), DAY + 1);
  if (typeof miss === "string") throw Error(miss);
  expect(view(p, miss, DAY + 1).feedback).toBe(p.transfer.check.explanation);
  const later = advance(p, good, answer("Virgül", good.revision), DAY + 1);
  if (typeof later === "string") throw Error(later);
  expect(view(p, later, DAY + 1).evidence).toBe("delayed");
  expect(pageFacts(sheet + " " + sheet)).toBeUndefined();
}, 20000);
