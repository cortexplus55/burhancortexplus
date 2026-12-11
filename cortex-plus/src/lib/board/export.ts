"use client";

import { loadShareFonts, loadShareLogo, canvasToPng } from "@/lib/share/share-card-render";
import { shareCardImage } from "@/lib/share/share-image";
import type { BoardElement, BoardModel } from "@/lib/board/model";
import { paintBoard, paintBoardStory, STORY_SIZE, type BoardFonts } from "@/lib/board/paint";
import { BOARD_H, BOARD_W } from "@/lib/board/script";

/**
 * Tahta notunun PNG'si ve hikâye kartı, tarayıcıda (11 Aralık 2026). Ağ isteği yok: yazı tipleri ilk açılışın depodaki
 * dosyaları, logo sitenin kendi dosyası. Paylaşım L-3'ün yolundan (`shareCardImage`): uygulamada telefonun paylaşım
 * ekranı, web'de paylaşım ya da indirme.
 */

const HAND_TIMEOUT_MS = 2_500;
const PNG_SCALE = 1.5;

/** El yazısı tahtanın kendi değişkeninden (`--board-hand`: Caveat, yedeği Figtree); tahta yoksa Figtree. */
async function handFamily(): Promise<string> {
  if (typeof document === "undefined" || !document.fonts) return "sans-serif";
  const ui = getComputedStyle(document.body ?? document.documentElement).getPropertyValue("--font-ui").trim();
  const fallback = ui ? `${ui}, sans-serif` : "Figtree, sans-serif";
  const board = document.querySelector(".cx-board");
  const family = board ? getComputedStyle(board).getPropertyValue("--board-hand").trim() : "";
  if (!family) return fallback;
  try {
    await Promise.race([document.fonts.load(`600 44px ${family}`, "Hücre ĞğİıŞş"), new Promise((resolve) => setTimeout(resolve, HAND_TIMEOUT_MS))]);
    return document.fonts.check(`600 44px ${family}`, "Hücre ĞğİıŞş") ? `${family}, ${fallback}` : fallback;
  } catch {
    return fallback;
  }
}

async function fonts(): Promise<BoardFonts> {
  const [hand, share] = await Promise.all([handFamily(), loadShareFonts()]);
  return { hand, sans: share.sans, mono: share.mono };
}

function canvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ctx = element.getContext("2d");
  return ctx ? { canvas: element, ctx } : null;
}

export async function exportBoardImage(
  kind: "png" | "story",
  model: BoardModel,
  extras: readonly BoardElement[],
  inviteUrl = "https://cortexplus.app",
): Promise<"shared" | "downloaded" | "cancelled" | "link" | "unavailable"> {
  const loaded = await fonts();
  let blob: Blob | null = null;
  if (kind === "png") {
    const target = canvas(Math.round(BOARD_W * PNG_SCALE), Math.round(BOARD_H * PNG_SCALE));
    if (!target) return "unavailable";
    target.ctx.scale(PNG_SCALE, PNG_SCALE);
    paintBoard(target.ctx, model, { fonts: loaded, extras });
    blob = await canvasToPng(target.canvas);
  } else {
    const target = canvas(STORY_SIZE.width, STORY_SIZE.height);
    if (!target) return "unavailable";
    paintBoardStory(target.ctx, model, { fonts: loaded, logo: await loadShareLogo(), extras });
    blob = await canvasToPng(target.canvas);
  }
  if (!blob) return "unavailable";
  return shareCardImage(blob, {
    fileName: kind === "png" ? "cortex-plus-tahta-notu.png" : "cortex-plus-tahta-hikaye.png",
    caption: `${model.title} · Cortex Plus ile tahtada öğrendim`,
    inviteUrl,
  });
}
