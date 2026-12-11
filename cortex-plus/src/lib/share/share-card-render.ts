"use client";

import { paintShareCard, SYSTEM_SHARE_FONTS, type ShareFonts } from "@/lib/share/paint-share-card";
import { SHARE_SIZES, type ShareCard, type ShareFormat } from "@/lib/share/share-card";

/*
  Paylaşım kartının tarayıcıda üretimi (11 Aralık 2026, L-3). Ağ isteği yok: yazı tipleri ilk açılışın depodaki
  dosyalarıdır (kökte tanımlı `--font-fr-*` değişkenleri), logo sitenin kendi `public/` dosyası.

  Yazı tipleri çizmeden önce yüklenir (`document.fonts.load`); süre dolar ya da yüklenemezse o aile için sistem yazı
  tipi kullanılır: yarım yüklenmiş yazı tipiyle bozuk kart üretilmez.
*/

const FONT_TIMEOUT_MS = 2_500;
const LOGO_SRC = "/logo-mark-trim.png";

function cssFamily(variable: string): string {
  if (typeof document === "undefined") return "";
  const source = document.body ?? document.documentElement;
  return getComputedStyle(source).getPropertyValue(variable).trim();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

async function readyFamily(family: string, descriptor: string, sample: string, fallback: string): Promise<string> {
  if (!family || typeof document === "undefined" || !document.fonts) return fallback;
  const font = `${descriptor} ${family}`;
  await withTimeout(document.fonts.load(font, sample), FONT_TIMEOUT_MS);
  try {
    return document.fonts.check(font, sample) ? `${family}, ${fallback}` : fallback;
  } catch {
    return fallback;
  }
}

let fontsPromise: Promise<ShareFonts> | null = null;

/** Kartın üç yazı tipi; hazır olmayan aile yerine sistem yazı tipi. Sonuç sayfa ömrünce saklanır. */
export function loadShareFonts(): Promise<ShareFonts> {
  if (!fontsPromise) {
    const sample = "Cortex Plus 0123456789 Şİığüöç";
    fontsPromise = Promise.all([
      readyFamily(cssFamily("--font-fr-sans"), "700 64px", sample, SYSTEM_SHARE_FONTS.sans),
      readyFamily(cssFamily("--font-fr-mono"), "500 32px", sample, SYSTEM_SHARE_FONTS.mono),
      readyFamily(cssFamily("--font-fr-serif"), "italic 500 64px", "üst üste. Oldu.", SYSTEM_SHARE_FONTS.serif),
    ]).then(([sans, mono, serif]) => ({ sans, mono, serif }));
  }
  return fontsPromise;
}

let logoPromise: Promise<HTMLImageElement | null> | null = null;

/** Kurdele logo; yüklenemezse null (kart yalnız yazıyla çizilir). */
export function loadShareLogo(): Promise<HTMLImageElement | null> {
  if (!logoPromise) {
    logoPromise = new Promise((resolve) => {
      if (typeof Image === "undefined") return resolve(null);
      const image = new Image();
      image.decoding = "async";
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = LOGO_SRC;
    });
  }
  return logoPromise;
}

export type RenderedCard = { canvas: HTMLCanvasElement };

/** Kartı tam ölçüsünde çizer. Tuval kurulamazsa null. */
export async function renderShareCard(input: {
  card: ShareCard;
  format: ShareFormat;
  qrData: string;
  name: string | null;
}): Promise<RenderedCard | null> {
  if (typeof document === "undefined") return null;
  const [fonts, logo] = await Promise.all([loadShareFonts(), loadShareLogo()]);
  const { width, height } = SHARE_SIZES[input.format];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paintShareCard(ctx, { ...input, fonts, logo });
  return { canvas };
}

/** Tuvali PNG'ye çevirir. */
export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch {
      resolve(null);
    }
  });
}
