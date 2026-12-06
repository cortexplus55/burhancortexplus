import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as fr from "@/lib/platform/first-run";
import { YKS_ALANLAR } from "@/lib/curriculum/yks-alan";
import { CREDIT_COSTS } from "@/lib/credits/config";

/**
 * Mağaza incelemesi öncesi gerçeklik farkları (6 Aralık 2026): uygulama, üründe olmayan bir şeyi göstermez ya da
 * vaat etmez. (1) "Plus" paket etiketi yok, işin Kredi bedeli yazılır; (2) YDT seçeneği yok (ayrı müfredat ve yol
 * yok); (3) hatırlatma cümlesi yalnız gerçekten kurulan yerel hatırlatmayı söyler.
 */

describe("1. Plus etiketi yerine Kredi", () => {
  it("ilk açılış akışının metinlerinde 'Plus' etiketi yok; sınav sabahı kartı Kredi bedelini yazar", () => {
    // Marka adı ("Cortex Plus") serbest; paket etiketi olarak tek başına "Plus" yok.
    const values = Object.values(fr.COPY).map((value) => value.replace(/Cortex Plus/g, ""));
    expect(values.some((value) => /\bPlus\b/.test(value))).toBe(false);
    expect(fr.COPY.examSheetCost).toBe(`${CREDIT_COSTS.cram_sheet} Kredi`);
  });

  it("ders sonu kartı 'Plus' rozeti çizmez; kâğıdın ilk açılış bedelini yazar", () => {
    const steps = readFileSync("src/components/parity/exam-lesson-steps.tsx", "utf8");
    expect(steps).not.toContain("als-closing-plus");
    expect(steps).not.toContain("cramLocked");
    const lesson = readFileSync("src/components/parity/exam-node/lesson.tsx", "utf8");
    expect(lesson).toContain("cramCost: CREDIT_COSTS.cram_sheet");
  });
});

describe("2. YDT seçeneği yok", () => {
  it("ilk açılış akışında YDT yok", () => {
    expect(fr.DETAILS.yks.some((item) => item.title.includes("YDT"))).toBe(false);
  });

  it("resmî kurulumun alanlarında YDT yok; eski kayıttaki 'dil' cevabı boş sayılır", () => {
    expect(YKS_ALANLAR.some((alan) => alan.chip.includes("YDT"))).toBe(false);
    const parsed = fr.parseAnswers(JSON.stringify({ goal: "yks", detail: "dil" }));
    expect(parsed?.detail).toBe("");
  });
});

describe("3. Hatırlatma metni yalnız gerçek yerel hatırlatma", () => {
  it("saat ekranının alt cümlesi hatırlatma vaat etmez", () => {
    expect(fr.subFor(fr.STEP.time, fr.EMPTY_ANSWERS)).not.toMatch(/hatırlat/i);
  });

  it("pencere ürünün saatlerinden birini kapsıyorsa o saat ve izin şartı; kapsamıyorsa hatırlatma yok", () => {
    expect(fr.reminderLine(18)).toBe("Hatırlatma 19:00 · bildirimlere izin verirsen gelir.");
    expect(fr.reminderLine(20.5)).toBe("Hatırlatma 21:00 · bildirimlere izin verirsen gelir.");
    expect(fr.reminderLine(7)).toBe("Bu saatlerde hatırlatma gelmez. Hatırlatmalar akşam 18:30–21:00 arası.");
    for (let start = fr.HOUR_MIN; start <= fr.HOUR_MAX; start += 0.5) {
      expect(fr.reminderLine(start).startsWith("Hatırlatma ")).toBe(fr.reminderHourFor(start) !== null);
    }
  });
});
