import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { boxesOverlap } from "@/lib/board/geometry";
import { layoutBoard } from "@/lib/board/layout";
import type { BoardElement } from "@/lib/board/model";
import {
  BOARD_MIN_FORMULA,
  BOARD_MIN_SCALE,
  BOARD_MIN_SCREEN_PX,
  BOARD_MIN_TEXT,
  BOARD_SCRIPT_RATIO,
  GENERAL_BADGE,
  boardFitScale,
  formulaFontSize,
} from "@/lib/board/readability";
import { BOARD_SAMPLE_IDS, boardSampleModel, boardSampleScript } from "@/lib/board/samples";
import { BOARD_FONT_SIZE, BOARD_H, BOARD_W } from "@/lib/board/script";

/*
  Tahtada okunurluk (11 Aralık 2026, ürün sahibinin kuralı): ekranda hiçbir yazı 11 px'in altına inmez. Tahta 1000
  birim; telefonda ölçek ~0,33–0,39. Yerleşim her yazıya en küçük el yazısı boyu (`s`) kadar taban verir, oynatıcı
  ölçeği 11 / s'nin altına indirmez
  (sığmazsa tahta kayar). Caveat yalnız tahtada, yerel dosyayla; yedeği Figtree.
*/
const read = (path: string) => readFileSync(path, "utf8");

function screenPx(units: number, scale: number) {
  return units * scale;
}

describe("ölçek: yazı 11 px'in altına inmez", () => {
  it("taban ölçek en küçük tahta yazısını 11 px yapar", () => {
    expect(BOARD_MIN_TEXT).toBe(BOARD_FONT_SIZE.s);
    expect(screenPx(BOARD_MIN_TEXT, BOARD_MIN_SCALE)).toBeCloseTo(BOARD_MIN_SCREEN_PX, 5);
    expect(screenPx(BOARD_MIN_FORMULA * BOARD_SCRIPT_RATIO, BOARD_MIN_SCALE)).toBeGreaterThanOrEqual(BOARD_MIN_SCREEN_PX);
  });

  it("sığıyorsa sığdırır; sığmazsa genişliği doldurur ve kayar; dar ekranda taban, iki yönde kayar", () => {
    // Geniş ekran: tamamı sığar, kayma yok.
    expect(boardFitScale(1200, 1400)).toEqual({ scale: 1, scrollX: false, scrollY: false });
    // 390 px telefon, uzun alan: sığdırma ölçeği tabanın üstünde.
    const tall = boardFitScale(366, 560);
    expect(tall.scrollY).toBe(false);
    expect(tall.scale).toBeGreaterThanOrEqual(BOARD_MIN_SCALE);
    // 360×640: alan kısa, sığdırmak yazıyı küçültürdü → genişliği doldurur, dikey kayar.
    const short = boardFitScale(336, 300);
    expect(short.scale).toBeCloseTo(336 / BOARD_W, 5);
    expect(short).toMatchObject({ scrollX: false, scrollY: true });
    expect(screenPx(BOARD_MIN_TEXT, short.scale)).toBeGreaterThanOrEqual(BOARD_MIN_SCREEN_PX);
    // Çok dar alan: genişlik bile tabanın altında → taban, iki yönde kayar.
    const narrow = boardFitScale(Math.floor(BOARD_W * BOARD_MIN_SCALE) - 20, 300);
    expect(narrow.scale).toBe(BOARD_MIN_SCALE);
    expect(narrow).toMatchObject({ scrollX: true, scrollY: true });
    expect(BOARD_H * narrow.scale).toBeGreaterThan(300);
  });

  it("formül yazısı: 0,62 oranı, tabanı betik boyunu da 11 px'te tutar", () => {
    expect(formulaFontSize(BOARD_FONT_SIZE.s)).toBe(BOARD_MIN_FORMULA);
    expect(formulaFontSize(BOARD_FONT_SIZE.xl)).toBe(Math.max(Math.round(BOARD_FONT_SIZE.xl * 0.62), BOARD_MIN_FORMULA));
  });
});

describe("yerleşim: sahnedeki her yazı en az en küçük el yazısı boyunda", () => {
  it.each(BOARD_SAMPLE_IDS)("%s", (id) => {
    const model = boardSampleModel(id);
    for (const element of model.elements) {
      if (element.kind === "text") expect(element.size, element.id).toBeGreaterThanOrEqual(BOARD_MIN_TEXT);
      if (element.kind === "formula") expect(formulaFontSize(element.size), element.id).toBeGreaterThanOrEqual(BOARD_MIN_FORMULA);
    }
  });

  it("'Genel bilgi' etiketi en küçük yazı boyunda; yerleşim ona yer ayırır, başka yazıya binmez", () => {
    expect(GENERAL_BADGE.font).toBeGreaterThanOrEqual(BOARD_MIN_TEXT);
    const base = boardSampleScript("newton");
    const steps = base.steps.map((step) =>
      step.type === "write" || (step.type === "draw" && step.asset) || step.type === "formula" ? { ...step, general: true } : step,
    );
    const result = layoutBoard({ ...base, steps });
    const elements = result.model.elements;
    const badged = elements.filter((el): el is Extract<BoardElement, { kind: "text" | "path" }> => (el.kind === "text" || el.kind === "path") && Boolean(el.general));
    expect(badged.length).toBeGreaterThan(1);
    const erased = new Map<string, number>();
    elements.forEach((el, index) => {
      if (el.kind === "erase") for (const target of el.targets) if (!erased.has(target)) erased.set(target, index);
    });
    for (const element of badged) {
      expect(element.badge, element.id).toBeDefined();
      const badge = { x: element.badge!.x, y: element.badge!.y, w: GENERAL_BADGE.w, h: GENERAL_BADGE.h };
      expect(badge.x).toBeGreaterThanOrEqual(0);
      expect(badge.x + badge.w).toBeLessThanOrEqual(BOARD_W);
      const index = elements.indexOf(element);
      const end = erased.get(element.id) ?? Infinity;
      // Aynı anda görünen yazılara binmez.
      for (const [otherIndex, other] of elements.entries()) {
        if (other === element || other.kind !== "text") continue;
        if (otherIndex > end || (erased.get(other.id) ?? Infinity) < index) continue;
        expect(boxesOverlap(badge, other.box), `${element.id} ↔ ${other.id}`).toBe(false);
      }
    }
  });
});

describe("el yazısı: Caveat yalnız tahtada, yedeği Figtree", () => {
  it("tahtanın kendi yükleyicisi: yerel dosya, önden yüklenmez; kök düzen içe aktarmaz", () => {
    const fonts = read("src/components/board/board-fonts.ts");
    expect(fonts).toContain('from "next/font/local"');
    expect(fonts).not.toContain("next/font/google");
    expect(fonts.match(/preload: false,/g)?.length).toBe(2);
    expect(fonts).toContain("caveat-latin.woff2");
    expect(fonts).toContain("caveat-latin-ext.woff2");
    expect(read("src/app/layout.tsx")).not.toContain("board-fonts");
    for (const file of ["board-player.tsx", "board-notebook.tsx", "board-launcher.tsx"]) {
      expect(read(`src/components/board/${file}`), file).toContain("BOARD_FONT_CLASS");
    }
  });

  it("tahta ilk açılışın değişkenini kullanmaz; el yazısı taklidi yedek yok, yedek Figtree", () => {
    const css = read("src/styles/board.css");
    const exporter = read("src/lib/board/export.ts");
    for (const [name, text] of [
      ["board.css", css],
      ["export.ts", exporter],
    ] as const) {
      expect(text, name).not.toMatch(/Comic Sans|Segoe Print|--font-fr-hand/);
    }
    expect(css).toMatch(/--board-hand: var\(--font-board-hand-l, var\(--font-ui, Figtree\)\)/);
    expect(exporter).toContain('"Figtree, sans-serif"');
  });
});
