import type { BoardColor } from "@/lib/board/script";

/**
 * Tahtanın şema kitaplığı (11 Aralık 2026): sık konular için elle çizilmiş, parametreli şemalar. Model önce buradan
 * seçer (`draw` adımında `asset` + `params`); yoksa ilkel şekillerle çizer. Her şema kendi yerel koordinatında
 * (`w` × `h`) yol listesi ve adlandırılmış bağlantı noktaları (`anchors`) döndürür; yerleşim onu adımın kutusuna
 * oranı koruyarak ölçekler. Etiket ve vurgu adımları bağlantı noktasına bağlanır ("nucleus" → çekirdek).
 *
 * Kitaplık ders sekmelerine (lise, yks-lgs, universite, akademik) göre etiketlidir; yeni şema eklemek: bir `BoardAsset`
 * yaz, `assets/index.ts` listesine koy. Saf dosya.
 */

/** Ana sayfanın dört hedef kitle sekmesiyle aynı adlar (`?hedef=`). */
export type AssetAudience = "lise" | "yks-lgs" | "universite" | "akademik";

export type AssetPath = {
  d: string;
  len: number;
  color?: BoardColor;
  /** Çizgi kalınlığı (yerel birim; varsayılan 4). */
  width?: number;
  /** Kapalı küçük şekil çizgi bitince dolar (elektron, ribozom). */
  fill?: boolean;
  /** Dolgunun saydamlığı (0–1; varsayılan 1). Büyük gövde yarı saydam dolar (hücre zarının içi). */
  tint?: number;
  dashed?: boolean;
};

export type AssetText = {
  text: string;
  x: number;
  y: number;
  /** Yerel birimde yazı boyu. */
  size: number;
  color?: BoardColor;
  anchor?: "start" | "middle" | "end";
};

export type AssetAnchor = { x: number; y: number; label: string };

export type AssetDrawing = {
  w: number;
  h: number;
  paths: AssetPath[];
  texts?: AssetText[];
  anchors: Record<string, AssetAnchor>;
};

export type BoardAsset = {
  id: string;
  title: string;
  audiences: readonly AssetAudience[];
  /** Modelin istemindeki kısa tarif: parametreler ve bağlantı noktaları. */
  paramsDoc: string;
  build: (params: Record<string, unknown>) => AssetDrawing;
};

export function readStringList(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value)) return null;
  const list = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, max);
  return list.length ? list : null;
}

export function readNumber(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) return null;
  return Math.min(max, Math.max(min, parsed));
}
