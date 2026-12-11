import { buildAsset } from "@/lib/board/assets";
import {
  arrowPath,
  boxesOverlap,
  checkPath,
  circlePath,
  clamp,
  ellipsePath,
  linePath,
  polylinePath,
  rectPath,
  smoothPath,
  type Box,
  type PathSeg,
  type Pt,
} from "@/lib/board/geometry";
import type {
  BoardAsk,
  BoardBeat,
  BoardElement,
  BoardLayoutResult,
  BoardModel,
  BoardPathElement,
  BoardPathPart,
  BoardSpeech,
  BoardTextElement,
} from "@/lib/board/model";
import {
  BOARD_FONT_SIZE,
  BOARD_H,
  BOARD_HEADER_H,
  BOARD_MARGIN,
  BOARD_W,
  type BoardAskStep,
  type BoardColor,
  type BoardScript,
  type BoardSize,
  type BoardStep,
} from "@/lib/board/script";
import { BOARD_MIN_TEXT, GENERAL_BADGE, formulaFontSize } from "@/lib/board/readability";
import { boardCompareKey, boardSayText, boardText, boardWriteText } from "@/lib/board/text";
import { askSpeech } from "@/lib/board/ask-copy";

/**
 * Tahtanın yerleşim doğrulayıcısı (11 Aralık 2026). Deterministik; aynı senaryo her zaman aynı tahtayı verir.
 *
 * - Bütün koordinatlar tahtaya sıkıştırılır; yazı el yazısı genişlik tahminiyle satırlara bölünür.
 * - Çakışan öğe aşağı itilir; tahtanın altına taşan öğeden önce tahta (başlık hariç) silinir ve yazım baştan sürer.
 * - Etiketler şemanın sağ/sol boşluğuna, kılavuz çizgiyle ve birbirine binmeden dağıtılır; etiketlenecek şema ortalanır
 *   ve iki yanda boşluk kalacak kadar daraltılır.
 * - Hedefi bulunamayan etiket/vurgu, kitaplıkta olmayan şema düşer (küçük sorun). Konuşma, çizim ya da soru hiç yoksa
 *   ya da adımların çoğu düştüyse "ağır sorun": senaryo yeniden üretilir (`generate.ts`).
 */

const GAP = 26;
/** Tahtanın alt payı: son satır alt kenara yapışmasın. */
const BOTTOM_LIMIT = BOARD_H - 60;
const CONTENT_TOP = BOARD_HEADER_H + 10;
/** Etiketlenecek şemanın en geniş hâli (iki yanda etiket boşluğu kalsın). */
const LABELED_ASSET_MAX_W = 440;
const ASSET_MAX_W = BOARD_W - BOARD_MARGIN * 2;
const ASSET_DEFAULT_H = 520;
/** Soru tepkileri için ayrılan alan: dört satır. */
const ASK_ROW_H = 74;
const ASK_ROWS = 4;

/** El yazısı (Caveat) karakter genişliği tahmini, yazı boyuna oranla. */
export function charWidth(ch: string): number {
  if (/\s/.test(ch)) return 0.26;
  if (/[iıl.,'’:;!|İ]/.test(ch)) return 0.24;
  if (/[mwMWŞ]/.test(ch)) return 0.68;
  if (/[A-ZÇĞÖÜ]/.test(ch)) return 0.56;
  if (/[0-9]/.test(ch)) return 0.48;
  if (/[=+\-−×÷<>≤≥≠→]/.test(ch)) return 0.5;
  return 0.44;
}

export function textWidth(text: string, size: number): number {
  let width = 0;
  for (const ch of text) width += charWidth(ch);
  return width * size;
}

/** Sözcük sınırında satırlara böler; tek sözcük satıra sığmıyorsa harf harf kırar. */
export function wrapBoardText(text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const push = (word: string) => {
    if (textWidth(word, size) <= maxWidth) return [word];
    const pieces: string[] = [];
    let piece = "";
    for (const ch of word) {
      if (textWidth(piece + ch, size) > maxWidth && piece) {
        pieces.push(piece);
        piece = ch;
      } else piece += ch;
    }
    if (piece) pieces.push(piece);
    return pieces;
  };
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    const pieces = push(word);
    line = pieces.pop() ?? "";
    lines.push(...pieces);
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export const LINE_HEIGHT = 1.18;

type TextSpec = {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  color: BoardColor;
  anchor: "start" | "middle";
  maxWidth: number;
  italic?: boolean;
  general?: boolean;
  role?: BoardTextElement["role"];
};

function textBox(lines: string[], spec: { x: number; y: number; size: number; anchor: string }): Box {
  const width = Math.max(...lines.map((line) => textWidth(line, spec.size)), 1);
  const height = lines.length * spec.size * LINE_HEIGHT;
  const left = spec.anchor === "middle" ? spec.x - width / 2 : spec.x;
  return { x: left, y: spec.y, w: width, h: height };
}

/** Tepki satırları gibi çalışma anında eklenen yazıların da aynı ölçüyle kurulması için dışa açık. */
export function makeTextElement(spec: TextSpec, beat: number, order: number): BoardTextElement {
  const lines = wrapBoardText(spec.text, spec.size, spec.maxWidth);
  const box = textBox(lines, spec);
  return {
    kind: "text",
    id: spec.id,
    beat,
    order,
    cost: Math.max(6, spec.text.length + 4),
    box,
    lines,
    x: spec.x,
    y: spec.y,
    size: spec.size,
    lineHeight: LINE_HEIGHT,
    color: spec.color,
    anchor: spec.anchor,
    ...(spec.italic ? { italic: true } : {}),
    ...(spec.general ? { general: true } : {}),
    ...(spec.role ? { role: spec.role } : {}),
  };
}

export function makePathElement(
  id: string,
  parts: BoardPathPart[],
  box: Box,
  beat: number,
  order: number,
  extra: Partial<Pick<BoardPathElement, "transform" | "general" | "role">> = {},
): BoardPathElement {
  const len = parts.reduce((sum, part) => sum + part.len * (extra.transform?.scale ?? 1), 0);
  return { kind: "path", id, beat, order, cost: Math.max(6, Math.round(len / 28)), box, parts, ...extra };
}

const part = (seg: PathSeg, color: BoardColor, width = 4, extra: Partial<BoardPathPart> = {}): BoardPathPart => ({
  d: seg.d,
  len: seg.len,
  color,
  width,
  ...extra,
});

function sizeOf(size: BoardSize | undefined, fallback: BoardSize = "m"): number {
  return BOARD_FONT_SIZE[size ?? fallback];
}

/** Model koordinatı bozuksa (NaN, sınır dışı) tahtaya sıkıştırılır. */
function cx(value: number | undefined, fallback: number): number {
  return clamp(Number.isFinite(value) ? (value as number) : fallback, BOARD_MARGIN, BOARD_W - BOARD_MARGIN);
}

class Placer {
  /** Tahtada görünen (silinmemiş) öğeler. */
  active: { id: string; box: Box; header: boolean }[] = [];
  flowY = CONTENT_TOP;

  add(id: string, box: Box, header = false) {
    this.active.push({ id, box, header });
    if (!header) this.flowY = Math.max(this.flowY, box.y + box.h + GAP);
  }

  remove(ids: Set<string>) {
    this.active = this.active.filter((item) => !ids.has(item.id));
    this.flowY = Math.max(CONTENT_TOP, ...this.active.filter((item) => !item.header).map((item) => item.box.y + item.box.h + GAP));
  }

  /** İlk çakışmasız y (aşağı iterek). */
  freeY(box: Box): number {
    let y = Math.max(box.y, CONTENT_TOP);
    for (let guard = 0; guard < 40; guard += 1) {
      const test = { ...box, y };
      const hit = this.active.filter((item) => boxesOverlap(test, item.box, 6));
      if (!hit.length) return y;
      y = Math.max(...hit.map((item) => item.box.y + item.box.h)) + 12;
    }
    return y;
  }

  contentIds(): string[] {
    return this.active.filter((item) => !item.header).map((item) => item.id);
  }
}

type AnchorMap = Map<string, Record<string, Pt>>;

function stepId(step: BoardStep, index: number): string {
  const raw = "id" in step && typeof step.id === "string" ? step.id : "";
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return clean || `s${index + 1}`;
}

/** Senaryodaki hangi hedefler etiketleniyor (şema ortalansın, iki yanda boşluk kalsın). */
function labeledTargets(steps: readonly BoardStep[]): Set<string> {
  const out = new Set<string>();
  for (const step of steps) if (step.type === "label") out.add(step.target);
  return out;
}

export function layoutBoard(script: BoardScript): BoardLayoutResult {
  const severe: string[] = [];
  const repaired: string[] = [];
  const elements: BoardElement[] = [];
  const beats: BoardBeat[] = [{ index: 0, kind: "say", say: null, speechId: null }];
  const asks: BoardAsk[] = [];
  const speech: BoardSpeech[] = [];
  const placer = new Placer();
  const anchors: AnchorMap = new Map();
  const byId = new Map<string, BoardElement>();
  const usedIds = new Set<string>();
  const labeled = labeledTargets(script.steps);
  const labelSides = new Map<string, Box[]>();
  let beat = 0;
  let order = 0;
  let drawings = 0;
  let says = 0;
  /** Şemanın kendi yazıları (`layoutDraw` biriktirir; döngüden sonra şemanın arkasına dizilir). */
  const pendingTexts: BoardTextElement[] = [];
  /**
   * Yerleşimde yer kaplamayan yan öğeler (şemanın kendi yazıları, etiketin kılavuz çizgisi): sahibi silinince onlar da
   * silinir. Yoksa taşmada tahta temizlenirken şemanın "x", "y" harfleri ve kılavuz çizgileri yerinde kalıyordu.
   */
  const satellites = new Map<string, string[]>();
  const withSatellites = (ids: string[]) => [...new Set(ids.flatMap((id) => [id, ...(satellites.get(id) ?? [])]))];
  /** Çizimin "Genel bilgi" etiketi: öğe yerleşince kutusu ayrılır (`layoutDraw` biriktirir). */
  const pendingBadges: { element: BoardPathElement; badge: Pt }[] = [];
  /** Modelin verdiği kimlik → tahtadaki kimlik (temizlenmiş, tekil). */
  const alias = new Map<string, string>();
  const resolve = (target: string) => alias.get(target) ?? target;

  const unique = (id: string) => {
    let candidate = id;
    let n = 2;
    while (usedIds.has(candidate)) candidate = `${id}-${n++}`;
    usedIds.add(candidate);
    return candidate;
  };
  const push = (element: BoardElement, header = false) => {
    elements.push(element);
    byId.set(element.id, element);
    if (element.kind !== "erase") placer.add(element.id, element.box, header);
  };
  const newBeat = (kind: BoardBeat["kind"], say: string | null) => {
    beat = beats.length;
    order = 0;
    const speechId = say ? `s${beat}` : null;
    beats.push({ index: beat, kind, say, speechId });
    if (say && speechId) speech.push({ id: speechId, text: say });
  };
  /** Taşma: başlık dışında her şey silinir (silgi öğesi), yazım içerik alanının başından sürer. */
  const clearBoard = (reason: string) => {
    const owned = placer.contentIds();
    if (!owned.length) return;
    const targets = withSatellites(owned);
    const erase: BoardElement = {
      kind: "erase",
      id: unique("erase"),
      beat,
      order: order++,
      cost: 5,
      box: { x: 0, y: CONTENT_TOP, w: BOARD_W, h: BOARD_H - CONTENT_TOP },
      targets,
    };
    elements.push(erase);
    placer.remove(new Set(owned));
    repaired.push(reason);
  };
  /** Kutuyu yerleştirir: çakışmazsa olduğu yerde, çakışırsa aşağı; taşarsa tahta silinip baştan. */
  const settle = (box: Box): Box => {
    let y = placer.freeY(box);
    if (y + box.h > BOTTOM_LIMIT) {
      clearBoard("taşma: tahta silindi");
      y = placer.freeY({ ...box, y: CONTENT_TOP });
    }
    return { ...box, y: Math.min(y, Math.max(CONTENT_TOP, BOTTOM_LIMIT - box.h)) };
  };
  /** Çizim "Genel bilgi" taşıyorsa etiketin satırı çizimin üstünde ayrılır; çizim o kadar aşağıdan başlar. */
  const settleWithBadge = (raw: Box, general: boolean): { box: Box; badge: Pt | null } => {
    if (!general) return { box: settle(raw), badge: null };
    const pad = GENERAL_BADGE.h + 8;
    const slot = settle({ ...raw, h: raw.h + pad });
    const box = { ...raw, x: slot.x, y: slot.y + pad };
    const x = clamp(box.x + box.w - GENERAL_BADGE.w, BOARD_MARGIN, BOARD_W - BOARD_MARGIN - GENERAL_BADGE.w);
    return { box, badge: { x, y: slot.y } };
  };
  /** Etiketin yeri öğeye yazılır ve kutusu ayrılır (başka yazı üstüne binmesin). */
  const placeBadge = (element: BoardTextElement | BoardPathElement, badge: Pt) => {
    element.badge = { x: Math.round(badge.x), y: Math.round(badge.y) };
    placer.add(`${element.id}-badge`, { x: badge.x, y: badge.y, w: GENERAL_BADGE.w, h: GENERAL_BADGE.h }, false);
  };

  // Başlık bandı: sol üstte küçük italik soru, altında büyük başlık ve altını çizen ince çizgi.
  const questionText = boardWriteText(script.question, 120);
  let titleY = 40;
  if (questionText) {
    const q = makeTextElement(
      { id: unique("q"), text: questionText, x: BOARD_MARGIN, y: 36, size: BOARD_FONT_SIZE.s, color: "muted", anchor: "start", maxWidth: BOARD_W - BOARD_MARGIN * 2, italic: true, role: "question" },
      0,
      order++,
    );
    q.lines = q.lines.slice(0, 2);
    q.box = textBox(q.lines, q);
    push(q, true);
    titleY = q.box.y + q.box.h + 18;
  }
  const titleText = boardWriteText(script.title, 40) || "Tahta";
  const title = makeTextElement(
    { id: unique("title"), text: titleText, x: BOARD_MARGIN, y: titleY, size: BOARD_FONT_SIZE.xl, color: "chalk", anchor: "start", maxWidth: BOARD_W - BOARD_MARGIN * 2, role: "title" },
    0,
    order++,
  );
  title.lines = title.lines.slice(0, 2);
  title.box = textBox(title.lines, title);
  push(title, true);
  const underlineY = title.box.y + title.box.h + 8;
  push(
    makePathElement(
      unique("title-line"),
      [part(linePath({ x: BOARD_MARGIN, y: underlineY }, { x: BOARD_MARGIN + Math.min(title.box.w + 30, BOARD_W - 2 * BOARD_MARGIN), y: underlineY }), "indigo", 4)],
      { x: BOARD_MARGIN, y: underlineY - 4, w: title.box.w + 30, h: 8 },
      0,
      order++,
    ),
    true,
  );

  for (const [index, step] of script.steps.entries()) {
    const id = unique(stepId(step, index));
    if ("id" in step && typeof step.id === "string" && step.id) alias.set(step.id, id);
    switch (step.type) {
      case "say": {
        const text = boardSayText(step.text);
        if (!text) break;
        says += 1;
        const current = beats[beat]!;
        if (current.kind === "say" && current.say === null) {
          current.say = text;
          current.speechId = `s${beat}`;
          speech.push({ id: current.speechId, text });
        } else newBeat("say", text);
        break;
      }
      case "write": {
        const text = boardWriteText(step.text);
        if (!text) break;
        const size = sizeOf(step.size);
        const anchor = step.align === "center" ? "middle" : "start";
        // Sol hizalı yazı en az 240 birimlik satır bulsun: sağ kenara dayanmış koordinat sola çekilir.
        const x = anchor === "middle" ? BOARD_W / 2 : Math.min(cx(step.x, BOARD_MARGIN), BOARD_W - BOARD_MARGIN - 240);
        // "Genel bilgi" etiketi yazının sağında: satır ona yer bırakır (ortalı yazıda iki yandan).
        const badgeRoom = step.general ? (GENERAL_BADGE.w + GENERAL_BADGE.gap) * (anchor === "middle" ? 2 : 1) : 0;
        const maxWidth = (anchor === "middle" ? BOARD_W - BOARD_MARGIN * 2 : BOARD_W - BOARD_MARGIN - x) - badgeRoom;
        const draft = makeTextElement(
          { id, text, x, y: Number.isFinite(step.y) ? (step.y as number) : placer.flowY, size, color: step.color ?? "chalk", anchor, maxWidth: Math.max(240, maxWidth), general: step.general },
          beat,
          order,
        );
        const box = settle(draft.box);
        const element = makeTextElement(
          { id, text, x, y: box.y, size, color: step.color ?? "chalk", anchor, maxWidth: Math.max(240, maxWidth), general: step.general },
          beat,
          order++,
        );
        push(element);
        if (step.general) {
          const lineH = element.size * element.lineHeight;
          placeBadge(element, {
            x: Math.min(element.box.x + element.box.w + GENERAL_BADGE.gap, BOARD_W - BOARD_MARGIN - GENERAL_BADGE.w),
            y: element.box.y + Math.max(0, (lineH - GENERAL_BADGE.h) / 2),
          });
        }
        break;
      }
      case "formula": {
        const tex = step.tex.replace(/^\${1,2}|\${1,2}$/g, "").trim();
        if (!tex || tex.includes("$")) {
          repaired.push(`${id}: formül bozuk, düştü`);
          break;
        }
        const size = sizeOf(step.size, "l");
        const font = formulaFontSize(size);
        const plain = boardText(`$${tex}$`);
        const chip = step.general ? GENERAL_BADGE.w + 16 : 0;
        const w = Math.min(BOARD_W - BOARD_MARGIN * 2, Math.max(120, plain.length * font * 0.72 + 60 + chip));
        const h = Math.max(size * 1.7, font * 2.1);
        const x = clamp(Number.isFinite(step.x) ? (step.x as number) : BOARD_MARGIN, BOARD_MARGIN, BOARD_W - BOARD_MARGIN - w);
        const box = settle({ x, y: Number.isFinite(step.y) ? (step.y as number) : placer.flowY, w, h });
        push({ kind: "formula", id, beat, order: order++, cost: 18, box, tex, size, ...(step.general ? { general: true } : {}) });
        drawings += 1;
        break;
      }
      case "draw": {
        const element = layoutDraw(step, id);
        if (element) {
          push(element);
          for (const pending of pendingBadges.splice(0)) if (pending.element === element) placeBadge(element as BoardPathElement, pending.badge);
          drawings += 1;
        }
        break;
      }
      case "label": {
        const placed = layoutLabel(step, id);
        if (!placed) repaired.push(`${id}: etiketin hedefi yok, düştü`);
        break;
      }
      case "highlight": {
        const target = byId.get(resolve(step.target));
        const anchor = step.anchor ? anchors.get(resolve(step.target))?.[step.anchor] : undefined;
        if (!target && !anchor) {
          repaired.push(`${id}: vurgunun hedefi yok, düştü`);
          break;
        }
        const color = step.color ?? "red";
        let seg: PathSeg;
        let box: Box;
        if (anchor) {
          seg = circlePath(anchor.x, anchor.y, 28);
          box = { x: anchor.x - 28, y: anchor.y - 28, w: 56, h: 56 };
        } else {
          const b = target!.box;
          const pad = 10;
          box = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
          seg =
            step.style === "underline"
              ? linePath({ x: b.x, y: b.y + b.h + 4 }, { x: b.x + b.w, y: b.y + b.h + 4 })
              : step.style === "circle"
                ? ellipsePath(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 18, b.h / 2 + 14)
                : rectPath(box.x, box.y, box.w, box.h, 14);
        }
        // Vurgu üst üste binebilir (hedefinin etrafında): yerleşimde yer kaplamaz.
        const element = makePathElement(id, [part(seg, color, 4)], box, beat, order++);
        elements.push(element);
        byId.set(element.id, element);
        break;
      }
      case "strike": {
        const target = byId.get(resolve(step.target));
        if (!target || target.kind === "erase") {
          repaired.push(`${id}: üstü çizilecek öğe yok, düştü`);
          break;
        }
        const b = target.box;
        const element = makePathElement(
          id,
          [part(linePath({ x: b.x - 8, y: b.y + b.h * 0.6 }, { x: b.x + b.w + 8, y: b.y + b.h * 0.42 }), "red", 5)],
          b,
          beat,
          order++,
        );
        elements.push(element);
        byId.set(element.id, element);
        break;
      }
      case "check": {
        const target = step.target ? byId.get(resolve(step.target)) : undefined;
        const b = target?.box;
        const x = b ? Math.min(b.x + b.w + 18, BOARD_W - BOARD_MARGIN - 50) : cx(step.x, BOARD_MARGIN);
        const y = b ? b.y + b.h * 0.75 : Number.isFinite(step.y) ? (step.y as number) : placer.flowY + 40;
        const mark = makePathElement(id, [part(checkPath(x, y, 44), "green", 6)], { x, y: y - 44, w: 44, h: 44 }, beat, order++);
        elements.push(mark);
        byId.set(mark.id, mark);
        const text = step.text ? boardWriteText(step.text) : "";
        if (text) {
          const draft = makeTextElement(
            { id: unique(`${id}-text`), text, x: x + 60, y: y - 44, size: BOARD_FONT_SIZE.m, color: "green", anchor: "start", maxWidth: Math.max(200, BOARD_W - BOARD_MARGIN - x - 60) },
            beat,
            order,
          );
          const box = settle(draft.box);
          const element = makeTextElement(
            { id: draft.id, text, x: box.x, y: box.y, size: BOARD_FONT_SIZE.m, color: "green", anchor: "start", maxWidth: Math.max(200, BOARD_W - BOARD_MARGIN - box.x) },
            beat,
            order++,
          );
          push(element);
        }
        break;
      }
      case "clear_region": {
        let targets: string[];
        if (step.targets?.length) {
          targets = step.targets.map(resolve).filter((target) => placer.active.some((item) => item.id === target && !item.header));
        } else {
          const region = {
            x: Number.isFinite(step.x) ? (step.x as number) : 0,
            y: Math.max(CONTENT_TOP, Number.isFinite(step.y) ? (step.y as number) : CONTENT_TOP),
            w: Number.isFinite(step.w) ? (step.w as number) : BOARD_W,
            h: Number.isFinite(step.h) ? (step.h as number) : BOARD_H,
          };
          targets = placer.active.filter((item) => !item.header && boxesOverlap(region, item.box)).map((item) => item.id);
        }
        if (!targets.length) break;
        // Etiketin kutusu yerleşimde ayrı durur; silinen öğeyle birlikte kalkar (yalnız etiket seçildiyse öğesi silinir).
        targets = [...new Set(targets.map((target) => target.replace(/-badge$/, "")))];
        const owned = targets;
        targets = withSatellites(owned);
        elements.push({ kind: "erase", id, beat, order: order++, cost: 5, box: { x: 0, y: CONTENT_TOP, w: BOARD_W, h: BOARD_H - CONTENT_TOP }, targets });
        placer.remove(new Set([...owned, ...owned.map((target) => `${target}-badge`)]));
        break;
      }
      case "figure": {
        const w = clamp(Number.isFinite(step.w) ? (step.w as number) : BOARD_W - BOARD_MARGIN * 2, 300, BOARD_W - BOARD_MARGIN * 2);
        const h = clamp(Number.isFinite(step.h) ? (step.h as number) : 560, 260, 760);
        const x = clamp(Number.isFinite(step.x) ? (step.x as number) : (BOARD_W - w) / 2, BOARD_MARGIN, BOARD_W - BOARD_MARGIN - w);
        const box = settle({ x, y: Number.isFinite(step.y) ? (step.y as number) : placer.flowY, w, h });
        push({ kind: "figure", id, beat, order: order++, cost: 20, box, documentId: step.documentId ?? null, page: step.page });
        anchors.set(id, figureAnchors(box));
        drawings += 1;
        break;
      }
      case "ask": {
        if (asks.length >= 2) {
          repaired.push(`${id}: üçüncü soru düştü`);
          break;
        }
        const ask = layoutAsk(step, id);
        if (ask) asks.push(ask);
        break;
      }
    }
  }

  function figureAnchors(box: Box): Record<string, Pt> {
    return {
      center: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
      top: { x: box.x + box.w / 2, y: box.y + 30 },
      bottom: { x: box.x + box.w / 2, y: box.y + box.h - 30 },
      left: { x: box.x + 30, y: box.y + box.h / 2 },
      right: { x: box.x + box.w - 30, y: box.y + box.h / 2 },
    };
  }

  function layoutDraw(step: Extract<BoardStep, { type: "draw" }>, id: string): BoardElement | null {
    const color = step.color ?? "chalk";
    if (step.asset) {
      const drawing = buildAsset(step.asset, step.params ?? {});
      if (!drawing) {
        repaired.push(`${id}: kitaplıkta "${step.asset}" yok`);
        if (!step.shape) return null;
      } else {
        const isLabeled = labeled.has(id) || labeled.has(step.id ?? "");
        const maxW = isLabeled ? LABELED_ASSET_MAX_W : ASSET_MAX_W;
        const wantW = clamp(Number.isFinite(step.w) ? (step.w as number) : maxW, 200, maxW);
        const wantH = clamp(Number.isFinite(step.h) ? (step.h as number) : ASSET_DEFAULT_H, 160, 760);
        const scale = Math.min(wantW / drawing.w, wantH / drawing.h);
        const w = drawing.w * scale;
        const h = drawing.h * scale;
        const x = isLabeled ? (BOARD_W - w) / 2 : clamp(Number.isFinite(step.x) ? (step.x as number) : (BOARD_W - w) / 2, BOARD_MARGIN, BOARD_W - BOARD_MARGIN - w);
        const { box, badge } = settleWithBadge({ x, y: Number.isFinite(step.y) ? (step.y as number) : placer.flowY, w, h }, Boolean(step.general));
        const parts = drawing.paths.map((p) => ({
          d: p.d,
          len: p.len,
          color: p.color ?? color,
          width: p.width ?? 4,
          ...(p.fill ? { fill: true } : {}),
          ...(p.fill && p.tint !== undefined ? { tint: p.tint } : {}),
          ...(p.dashed ? { dashed: true } : {}),
        }));
        const element = makePathElement(id, parts, box, beat, order++, {
          transform: { x: box.x, y: box.y, scale },
          ...(step.general ? { general: true } : {}),
        });
        if (badge) pendingBadges.push({ element, badge });
        const abs: Record<string, Pt> = {};
        for (const [name, anchor] of Object.entries(drawing.anchors)) abs[name] = { x: box.x + anchor.x * scale, y: box.y + anchor.y * scale };
        anchors.set(id, abs);
        // Şemanın kendi yazıları (kutu içi adlar, eksen harfleri) şemadan hemen sonra yazılır.
        for (const [n, text] of (drawing.texts ?? []).entries()) {
          // Şemanın kendi yazısı da en küçük tahta yazısının altına inmez (ekranda 11 px kuralı).
          const size = Math.max(text.size * scale, BOARD_MIN_TEXT);
          const tx = box.x + text.x * scale;
          const ty = box.y + text.y * scale - size * 0.82;
          const t = makeTextElement(
            { id: unique(`${id}-t${n + 1}`), text: boardWriteText(text.text, 30), x: tx, y: ty, size, color: text.color ?? "chalk", anchor: text.anchor === "middle" ? "middle" : "start", maxWidth: 9999 },
            beat,
            0,
          );
          pendingTexts.push(t);
          satellites.set(id, [...(satellites.get(id) ?? []), t.id]);
        }
        return element;
      }
    }
    const shape = step.shape ?? "line";
    const pts = (step.points ?? []).map((p) => ({ x: clamp(p.x, 0, BOARD_W), y: clamp(p.y, 0, BOARD_H) }));
    let seg: PathSeg | null = null;
    let box: Box | null = null;
    let shapeBadge: Pt | null = null;
    if (shape === "circle" || shape === "ellipse" || shape === "rect") {
      const r = clamp(Number.isFinite(step.r) ? (step.r as number) : 80, 8, 420);
      const w = clamp(Number.isFinite(step.w) ? (step.w as number) : r * 2, 16, BOARD_W - BOARD_MARGIN * 2);
      const h = clamp(Number.isFinite(step.h) ? (step.h as number) : shape === "circle" ? w : r * 1.4, 16, 900);
      const size = shape === "circle" ? Math.min(w, h) : w;
      const bw = shape === "circle" ? size : w;
      const bh = shape === "circle" ? size : h;
      const x = clamp(Number.isFinite(step.x) ? (step.x as number) - (shape === "rect" ? 0 : bw / 2) : (BOARD_W - bw) / 2, BOARD_MARGIN, BOARD_W - BOARD_MARGIN - bw);
      const slot = settleWithBadge({ x, y: Number.isFinite(step.y) ? (step.y as number) - (shape === "rect" ? 0 : bh / 2) : placer.flowY, w: bw, h: bh }, Boolean(step.general));
      box = slot.box;
      shapeBadge = slot.badge;
      seg =
        shape === "rect"
          ? rectPath(box.x, box.y, box.w, box.h, 14)
          : ellipsePath(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2);
    } else {
      if (pts.length < 2) {
        repaired.push(`${id}: noktası olmayan çizgi düştü`);
        return null;
      }
      const minX = Math.min(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y));
      const raw = { x: minX, y: minY, w: Math.max(4, Math.max(...pts.map((p) => p.x)) - minX), h: Math.max(4, Math.max(...pts.map((p) => p.y)) - minY) };
      const slot = settleWithBadge(raw, Boolean(step.general));
      const placed = slot.box;
      shapeBadge = slot.badge;
      const dy = placed.y - raw.y;
      const shifted = pts.map((p) => ({ x: p.x, y: p.y + dy }));
      box = placed;
      seg =
        shape === "arrow"
          ? arrowPath(shifted[0]!, shifted[shifted.length - 1]!)
          : shape === "curve"
            ? smoothPath(shifted)
            : shape === "polyline"
              ? polylinePath(shifted)
              : linePath(shifted[0]!, shifted[shifted.length - 1]!);
    }
    const element = makePathElement(id, [part(seg, color, 5)], box, beat, order++, step.general ? { general: true } : {});
    if (shapeBadge) pendingBadges.push({ element, badge: shapeBadge });
    anchors.set(id, {
      center: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
      left: { x: box.x, y: box.y + box.h / 2 },
      right: { x: box.x + box.w, y: box.y + box.h / 2 },
      top: { x: box.x + box.w / 2, y: box.y },
      bottom: { x: box.x + box.w / 2, y: box.y + box.h },
    });
    return element;
  }

  function layoutLabel(step: Extract<BoardStep, { type: "label" }>, id: string): boolean {
    const target = byId.get(resolve(step.target));
    const map = anchors.get(resolve(step.target));
    if (!target && !map) return false;
    const text = boardWriteText(step.text, 40);
    if (!text) return false;
    const anchorPt =
      (step.anchor && map?.[step.anchor]) ||
      map?.center ||
      (target ? { x: target.box.x + target.box.w, y: target.box.y + target.box.h / 2 } : null);
    if (!anchorPt || !target) return false;
    const tb = target.box;
    const size = BOARD_FONT_SIZE.s;
    const centerX = tb.x + tb.w / 2;
    let side: "left" | "right" = step.side === "left" || step.side === "right" ? step.side : anchorPt.x < centerX ? "left" : "right";
    const leftRoom = tb.x - 18 - BOARD_MARGIN;
    const rightRoom = BOARD_W - BOARD_MARGIN - (tb.x + tb.w + 18);
    if (side === "left" && leftRoom < 150 && rightRoom >= 150) side = "right";
    if (side === "right" && rightRoom < 150 && leftRoom >= 150) side = "left";
    const room = side === "left" ? leftRoom : rightRoom;
    let element: BoardTextElement;
    let leader: Pt[];
    const key = `${target.id}:${side}`;
    const taken = labelSides.get(key) ?? [];
    if (room >= 150) {
      const lines = wrapBoardText(text, size, room);
      const h = lines.length * size * LINE_HEIGHT;
      const w = Math.max(...lines.map((line) => textWidth(line, size)));
      let y = clamp(anchorPt.y - h / 2, CONTENT_TOP, BOTTOM_LIMIT - h);
      for (let guard = 0; guard < 30; guard += 1) {
        const hit = taken.find((box) => y < box.y + box.h + 10 && box.y < y + h + 10);
        if (!hit) break;
        y = hit.y + hit.h + 10;
      }
      const x = side === "left" ? tb.x - 18 - w : tb.x + tb.w + 18;
      element = makeTextElement({ id, text, x, y, size, color: step.color ?? "chalk", anchor: "start", maxWidth: room, role: "label" }, beat, order + 1);
      element.lines = lines;
      element.box = { x, y, w, h };
      const edge = side === "left" ? x + w + 6 : x - 6;
      const midY = y + Math.min(h, size * LINE_HEIGHT) / 2;
      leader = [{ x: edge, y: midY }, { x: edge + (side === "left" ? 14 : -14), y: midY }, anchorPt];
    } else {
      // Yanlarda yer yok: etiket hedefin altına, ortalı.
      const draft = makeTextElement(
        { id, text, x: BOARD_W / 2, y: tb.y + tb.h + 16, size, color: step.color ?? "chalk", anchor: "middle", maxWidth: BOARD_W - BOARD_MARGIN * 2, role: "label" },
        beat,
        order + 1,
      );
      const box = settle(draft.box);
      element = makeTextElement(
        { id, text, x: BOARD_W / 2, y: box.y, size, color: step.color ?? "chalk", anchor: "middle", maxWidth: BOARD_W - BOARD_MARGIN * 2, role: "label" },
        beat,
        order + 1,
      );
      leader = [{ x: BOARD_W / 2, y: box.y - 4 }, anchorPt];
    }
    taken.push(element.box);
    labelSides.set(key, taken);
    const line = makePathElement(
      unique(`${id}-line`),
      [part(polylinePath(leader), "muted", 2.5)],
      { x: Math.min(...leader.map((p) => p.x)), y: Math.min(...leader.map((p) => p.y)), w: 4, h: 4 },
      beat,
      order,
    );
    order += 2;
    // Kılavuz çizgisi yerleşimde yer kaplamaz; yazı kaplar (yazı silinince çizgisi de silinir).
    elements.push(line);
    byId.set(line.id, line);
    satellites.set(element.id, [line.id]);
    push(element);
    return true;
  }

  function layoutAsk(step: BoardAskStep, id: string): BoardAsk | null {
    const options = step.options.map((option) => boardWriteText(option, 80)) as [string, string, string];
    if (options.some((option) => !option) || new Set(options.map(boardCompareKey)).size < 3) {
      repaired.push(`${id}: şıklar bozuk, soru düştü`);
      return null;
    }
    const question = boardSayText(step.question);
    const correct = step.correct;
    let hint = boardSayText(step.hint);
    if (hintRevealsAnswer(hint, options[correct]!)) {
      repaired.push(`${id}: ipucu cevabı ele veriyordu, çıkarıldı`);
      hint = "";
    }
    const explanation = boardSayText(step.explanation);
    newBeat("ask", `Sıra sende. ${question}`);
    const askBeat = beat;
    beats[askBeat]!.askId = id;
    const needed = ASK_ROW_H * ASK_ROWS;
    if (placer.flowY + needed > BOTTOM_LIMIT) clearBoard("soru alanı için tahta silindi");
    const top = placer.flowY;
    const rows = Array.from({ length: ASK_ROWS }, (_, n) => ({ x: BOARD_MARGIN, y: top + n * ASK_ROW_H }));
    placer.add(`${id}-area`, { x: BOARD_MARGIN, y: top, w: BOARD_W - BOARD_MARGIN * 2, h: needed });
    const speechTexts = askSpeech({ options, correct, hint, explanation });
    const ask: BoardAsk = {
      id,
      beat: askBeat,
      question,
      options,
      correct,
      hint,
      explanation,
      speech: { hint: `${id}-hint`, correct: `${id}-ok`, reveal: `${id}-reveal` },
      slots: { rows, width: BOARD_W - BOARD_MARGIN * 2 },
    };
    if (hint) speech.push({ id: ask.speech.hint, text: speechTexts.hint });
    speech.push({ id: ask.speech.correct, text: speechTexts.correct });
    speech.push({ id: ask.speech.reveal, text: speechTexts.reveal });
    // Sorudan sonraki adımlar yeni bir vuruşta (konuşmasını ilk "say" verir).
    newBeat("say", null);
    return ask;
  }

  // Şema yazıları şemanın arkasından, aynı vuruşta: `layoutDraw` onları biriktirir; burada sıraya yerleştirilir.
  const ordered: BoardElement[] = [];
  for (const element of elements) {
    ordered.push(element);
    if (element.kind === "path" && element.transform) {
      const own = pendingTexts.filter((text) => text.id.startsWith(`${element.id}-t`));
      for (const text of own) {
        text.beat = element.beat;
        text.order = element.order + 0.5;
        ordered.push(text);
      }
    }
  }

  // Boş kalan son vuruş (sorudan sonra hiç adım yoksa) düşer.
  while (beats.length > 1 && beats[beats.length - 1]!.say === null && !ordered.some((el) => el.beat === beats.length - 1)) beats.pop();

  if (says === 0) severe.push("Konuşma (say) adımı yok.");
  if (drawings === 0) severe.push("Tahtada çizim yok (draw, formula ya da figure).");
  if (!asks.length) severe.push("'Sıra sende' sorusu (ask) yok.");
  const totalSteps = script.steps.length;
  const droppedSteps = repaired.filter((note) => note.includes("düştü")).length;
  if (totalSteps > 0 && droppedSteps / totalSteps > 0.3) severe.push("Adımların çoğu yerleşemedi.");

  const model: BoardModel = {
    version: 1,
    title: titleText,
    question: questionText,
    summary: script.summary.map((line) => boardWriteText(line, 140)).filter(Boolean),
    elements: ordered.sort((a, b) => a.beat - b.beat || a.order - b.order),
    beats,
    asks,
    speech,
  };
  return { model, severe, repaired };
}

/** İpucu doğru şıkkı adıyla söylüyorsa cevabı ele verir (iki şık ipucu kuralı). */
export function hintRevealsAnswer(hint: string, correctOption: string): boolean {
  const h = boardCompareKey(hint);
  const c = boardCompareKey(correctOption);
  if (!h || !c) return false;
  if (c.length >= 4 && h.includes(c)) return true;
  return /\b(doğru cevap|cevap şu|doğrusu)\b/u.test(h);
}
