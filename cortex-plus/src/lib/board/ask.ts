import { checkPath, linePath } from "@/lib/board/geometry";
import { makePathElement, makeTextElement } from "@/lib/board/layout";
import type { BoardAsk, BoardElement, BoardModel } from "@/lib/board/model";
import { BOARD_FONT_SIZE, BOARD_W } from "@/lib/board/script";
import { ASK_COPY, askSpeech } from "@/lib/board/ask-copy";

/**
 * "Sıra sende" tepkisi (11 Aralık 2026). Cortex Plus farkı: yanlışta cevap hemen söylenmez.
 *
 *   - Doğru cevap → seçenek tahtaya yeşil yazılır, yanına ✓; açıklama söylenir; ders sürer.
 *   - İlk yanlış → seçenek yazılır ve kırmızıyla üstü çizilir; altına ipucu (en güçlü iki şıkkın farkı, doğruyu
 *     söylemeden) indigo yazılır (kehribar yalnız seri, Plus ve başarı); ikinci hak verilir.
 *   - İkinci yanlış → o seçenek de çizilir; doğrusu yeşil + ✓ yazılır ve açıklanır; ders sürer.
 *
 * Saf: tepki öğeleri sorunun yerleşimde ayrılan satırlarına (`ask.slots`) kurulur.
 */

export type AskOutcomeKind = "correct" | "hint" | "reveal";

export type AskOutcome = {
  kind: AskOutcomeKind;
  /** `retry`: soru yeniden açılır (ikinci hak); `continue`: ders sürer. */
  resume: "retry" | "continue";
  say: string;
  speechId: string;
  elements: BoardElement[];
};

export function findAsk(model: BoardModel, askId: string): BoardAsk | null {
  return model.asks.find((ask) => ask.id === askId) ?? null;
}

const SIZE = BOARD_FONT_SIZE.m;

function optionLine(ask: BoardAsk, choice: number, row: number, color: "chalk" | "green" | "red", id: string, order: number): BoardElement[] {
  const slot = ask.slots.rows[row]!;
  const text = makeTextElement(
    { id, text: ask.options[choice] ?? "", x: slot.x + 12, y: slot.y, size: SIZE, color, anchor: "start", maxWidth: ask.slots.width - 90, role: "answer" },
    ask.beat,
    order,
  );
  text.lines = text.lines.slice(0, 1);
  return [text];
}

function strikeOver(element: BoardElement, id: string, order: number): BoardElement {
  const b = element.box;
  return makePathElement(id, [{ ...linePath({ x: b.x - 8, y: b.y + b.h * 0.6 }, { x: b.x + b.w + 8, y: b.y + b.h * 0.42 }), color: "red", width: 5 }], b, element.beat, order);
}

function checkAfter(element: BoardElement, id: string, order: number): BoardElement {
  const b = element.box;
  const x = Math.min(b.x + b.w + 20, BOARD_W - 90);
  const y = b.y + b.h * 0.8;
  return makePathElement(id, [{ ...checkPath(x, y, 44), color: "green", width: 6 }], { x, y: y - 44, w: 44, h: 44 }, element.beat, order);
}

/**
 * Bir cevabın tepkisi. `picks` bu soruda önceki seçimleri de taşır (en çok iki): ikinci seçimde ilk yanlış tahtada
 * çizili durur, tepki yalnız yeni satırları ekler.
 */
export function askReaction(ask: BoardAsk, picks: readonly number[]): AskOutcome {
  const attempt = picks.length;
  const choice = picks[picks.length - 1] ?? -1;
  const right = choice === ask.correct;
  const texts = askSpeech(ask);
  const base = `${ask.id}-r${attempt}`;
  if (attempt <= 1) {
    if (right) {
      const [line] = optionLine(ask, choice, 0, "green", `${base}-pick`, 0);
      return { kind: "correct", resume: "continue", say: texts.correct, speechId: ask.speech.correct, elements: [line!, checkAfter(line!, `${base}-ok`, 1)] };
    }
    const [line] = optionLine(ask, choice, 0, "chalk", `${base}-pick`, 0);
    const elements: BoardElement[] = [line!, strikeOver(line!, `${base}-x`, 1)];
    if (ask.hint) {
      const slot = ask.slots.rows[1]!;
      elements.push(
        makeTextElement(
          {
            id: `${base}-hint`,
            text: `${ASK_COPY.hintLead} ${ask.hint}`,
            x: slot.x + 12,
            y: slot.y,
            size: BOARD_FONT_SIZE.s,
            color: "indigo",
            anchor: "start",
            maxWidth: ask.slots.width - 24,
            role: "hint",
          },
          ask.beat,
          2,
        ),
      );
    }
    return { kind: "hint", resume: "retry", say: texts.hint, speechId: ask.speech.hint, elements };
  }
  if (right) {
    const [line] = optionLine(ask, choice, 2, "green", `${base}-pick`, 0);
    return { kind: "correct", resume: "continue", say: texts.correct, speechId: ask.speech.correct, elements: [line!, checkAfter(line!, `${base}-ok`, 1)] };
  }
  const [wrong] = optionLine(ask, choice, 2, "chalk", `${base}-pick`, 0);
  const [answer] = optionLine(ask, ask.correct, 3, "green", `${base}-answer`, 2);
  return {
    kind: "reveal",
    resume: "continue",
    say: texts.reveal,
    speechId: ask.speech.reveal,
    elements: [wrong!, strikeOver(wrong!, `${base}-x`, 1), answer!, checkAfter(answer!, `${base}-ok`, 3)],
  };
}

/** Seçilebilir şıklar: ikinci hakta ilk yanlış kapanır. */
export function askOpenOptions(ask: BoardAsk, picks: readonly number[]): boolean[] {
  return ask.options.map((_, index) => !picks.includes(index));
}
