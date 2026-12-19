import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pageFacts, pageLesson } from "@/lib/learning/local-practice/page-lesson";
import { advance, initialCheckpoint, practiceSchema } from "@/lib/learning/local-practice/contract";
import { plusGroups } from "@/lib/mobile/home";

const note = "Oran, iki çokluğun birbirine nasıl karşılık geldiğini gösterir. Aynı koşullarda karşılaştırma yapılır. " +
  "İlk düzenekte 13 birim giriş başına 41 birim sonuç var. Giriş ikiye katlandığında aynı oran korunursa sonuç ne olur? " +
  "Sabit oran altında 26 birim giriş, 82 birim sonuç verir.";
it("değişken miktardan üretir, tutarsız veya iki ayrı anahtarı birleştirmez", () => {
  expect(pageFacts(note)?.solution).toContain("82");
  for (const bad of [note + note, note.replace("82","83"), note.slice(0, 100), "ışık fotosentez"]) {
    expect(pageFacts(bad)).toBeUndefined();
  }
});
it("Başla menüsü sunucu izni olmadan eski sınav bağlantısını korur", () => {
  const group = (enabled?: boolean) => plusGroups(null, { general: enabled }).find(g => g.id === "plan")!.items;
  expect(group().map(i => i.href)).toEqual(["/deneme-sinavlari/olustur"]);
  expect(group(true).map(i => i.href)).toEqual(["/deneme-sinavlari/olustur?mod=sinav","/deneme-sinavlari/olustur?mod=sinavsiz"]);
});

const dir = process.env.CP_PDF_CORPUS;
const pdf = (name: string) => readFile(join(dir!, name + ".pdf"));
it.runIf(dir)("gerçek PDF baytları, tek sayfalı V3 ve değişken oranlar", async () => {
  const ratios = await pdf("02-oran-ve-gundelik-kararlar");
  for (const [bytes, page, answer] of [
    [await pdf("01-isik-ve-fotosentez"), 1, "enerji sağlar"],
    [ratios, 1, "21"], [ratios, 2, "27"], [ratios, 24, "159"],
  ] as const) {
    const data = await pageLesson(bytes, "not.pdf", page);
    if (typeof data === "string") throw Error(data + " on " + page);
    const { lesson, definition } = data;
    expect(lesson.screens.map(s => s.source)).toEqual(Array(2).fill({ file: "not.pdf", page }));
    const p = practiceSchema.parse({ ...definition, file: "not.pdf", userId: randomUUID(), prepId: randomUUID(),
      topicId: randomUUID(), attemptId: randomUUID(), documentId: randomUUID(), generationId: randomUUID(), nodeId: randomUUID() });
    expect(advance(p, { ...initialCheckpoint, phase: "apply" }, {
      action: "submit", revision: 0, requestId: randomUUID(), text: answer,
    }, 1)).toMatchObject({ phase: "result", answers: { apply: { correct: true } } });
  }
  expect(await pageLesson(ratios, "not.pdf", 25)).toBe("page_missing");
  expect(await pageLesson(await pdf("03-isik-ve-fotosentez-tarama"), "not.pdf", 1)).toBe("no_text");
  expect(await pageLesson(await pdf("04-gorselle-oran"), "not.pdf", 1)).toBe("insufficient");
}, 20000);
