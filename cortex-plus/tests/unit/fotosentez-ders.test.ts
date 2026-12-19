import { boardExitHref, boardHref } from "@/lib/board/copy";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assess, board, currentPhase, delay, initial, lesson, submit, tutorSignals } from "@/app/e2e/fotosentez/lesson";
import lines from "@/app/e2e/fotosentez/lines.json";
import { lessonStructureIssues, teacherSystem } from "@/lib/learning/teacher-lesson";
import { screenCheck } from "@/lib/learning/lesson-v3";

describe("PDF · Klorofil ve ışık", () => {
  it("iki sorusuz ekran yalnız yerel örnekte oynar, belge yazarı değişmez", () => {
    expect(lesson.screens.map(screenCheck)).toEqual([undefined, undefined]);
    expect(teacherSystem("document")).toContain("Her ekran tek bir 'check' bloğuyla biter");
    expect(lessonStructureIssues(lesson, {}).filter((row) => row.problem.includes("soruyla bitmeli"))).toHaveLength(2);
  });
  it("tahtada soru kapısı yok, her altyazının ses dosyası var", () => {
    const full = board();
    expect(full.asks).toHaveLength(0);
    expect(full.speech.map((s) => s.text)).toEqual(lines.map((line) => line.text));
    expect(lines.reduce((sum, line) => sum + line.durationMs, 0)).toBeGreaterThan(45000);
    lines.forEach((_, i) => expect(readFileSync("tests/fixtures/fotosentez/" + i + ".mp3").length).toBeGreaterThan(1000));
    expect(board("absorb").speech.map((s) => s.text)).toEqual([lines[2]!.text]);
    expect(board("reflect").speech.map((s) => s.text)).toEqual([lines[3]!.text]);
  });
  it("yanlış, yeni uygulama ve ertesi gün ayrı kalır", () => {
    const now = Date.UTC(2026, 11, 18, 10);
    const repair = submit({ ...initial, phase: "apply", draft: "Yaprak kırmızı ışığı yansıtır." }, "apply", now);
    expect(repair.phase).toBe("repair");
    expect(tutorSignals(repair).openMistakes).toHaveLength(1);
    expect(submit(repair, "apply", now)).toBe(repair);
    const done = submit({ ...repair, phase: "retry", draft: "Mavi ışık soğurulur ve az ışık geri döner." }, "retry", now);
    expect(done.answers.apply?.correct).toBe(false);
    expect(done.answers.retry?.correct).toBe(true);
    expect(currentPhase(done, now + delay - 1)).toBe("result");
    expect(currentPhase(done, now + delay)).toBe("tomorrow");
    const later = submit({ ...done, draft: "Yeşil filtre daha güçlü sinyal verir, yaprak yeşili daha çok yansıtır." }, "tomorrow", now + delay);
    expect(later.answers.tomorrow?.correct).toBe(true);
    expect(currentPhase(later, now + 2 * delay)).toBe("result");
  });
  it("tahta yalnız aynı hazırlığın düğüm yolu için dönüş kimliği taşır", () => {
    const prepId = "00000000-0000-4000-8000-000000000001";
    const node = "00000000-0000-4000-8000-000000000002";
    const path = "/deneme-sinavlari/" + prepId;
    const fromPath = path + "/dugum/" + node;
    const url = new URL(boardHref({ prepId, fromPath }), "https://example.test");
    expect(boardExitHref(prepId, url.searchParams.get("dugum"))).toEqual(fromPath);
    expect(boardExitHref(null, node)).toBe("/ogretmen");
    expect(boardHref({ prepId, fromPath: fromPath.replace(prepId, node) })).not.toContain("dugum");
    for (const out of ["//example.org", "https://example.org", "../", node + "?yeniden=1", [node]]) {
      expect(boardExitHref(prepId, out)).toBe(path);
    }
  });
  it("belirsiz yanıtı başarı saymaz", () => {
    expect(assess("apply", "Kırmızı ışık soğurulmaz, az yansır.")).not.toBe("correct");
    expect(assess("apply", "Kırmızı ışık soğurulur, göze az ışık gelir.")).toBe("correct");
    expect(assess("apply", "Bilmiyorum")).toBe("unclear");
    expect(assess("apply", "Kırmızı az soğurulur, çok yansır.")).not.toBe("correct");
    expect(assess("apply", "Kırmızı soğurulduğu için koyu görünür, çok yansır.")).not.toBe("correct");
    expect(assess("tomorrow", "Kırmızı filtre daha güçlü, yeşil az yansır.")).not.toBe("correct");
  });
});
