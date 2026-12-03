import { describe, expect, it } from "vitest";
import { readSource } from "./helpers/node-sources";
import { bestAttemptPct } from "@/lib/learning/best-attempt";
import { scoreLessonChecks } from "@/lib/learning/lesson-claims";
import { scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import {
  UNMEASURED_LINE,
  UNMEASURED_STORED,
  isMeasuredTotal,
  measuredAttemptFields,
  measuredAttemptScore,
  measuredPct,
  payloadScoreUnmeasured,
} from "@/lib/learning/measured-score";
import { lessonScoreForClient } from "@/lib/learning/node/score";
import { nodeResultView, unmeasuredResultLine, unscoredResult } from "@/lib/learning/node-result";

/*
  Ders tamamlama ve zaman aşımı (1 Aralık 2026, ürün sahibi): "bir ders adımı zaman aşımına düşüp kullanıcı erken
  bitirdiğinde, çözülmemiş veya atlanmış soru sayısı doğruluk hesabına hatalı varsayılan (1/1 = %100) olarak
  yazılıyor". Çözülen soru 0 ayrı bir durumdur: puan ölçülmedi, yüzde yok, sahte %100 yok; adım yine tamamlanır.
  Ders bağımsız: soru metni ve sayı yok, yalnız ekran sırası.
*/

const LESSON = { sections: [{ check: { prompt: "a" } }, {}, { check: { prompt: "b" } }, { check: { prompt: "c" } }] };
const UNMEASURED = { score: 0, total: 0, retried: 0 };

describe("ders puanı: çözülen soru 0 ölçülmedi", () => {
  it("hiç soru cevaplanmadıysa 0/0 (önceden 1/1 = %100)", () => {
    expect(scoreLessonFromAnswers(LESSON, { lessonAnswers: {} })).toEqual(UNMEASURED);
  });

  it("istemci hiçbir liste göndermediyse 0/0 (önceden eski yol bütün soruları doğru sayıyordu: N/N)", () => {
    expect(scoreLessonFromAnswers(LESSON, {})).toEqual(UNMEASURED);
    expect(scoreLessonChecks(LESSON, {})).toEqual(UNMEASURED);
  });

  it("derste soru yoksa 0/0", () => {
    expect(scoreLessonFromAnswers({ sections: [{}, {}] }, { lessonAnswers: {} })).toEqual(UNMEASURED);
    expect(scoreLessonFromAnswers(null, {})).toEqual(UNMEASURED);
  });

  it("eski istemcinin kaçan soru listesi gönderildiyse sayım aynen", () => {
    expect(scoreLessonFromAnswers(LESSON, { lessonMisses: [0] })).toEqual({ score: 2, total: 3, retried: 1 });
    expect(scoreLessonFromAnswers(LESSON, { lessonMisses: [] })).toEqual({ score: 3, total: 3, retried: 0 });
  });
});

describe("kayıt okuyucuları ölçümsüz bitişi yüzdeye çevirmez", () => {
  it("işaret ve toplam kuralı", () => {
    expect(isMeasuredTotal(0)).toBe(false);
    expect(isMeasuredTotal(Number.NaN)).toBe(false);
    expect(isMeasuredTotal(1)).toBe(true);
    expect(payloadScoreUnmeasured({ scoreMeasured: false })).toBe(true);
    expect(payloadScoreUnmeasured({ scoreMeasured: true })).toBe(false);
    expect(payloadScoreUnmeasured(null)).toBe(false);
  });

  it("işaretli 0/1 kayıt yüzde üretmez; işaretsiz kayıt aynen okunur", () => {
    const unmeasuredRow = { ...UNMEASURED_STORED, payload: { type: "lesson", scoreMeasured: false } };
    expect(measuredAttemptScore(unmeasuredRow)).toBeNull();
    expect(measuredAttemptFields(unmeasuredRow)).toEqual({ score: null, total: null });
    expect(measuredAttemptScore({ score: 2, total: 3, payload: { type: "lesson" } })).toEqual({ score: 2, total: 3 });
    expect(measuredAttemptScore({ score: 0, total: 0 })).toBeNull();
  });

  it("yüzde: toplam 0 hiçbir zaman %100 değil, sıfıra bölme yok", () => {
    expect(measuredPct(0, 0)).toBeNull();
    expect(measuredPct(1, 0)).toBeNull();
    expect(measuredPct(null, 3)).toBeNull();
    expect(measuredPct(2, 4)).toBe(50);
  });

  it("en yüksek adım puanı ölçümsüz bitişi saymaz", () => {
    const rows = [
      { score: 0, total: 1, payload: { scoreMeasured: false } },
      { score: 1, total: 2, payload: {} },
    ];
    expect(bestAttemptPct(rows)).toBe(50);
    expect(bestAttemptPct([rows[0]!])).toBeNull();
  });

  it("bitmiş kaydın istemci puanı işaretliyse 0/0", () => {
    expect(lessonScoreForClient({ type: "lesson", scoreMeasured: false, lesson: LESSON }, {}, 0, 1)).toEqual(UNMEASURED);
    expect(lessonScoreForClient({ type: "quiz" }, {}, 3, 5)).toEqual({ score: 3, total: 5, retried: 0 });
  });
});

describe("sonuç ekranı: 'Soru çözülmedi'", () => {
  it("toplam 0 her türde puansız; podcast dinlemedir, satırı yok", () => {
    expect(unscoredResult("lesson", 0)).toBe(true);
    expect(unscoredResult("quiz", 0)).toBe(true);
    expect(unscoredResult("lesson", 3)).toBe(false);
    expect(unmeasuredResultLine("lesson", 0)).toBe(UNMEASURED_LINE);
    expect(unmeasuredResultLine("podcast", 1)).toBeNull();
    expect(unmeasuredResultLine("podcast", 0)).toBeNull();
    expect(unmeasuredResultLine("lesson", 4)).toBeNull();
  });

  it("sonuç sayfasının görünümü: yüzde yok, 'Soru çözülmedi'", () => {
    const view = nodeResultView({
      score: 0,
      total: 0,
      kind: "lesson",
      startedAt: "2026-12-01T10:00:00Z",
      createdAt: "2026-12-01T10:00:00Z",
      updatedAt: "2026-12-01T10:12:00Z",
    });
    expect(view.scored).toBe(false);
    expect(view.pct).toBeNull();
    expect(view.unmeasured).toBe(UNMEASURED_LINE);
    expect(view.headline).toBe("Tamamladın!");
  });
});

describe("kaynak bekçisi: ölçümsüz bitiş uçtan uca", () => {
  it("tamamlama 0'ı 1'e çevirmez; işaretler ve ölçümsüz kaydı yazar, yanıtta toplam 0", () => {
    const complete = readSource("src/lib/learning/node/complete.ts");
    expect(complete).not.toMatch(/score:\s*0,\s*total:\s*1\s*\}/);
    expect(complete).toMatch(/UNMEASURED_STORED/);
    expect(complete).toMatch(/\[SCORE_MEASURED_KEY\]: false/);
    expect(complete).toMatch(/score: 0, total: 0/);
  });

  it("ders bitişi boş cevap listesini de gönderir; istemci toplam 0'ı 1'e çevirmez", () => {
    const lesson = readSource("src/components/parity/exam-node/lesson.tsx");
    expect(lesson).toMatch(/lessonAnswers: \(lessonAnswers \?\? \{\}\)/);
    expect(lesson).toMatch(/return finish\(payloadAnswers\);/);
    const life = readSource("src/components/parity/exam-node/use-node-lifecycle.ts");
    expect(life).not.toMatch(/Number\(data\.total\) \|\| 1/);
  });

  it("sonuç kartı ve okuyucular ortak modülden okur", () => {
    expect(readSource("src/components/parity/exam-node/result.tsx")).toMatch(/data-testid="result-unmeasured"/);
    expect(readSource("src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/sonuc/page.tsx")).toMatch(/measuredAttemptScore/);
    expect(readSource("src/app/deneme-sinavlari/[prepId]/page.tsx")).toMatch(/measuredAttemptFields/);
    expect(readSource("src/lib/learning/prep-insights-load.ts")).toMatch(/measuredAttemptFields/);
  });
});
