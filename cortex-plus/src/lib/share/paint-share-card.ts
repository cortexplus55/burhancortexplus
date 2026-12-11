import { qrMatrix } from "@/lib/utils/qr-svg";
import {
  SHARE_FOOTER_TITLE,
  SHARE_SIZES,
  shareFooterLine,
  type ShareCard,
  type ShareFormat,
} from "@/lib/share/share-card";

/*
  Paylaşım kartının çizimi (11 Aralık 2026, L-3; onaylı görünüm): nötr siyah zemin, ortanın altında büyük bulanık
  kurdele ışığı, sol üstte kurdele logo + "Cortex Plus", ortada içerik, altta solda "Sen de başla" ve mono satır,
  sağda beyaz köşeli kutuda davet QR'ı. Yalnız 2B bağlam API'sini kullanır (testte sahte bağlamla sınanır); ağ yok.

  Bulanık ışık `filter: blur()` ile değil üst üste binen yumuşak radyal lekelerle: iPhone'un web görünümü tuval
  süzgecini desteklemiyor, sonuç her cihazda aynı olsun.
*/

export const SHARE_RIBBON = ["#FFA45C", "#F0508A", "#8B5CF6", "#3B82F6", "#22D3EE"] as const;
const BG = "#050506";
const TEXT = "#FFFFFF";
const MUTED = "#9A9AA4";
const SOFT = "#C9C9D1";
const MARGIN = 72;

export type ShareFonts = { sans: string; mono: string; serif: string };

/** Yazı tipi yüklenemezse çizimin kullandığı sistem aileleri (bozuk kart üretilmez). */
export const SYSTEM_SHARE_FONTS: ShareFonts = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  serif: 'Georgia, "Times New Roman", serif',
};

type Ctx = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "globalAlpha"
  | "fillRect"
  | "fillText"
  | "measureText"
  | "createLinearGradient"
  | "createRadialGradient"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "arcTo"
  | "closePath"
  | "fill"
  | "save"
  | "restore"
  | "drawImage"
>;

export type PaintInput = {
  card: ShareCard;
  format: ShareFormat;
  fonts: ShareFonts;
  /** QR'ın adresi (davet bağlantısı). */
  qrData: string;
  /** Kurdele logo (yüklenemediyse null: yalnız yazı). */
  logo: (CanvasImageSource & { width: number; height: number }) | null;
  /** Gösterilecek ad (öğrenci açtıysa); null ise ad yok. */
  name: string | null;
};

function ribbonGradient(ctx: Ctx, x0: number, x1: number) {
  const gradient = ctx.createLinearGradient(x0, 0, x1, 0);
  SHARE_RIBBON.forEach((color, index) => gradient.addColorStop(index / (SHARE_RIBBON.length - 1), color));
  return gradient;
}

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function hexAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Ortanın altında kurdele renklerinde yumuşak ışık (lekeler hafif bir dalga boyunca). */
function paintLight(ctx: Ctx, width: number, height: number) {
  const centerY = height * 0.64;
  const radius = width * 0.46;
  SHARE_RIBBON.forEach((color, index) => {
    const t = index / (SHARE_RIBBON.length - 1);
    const x = -width * 0.08 + t * width * 1.16;
    const y = centerY + Math.sin(t * Math.PI * 1.6) * height * 0.05;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, hexAlpha(color, 0.42));
    glow.addColorStop(0.45, hexAlpha(color, 0.16));
    glow.addColorStop(1, hexAlpha(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  });
  // Altta yazı ve QR okunur kalsın: zemin rengine yumuşak geçiş.
  const fade = ctx.createLinearGradient(0, height * 0.72, 0, height);
  fade.addColorStop(0, hexAlpha(BG, 0));
  fade.addColorStop(0.55, hexAlpha(BG, 0.82));
  fade.addColorStop(1, hexAlpha(BG, 0.96));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
}

/** Satırları en geniş ölçüye göre böler (en çok `maxLines`; fazlası "…"). */
export function wrapLines(ctx: Pick<Ctx, "measureText">, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  const used = lines.join(" ").split(/\s+/).length;
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1]!;
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.split(" ").slice(0, -1).join(" ");
    lines[lines.length - 1] = `${last || lines[lines.length - 1]!}…`;
  }
  return lines;
}

/** Yazıyı bir genişliğe sığacak en büyük punto (en küçük `min`). */
function fitSize(ctx: Ctx, font: (size: number) => string, text: string, start: number, min: number, maxWidth: number): number {
  let size = start;
  while (size > min) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 4;
  }
  return min;
}

export function paintShareCard(ctx: Ctx, input: PaintInput): void {
  const { card, format, fonts, qrData, logo, name } = input;
  const { width, height } = SHARE_SIZES[format];
  const story = format === "story";
  const inner = width - MARGIN * 2;

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);
  paintLight(ctx, width, height);

  // Üst satır: kurdele logo + "Cortex Plus"; açıksa sağda ilk ad.
  const headerY = story ? 120 : 96;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  let brandX = MARGIN;
  if (logo && logo.width > 0 && logo.height > 0) {
    const logoH = 64;
    const logoW = (logo.width / logo.height) * logoH;
    ctx.drawImage(logo, MARGIN, headerY - logoH / 2, logoW, logoH);
    brandX = MARGIN + logoW + 20;
  }
  ctx.fillStyle = TEXT;
  ctx.font = `700 42px ${fonts.sans}`;
  ctx.fillText("Cortex Plus", brandX, headerY);
  if (name) {
    ctx.textAlign = "right";
    ctx.fillStyle = MUTED;
    ctx.font = `600 34px ${fonts.sans}`;
    ctx.fillText(name, width - MARGIN, headerY);
    ctx.textAlign = "left";
  }

  // Alt bölge: "Sen de başla", mono satır ve QR kutusu.
  const qrBox = story ? 248 : 220;
  const qrX = width - MARGIN - qrBox;
  const qrY = height - MARGIN - qrBox;
  ctx.fillStyle = TEXT;
  roundedRect(ctx, qrX, qrY, qrBox, qrBox, 28);
  ctx.fill();
  const matrix = qrMatrix(qrData, "M");
  const quiet = 2;
  const cell = Math.floor((qrBox - 24) / (matrix.size + quiet * 2));
  const drawn = cell * (matrix.size + quiet * 2);
  const qrLeft = qrX + Math.round((qrBox - drawn) / 2) + cell * quiet;
  const qrTop = qrY + Math.round((qrBox - drawn) / 2) + cell * quiet;
  ctx.fillStyle = BG;
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (matrix.isDark(row, col)) ctx.fillRect(qrLeft + col * cell, qrTop + row * cell, cell, cell);
    }
  }
  const footerLeftW = qrX - MARGIN - 32;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = TEXT;
  const startSize = fitSize(ctx, (size) => `700 ${size}px ${fonts.sans}`, SHARE_FOOTER_TITLE, story ? 60 : 54, 36, footerLeftW);
  ctx.font = `700 ${startSize}px ${fonts.sans}`;
  ctx.fillText(SHARE_FOOTER_TITLE, MARGIN, qrY + qrBox * 0.52);
  ctx.fillStyle = MUTED;
  const monoSize = fitSize(ctx, (size) => `500 ${size}px ${fonts.mono}`, shareFooterLine(), 28, 18, footerLeftW);
  ctx.font = `500 ${monoSize}px ${fonts.mono}`;
  ctx.fillText(shareFooterLine(), MARGIN, qrY + qrBox * 0.52 + monoSize * 2);

  // İçerik: başlık ile alt bölge arasında, optik ortanın biraz üstünde.
  const top = headerY + 80;
  const bottom = qrY - (story ? 80 : 48);
  const bigStart = story ? 360 : 260;
  const kickerSize = story ? 34 : 30;
  const titleSize = story ? 84 : 66;
  const bodySize = story ? 42 : 36;

  ctx.textBaseline = "alphabetic";
  const leadFont = (size: number) => `700 ${size}px ${fonts.sans}`;
  const bigFont = (size: number) => `700 ${size}px ${fonts.sans}`;
  const leadText = card.lead?.text ?? "";
  const leadStart = story ? 96 : 80;
  ctx.font = leadFont(leadStart);
  const leadW = leadText ? ctx.measureText(leadText).width + 28 : 0;
  const bigSize = fitSize(ctx, bigFont, card.big, bigStart, 120, inner - leadW);
  ctx.font = bigFont(bigSize);
  const bigW = ctx.measureText(card.big).width;

  ctx.font = `400 ${bodySize}px ${fonts.sans}`;
  const bodyLines = card.body ? wrapLines(ctx, card.body, inner, 3) : [];
  const kickerH = card.kicker ? kickerSize * 1.9 : 0;
  const bigH = bigSize * 0.86;
  const titleH = card.title ? titleSize * 1.35 : 0;
  const bodyH = bodyLines.length ? 24 + bodyLines.length * bodySize * 1.36 : 0;
  const blockH = kickerH + bigH + titleH + bodyH;
  let y = Math.max(top, top + (bottom - top - blockH) * 0.42);

  if (card.kicker) {
    ctx.fillStyle = MUTED;
    ctx.font = `500 ${fitSize(ctx, (size) => `500 ${size}px ${fonts.mono}`, card.kicker, kickerSize, 20, inner)}px ${fonts.mono}`;
    ctx.fillText(card.kicker, MARGIN, y + kickerSize);
    y += kickerH;
  }

  y += bigH;
  let bigX = MARGIN;
  if (card.lead) {
    ctx.fillStyle = card.lead.tone === "white" ? TEXT : MUTED;
    ctx.font = leadFont(leadStart);
    ctx.fillText(card.lead.text, MARGIN, y);
    bigX = MARGIN + leadW;
  }
  ctx.fillStyle = ribbonGradient(ctx, bigX, bigX + Math.max(bigW, 1));
  ctx.font = bigFont(bigSize);
  ctx.fillText(card.big, bigX, y);

  if (card.title) {
    y += titleH;
    let x = MARGIN;
    for (const part of card.title) {
      ctx.fillStyle = TEXT;
      ctx.font = part.italic ? `italic 500 ${Math.round(titleSize * 1.09)}px ${fonts.serif}` : `700 ${titleSize}px ${fonts.sans}`;
      ctx.fillText(part.text, x, y);
      x += ctx.measureText(part.text).width;
    }
  }

  if (bodyLines.length) {
    y += 24;
    ctx.fillStyle = SOFT;
    ctx.font = `400 ${bodySize}px ${fonts.sans}`;
    for (const line of bodyLines) {
      y += bodySize * 1.36;
      ctx.fillText(line, MARGIN, y);
    }
  }
  ctx.restore();
}
