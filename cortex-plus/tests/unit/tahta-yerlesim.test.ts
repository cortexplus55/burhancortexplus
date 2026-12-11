import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { BOARD_ASSETS, buildAsset } from "@/lib/board/assets";
import { boxesOverlap } from "@/lib/board/geometry";
import { hintRevealsAnswer, layoutBoard, textWidth, wrapBoardText } from "@/lib/board/layout";
import type { BoardElement, BoardModel } from "@/lib/board/model";
import { BOARD_SAMPLE_IDS, boardSampleModel, boardSampleScript } from "@/lib/board/samples";
import { BOARD_H, BOARD_W, parseBoardScript, type BoardScript } from "@/lib/board/script";
import { boardText, hasRawMarkup } from "@/lib/board/text";

/*
  "Tahtada anlat" (11 Aralık 2026): senaryo şeması, yerleşim doğrulayıcısı ve şema kitaplığı. Beş örnek konu (hücre,
  Newton'un 2. yasası, fotosentez, türev, Türkiye iklim tipleri) ağır sorunsuz yerleşir; hiçbir öğe tahtadan taşmaz,
  aynı anda görünen yazılar birbirine binmez, ekranda ham "_", "^", "$", ters bölü kalmaz.
*/

const BOARD_ASSET_FILES = ["flow", "maps", "math", "physics", "science"].map((name) => `src/lib/board/assets/${name}.ts`);

/** Bir anda görünen öğeler: silgi hedefleri, silgiden sonra görünmez. */
function visibleAtEnd(model: BoardModel): BoardElement[] {
  const erased = new Set(model.elements.flatMap((el) => (el.kind === "erase" ? el.targets : [])));
  return model.elements.filter((el) => el.kind !== "erase" && !erased.has(el.id));
}

function allTexts(model: BoardModel): string[] {
  const out: string[] = [model.title, model.question, ...model.summary, ...model.beats.flatMap((b) => (b.say ? [b.say] : []))];
  for (const el of model.elements) if (el.kind === "text") out.push(...el.lines);
  for (const ask of model.asks) out.push(ask.question, ask.hint, ask.explanation, ...ask.options);
  for (const line of model.speech) out.push(line.text);
  return out;
}

describe("örnek tahtalar", () => {
  for (const id of BOARD_SAMPLE_IDS) {
    it(`${id}: ağır sorunsuz yerleşir, taşmaz, yazılar binmez`, () => {
      const result = layoutBoard(boardSampleScript(id));
      expect(result.severe, id).toEqual([]);
      const model = result.model;
      expect(model.asks).toHaveLength(1);
      expect(model.beats.length).toBeGreaterThan(3);
      for (const el of model.elements) {
        if (el.kind === "erase") continue;
        expect(el.box.x, `${id}:${el.id} x`).toBeGreaterThanOrEqual(0);
        expect(el.box.y, `${id}:${el.id} y`).toBeGreaterThanOrEqual(0);
        expect(el.box.x + el.box.w, `${id}:${el.id} sağ`).toBeLessThanOrEqual(BOARD_W + 1);
        expect(el.box.y + el.box.h, `${id}:${el.id} alt`).toBeLessThanOrEqual(BOARD_H + 1);
      }
      const texts = visibleAtEnd(model).filter((el) => el.kind === "text" || el.kind === "formula");
      for (let i = 0; i < texts.length; i += 1) {
        for (let j = i + 1; j < texts.length; j += 1) {
          expect(boxesOverlap(texts[i]!.box, texts[j]!.box), `${id}: ${texts[i]!.id} ↔ ${texts[j]!.id}`).toBe(false);
        }
      }
      for (const text of allTexts(model)) expect(hasRawMarkup(text), `${id}: ${text}`).toBe(false);
    });
  }

  it("silgi sahibinin yan öğelerini de siler (şemanın yazıları, etiketin kılavuz çizgisi)", () => {
    for (const id of BOARD_SAMPLE_IDS) {
      const model = boardSampleModel(id);
      const visible = new Set(visibleAtEnd(model).map((el) => el.id));
      for (const el of model.elements) {
        if (!visible.has(el.id)) continue;
        const asset = /^(.+)-t\d+$/.exec(el.id);
        if (asset && model.elements.some((owner) => owner.id === asset[1] && owner.kind === "path")) {
          expect(visible.has(asset[1]!), `${id}: ${el.id} sahibi silindi ama yazısı duruyor`).toBe(true);
        }
        const leader = /^(.+)-line$/.exec(el.id);
        if (leader && leader[1] !== "title" && model.elements.some((owner) => owner.id === leader[1] && owner.kind === "text")) {
          expect(visible.has(leader[1]!), `${id}: ${el.id} etiketi silindi ama çizgisi duruyor`).toBe(true);
        }
      }
    }
  });

  it("etiketler kılavuz çizgisiyle şemaya bağlanır; etiketli şema ortalanır", () => {
    const model = boardSampleModel("hucre");
    const cell = model.elements.find((el) => el.id === "cell")!;
    expect(cell.kind).toBe("path");
    expect(Math.abs(cell.box.x + cell.box.w / 2 - BOARD_W / 2)).toBeLessThan(2);
    expect(cell.box.w).toBeLessThanOrEqual(440.5);
    for (const id of ["lbl-nucleus", "lbl-mito", "lbl-golgi"]) {
      expect(model.elements.some((el) => el.id === id && el.kind === "text"), id).toBe(true);
      expect(model.elements.some((el) => el.id === `${id}-line` && el.kind === "path"), `${id}-line`).toBe(true);
    }
  });

  it("başlık bandı: soru küçük italik, başlık büyük, altı çizili", () => {
    const model = boardSampleModel("newton");
    const q = model.elements.find((el) => el.kind === "text" && el.role === "question");
    const title = model.elements.find((el) => el.kind === "text" && el.role === "title");
    expect(q && q.kind === "text" && q.italic).toBe(true);
    expect(title && title.kind === "text" && title.size).toBeGreaterThan(q && q.kind === "text" ? q.size : 0);
    expect(model.elements.some((el) => el.id === "title-line")).toBe(true);
  });

  it("vuruşlar konuşmaya göre bölünür; soru kendi vuruşunda", () => {
    const model = boardSampleModel("fotosentez");
    const ask = model.asks[0]!;
    expect(model.beats[ask.beat]!.kind).toBe("ask");
    expect(model.beats[ask.beat]!.say).toMatch(/^Sıra sende\./);
    expect(model.speech.map((s) => s.id)).toEqual(expect.arrayContaining([ask.speech.hint, ask.speech.correct, ask.speech.reveal]));
  });
});

describe("yerleşim doğrulayıcısı", () => {
  const base = (steps: unknown[]): BoardScript => parseBoardScript({ title: "Deneme", steps }, "Soru?").script!;

  it("çakışan yazıyı aşağı iter", () => {
    const model = layoutBoard(
      base([
        { type: "say", text: "Bir." },
        { type: "write", id: "a", text: "Birinci satır", x: 60, y: 400 },
        { type: "write", id: "b", text: "İkinci satır", x: 60, y: 400 },
        { type: "draw", shape: "circle", x: 500, y: 900, r: 60 },
        { type: "ask", question: "Hangisi?", options: ["A", "B", "C"], correct: 1, hint: "Fark.", explanation: "Çünkü." },
      ]),
    ).model;
    const a = model.elements.find((el) => el.id === "a")!;
    const b = model.elements.find((el) => el.id === "b")!;
    expect(boxesOverlap(a.box, b.box)).toBe(false);
    expect(b.box.y).toBeGreaterThan(a.box.y);
  });

  it("ekran dışı koordinatı tahtaya sıkıştırır; taşınca tahtayı silip baştan yazar", () => {
    const steps: unknown[] = [{ type: "say", text: "Başlayalım." }, { type: "write", id: "dis", text: "Dışarıda", x: 5000, y: -300 }];
    for (let i = 0; i < 22; i += 1) steps.push({ type: "write", id: `w${i}`, text: `Uzun bir satır numara ${i}`, size: "l" });
    steps.push({ type: "draw", shape: "rect", x: 100, y: 100, w: 200, h: 100 });
    steps.push({ type: "ask", question: "?", options: ["Bir", "İki", "Üç"], correct: 0, hint: "Bak.", explanation: "Tamam." });
    const result = layoutBoard(base(steps));
    const dis = result.model.elements.find((el) => el.id === "dis")!;
    expect(dis.box.x + dis.box.w).toBeLessThanOrEqual(BOARD_W);
    expect(dis.box.y).toBeGreaterThanOrEqual(0);
    expect(result.model.elements.some((el) => el.kind === "erase")).toBe(true);
    expect(result.repaired.join(" ")).toMatch(/taşma/);
    for (const el of result.model.elements) if (el.kind !== "erase") expect(el.box.y + el.box.h).toBeLessThanOrEqual(BOARD_H);
  });

  it("hedefi olmayan etiket düşer; kitaplıkta olmayan şema düşer; konuşma/çizim/soru yoksa ağır sorun", () => {
    const result = layoutBoard(base([{ type: "label", target: "yok", text: "Hayalet" }, { type: "draw", asset: "uzay-gemisi" }]));
    expect(result.repaired.join(" ")).toMatch(/etiketin hedefi yok/);
    expect(result.repaired.join(" ")).toMatch(/uzay-gemisi/);
    expect(result.severe).toEqual(expect.arrayContaining(["Konuşma (say) adımı yok.", "'Sıra sende' sorusu (ask) yok."]));
  });

  it("ipucu doğru şıkkı söylerse çıkarılır", () => {
    expect(hintRevealsAnswer("Golgi cisimciği paketler.", "Golgi cisimciği")).toBe(true);
    expect(hintRevealsAnswer("Üretmek ile paketlemeyi ayır.", "Golgi cisimciği")).toBe(false);
    const result = layoutBoard(
      base([
        { type: "say", text: "Bak." },
        { type: "draw", shape: "line", points: [{ x: 100, y: 400 }, { x: 600, y: 400 }] },
        { type: "ask", question: "Hangisi?", options: ["Golgi cisimciği", "Ribozom", "Çekirdek"], correct: 0, hint: "Doğru cevap Golgi cisimciği.", explanation: "Golgi paketler." },
      ]),
    );
    expect(result.model.asks[0]!.hint).toBe("");
    expect(result.repaired.join(" ")).toMatch(/ipucu/);
  });

  it("tanınmayan adım tek tek düşer; senaryo ayakta kalır", () => {
    const parsed = parseBoardScript({ title: "T", steps: [{ type: "say", text: "Merhaba" }, { type: "dans", x: 1 }, { foo: 1 }] }, "S");
    expect(parsed.script?.steps).toHaveLength(1);
    expect(parsed.dropped).toBe(2);
    expect(parseBoardScript({ steps: [] }, "S").script).toBeNull();
  });
});

describe("metin süzgeci ve el yazısı ölçüsü", () => {
  it("ham TeX ve Markdown ekrana düşmez", () => {
    for (const raw of ["$x^2 + y^2$", "v_0 = 5", "**kalın** ==vurgu==", "\\frac{a}{b}", "H_2O ve CO_2", "F_{net} = m \\cdot a"]) {
      const text = boardText(raw);
      expect(hasRawMarkup(text), `${raw} → ${text}`).toBe(false);
      expect(text.length).toBeGreaterThan(0);
    }
  });

  it("küme ayracı kalır; yalnız LaTeX grup ayracı silinir", () => {
    expect(boardText("A = {1, 2, 3}")).toBe("A = {1, 2, 3}");
    expect(boardText("$A = \\{1, 2, 3\\}$")).toBe("A = {1, 2, 3}");
    expect(boardText("{a, b} kümesi")).toBe("{a, b} kümesi");
    expect(boardText("$\\text{hız}$ = {x | x > 0}")).toBe("hız = {x | x > 0}");
    expect(boardText("\\{x\\}")).toBe("{x}");
    expect(boardText("\\textbf{önemli} kural")).toBe("önemli kural");
    expect(boardText("\\foo{a}{b} sonra {c}")).toBe("ab sonra {c}");
    expect(boardText("x^{2} + v_{0}")).not.toMatch(/[{}]/);
    expect(boardText("$\\frac{a}{b}$")).toBe("a/b");
  });

  it("kehribar tahtada yok: model \"amber\" yazarsa indigo olur; kod ve stil kehribar tonu taşımaz", () => {
    const parsed = parseBoardScript(
      {
        title: "Deneme",
        steps: [
          { type: "write", text: "İpucu satırı", color: "amber" },
          { type: "write", text: "Bilinmeyen renk", color: "mor" },
          { type: "say", text: "Bak şimdi." },
        ],
      },
      "Soru?",
    );
    const writes = parsed.script!.steps.filter((step) => step.type === "write");
    expect(writes.map((step) => (step.type === "write" ? step.color : null))).toEqual(["indigo", "chalk"]);
    const files = [
      "src/styles/board.css",
      "src/lib/board/paint.ts",
      "src/lib/board/ask.ts",
      "src/lib/board/samples.ts",
      ...BOARD_ASSET_FILES,
    ];
    for (const file of files) expect(readFileSync(file, "utf8"), file).not.toMatch(/amber|#fbbf24|#f59e0b/i);
  });

  it("satıra bölme genişliği aşmaz", () => {
    const lines = wrapBoardText("Endoplazmik retikulum proteinleri taşır ve Golgi'ye iletir", 34, 200);
    for (const line of lines) expect(textWidth(line, 34)).toBeLessThanOrEqual(200 + 1);
    expect(lines.length).toBeGreaterThan(1);
  });

  it("kitaplıktaki her şema varsayılanlarla ve bozuk parametreyle kurulur", () => {
    for (const asset of BOARD_ASSETS) {
      const drawing = buildAsset(asset.id, {})!;
      expect(drawing.paths.length, asset.id).toBeGreaterThan(0);
      expect(Object.keys(drawing.anchors).length, asset.id).toBeGreaterThan(0);
      for (const path of drawing.paths) expect(path.d, asset.id).not.toMatch(/NaN|undefined/);
      const broken = buildAsset(asset.id, { shells: "x", forces: 3, items: 5, plot: {}, tangentAt: "a", parts: null })!;
      for (const path of broken.paths) expect(path.d, asset.id).not.toMatch(/NaN|undefined/);
    }
  });
});
