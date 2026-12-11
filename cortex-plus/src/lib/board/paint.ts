import type { BoardElement, BoardModel } from "@/lib/board/model";
import { BOARD_H, BOARD_W, type BoardColor } from "@/lib/board/script";
import { GENERAL_BADGE, formulaFontSize } from "@/lib/board/readability";
import { boardText } from "@/lib/board/text";
import { SHARE_RIBBON } from "@/lib/share/paint-share-card";

/**
 * Tahtanın tuvale çizimi (11 Aralık 2026): "Tahta notu" PNG'si ve Instagram hikâye kartı. Çizici SVG'yi raster'a
 * çevirmez (yazı tipi SVG görüntüsünde yüklenmez); aynı yerleşimden (`BoardModel`) tuvalde baştan çizer: yazı el
 * yazısıyla (`fillText`), yol `Path2D` ile, formül okunur Unicode ile. Saf: tuval bağlamı dışarıdan verilir (test).
 */

export const BOARD_INK: Record<BoardColor, string> = {
  chalk: "#f7f1e8",
  muted: "#b9ada0",
  indigo: "#a5b4fc",
  red: "#f87171",
  green: "#34d399",
  cyan: "#22d3ee",
};

export const BOARD_PAINT_BG = "#0b0907";

export type BoardFonts = { hand: string; sans: string; mono: string };

type Ctx = Pick<
  CanvasRenderingContext2D,
  | "fillRect"
  | "fillText"
  | "beginPath"
  | "arc"
  | "fill"
  | "stroke"
  | "save"
  | "restore"
  | "translate"
  | "scale"
  | "setLineDash"
  | "measureText"
  | "drawImage"
  | "roundRect"
  | "moveTo"
  | "lineTo"
> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"];
  strokeStyle: CanvasRenderingContext2D["strokeStyle"];
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
};

/** `Path2D` yoksa (test ortamı) yol çizilmez; yazılar yine çizilir. */
type PathFactory = (d: string) => Path2D | null;

function defaultPath(d: string): Path2D | null {
  return typeof Path2D === "function" ? new Path2D(d) : null;
}

/** Görünen öğeler: silgi hedefleri düşer (tahtanın son hâli). */
export function finalElements(model: BoardModel, extras: readonly BoardElement[] = []): BoardElement[] {
  const erased = new Set(model.elements.flatMap((el) => (el.kind === "erase" ? el.targets : [])));
  return [...model.elements, ...extras].filter((el) => el.kind !== "erase" && !erased.has(el.id));
}

/** Tahtayı (0,0)–(1000,1400) alanına çizer; çağıran ölçek ve konumu `translate/scale` ile verir. */
export function paintBoard(ctx: Ctx, model: BoardModel, options: { fonts: BoardFonts; extras?: readonly BoardElement[]; path?: PathFactory }) {
  const makePath = options.path ?? defaultPath;
  ctx.fillStyle = BOARD_PAINT_BG;
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);
  ctx.fillStyle = "rgba(247, 241, 232, 0.07)";
  for (let y = 11; y < BOARD_H; y += 22) {
    for (let x = 11; x < BOARD_W; x += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const element of finalElements(model, options.extras)) {
    if (element.kind === "text") {
      ctx.fillStyle = BOARD_INK[element.color];
      ctx.font = `${element.italic ? "italic " : ""}600 ${element.size}px ${options.fonts.hand}`;
      ctx.textAlign = element.anchor === "middle" ? "center" : "left";
      ctx.textBaseline = "alphabetic";
      element.lines.forEach((line, index) => {
        ctx.fillText(line, element.x, element.y + element.size * 0.9 + index * element.size * element.lineHeight);
      });
      if (element.general) paintGeneral(ctx, element.badge ?? { x: element.box.x + element.box.w + GENERAL_BADGE.gap, y: element.box.y }, options.fonts);
    } else if (element.kind === "path") {
      ctx.save();
      if (element.transform) {
        ctx.translate(element.transform.x, element.transform.y);
        ctx.scale(element.transform.scale, element.transform.scale);
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const part of element.parts) {
        const path = makePath(part.d);
        if (!path) continue;
        ctx.strokeStyle = BOARD_INK[part.color];
        ctx.lineWidth = part.width * 1.2;
        ctx.setLineDash(part.dashed ? [14, 10] : []);
        ctx.stroke(path);
        if (part.fill) {
          ctx.fillStyle = BOARD_INK[part.color];
          ctx.globalAlpha = part.tint ?? 1;
          ctx.fill(path);
          ctx.globalAlpha = 1;
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    } else if (element.kind === "formula") {
      const text = boardText(`$${element.tex}$`);
      ctx.save();
      ctx.fillStyle = "rgba(99, 102, 241, 0.16)";
      ctx.strokeStyle = "rgba(99, 102, 241, 0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(element.box.x, element.box.y, element.box.w, element.box.h, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = BOARD_INK.chalk;
      ctx.font = `500 ${formulaFontSize(element.size)}px ${options.fonts.sans}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, element.box.x + 18, element.box.y + element.box.h / 2, element.box.w - 36);
      ctx.restore();
    } else if (element.kind === "figure") {
      ctx.save();
      ctx.fillStyle = "#15110d";
      ctx.beginPath();
      ctx.roundRect(element.box.x, element.box.y, element.box.w, element.box.h, 24);
      ctx.fill();
      ctx.fillStyle = BOARD_INK.muted;
      ctx.font = `500 24px ${options.fonts.mono}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(`Belgedeki şema — Sayfa ${element.page}`, element.box.x + 22, element.box.y + 16);
      ctx.restore();
    }
  }
}

function paintGeneral(ctx: Ctx, at: { x: number; y: number }, fonts: BoardFonts) {
  const left = Math.min(at.x, BOARD_W - GENERAL_BADGE.w - 8);
  ctx.save();
  ctx.fillStyle = "#1e1813";
  ctx.beginPath();
  ctx.roundRect(left, at.y, GENERAL_BADGE.w, GENERAL_BADGE.h, GENERAL_BADGE.h / 2);
  ctx.fill();
  ctx.fillStyle = BOARD_INK.muted;
  ctx.font = `500 ${GENERAL_BADGE.font}px ${fonts.sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(GENERAL_BADGE.label, left + GENERAL_BADGE.w / 2, at.y + GENERAL_BADGE.h / 2);
  ctx.restore();
}

export const STORY_SIZE = { width: 1080, height: 1920 } as const;

/**
 * Instagram hikâye kartı (1080×1920): üstte büyük logo ve "Cortex Plus", ortada tahtanın son hâli, altta öğrencinin
 * sorusu ve adres. Logo yüklenemezse yalnız yazı.
 */
export function paintBoardStory(
  ctx: Ctx,
  model: BoardModel,
  options: { fonts: BoardFonts; logo: CanvasImageSource | null; extras?: readonly BoardElement[]; path?: PathFactory },
) {
  const { width, height } = STORY_SIZE;
  ctx.fillStyle = BOARD_PAINT_BG;
  ctx.fillRect(0, 0, width, height);
  // Logonun şeridi: üstte ince renk bandı.
  const band = width / SHARE_RIBBON.length;
  SHARE_RIBBON.forEach((color, index) => {
    ctx.fillStyle = color;
    ctx.fillRect(index * band, 0, band + 1, 10);
  });
  const logoSize = 132;
  const top = 96;
  if (options.logo) ctx.drawImage(options.logo, 72, top, logoSize, logoSize);
  ctx.fillStyle = BOARD_INK.chalk;
  ctx.font = `700 76px ${options.fonts.sans}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Cortex Plus", options.logo ? 72 + logoSize + 32 : 72, top + logoSize / 2);
  ctx.fillStyle = BOARD_INK.muted;
  ctx.font = `500 30px ${options.fonts.mono}`;
  ctx.fillText("TAHTADA ANLAT", 72, top + logoSize + 58);

  const boardTop = top + logoSize + 110;
  const boardHeight = height - boardTop - 260;
  const scale = Math.min((width - 80) / BOARD_W, boardHeight / BOARD_H);
  const boardLeft = (width - BOARD_W * scale) / 2;
  ctx.save();
  ctx.translate(boardLeft, boardTop);
  ctx.scale(scale, scale);
  paintBoard(ctx, model, { fonts: options.fonts, extras: options.extras, path: options.path });
  ctx.restore();

  ctx.fillStyle = BOARD_INK.chalk;
  ctx.font = `600 44px ${options.fonts.hand}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(model.question || model.title, width / 2, height - 150, width - 120);
  ctx.fillStyle = BOARD_INK.muted;
  ctx.font = `500 30px ${options.fonts.mono}`;
  ctx.fillText("CORTEXPLUS.APP", width / 2, height - 90);
}
