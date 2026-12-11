import { CHAIN_ASSET } from "@/lib/board/assets/flow";
import { TURKEY_MAP_ASSET } from "@/lib/board/assets/maps";
import { PLANE_ASSET } from "@/lib/board/assets/math";
import { CIRCUIT_ASSET, FORCE_ASSET } from "@/lib/board/assets/physics";
import { ATOM_ASSET, CELL_ASSET, LEAF_ASSET } from "@/lib/board/assets/science";
import type { AssetAudience, AssetDrawing, BoardAsset } from "@/lib/board/assets/types";

export type { AssetAudience, AssetDrawing, BoardAsset } from "@/lib/board/assets/types";

/** Şema kitaplığı (11 Aralık 2026). Yeni şema: dosyasını yaz, buraya ekle; istemdeki liste kendiliğinden genişler. */
export const BOARD_ASSETS: readonly BoardAsset[] = [
  CELL_ASSET,
  ATOM_ASSET,
  LEAF_ASSET,
  FORCE_ASSET,
  CIRCUIT_ASSET,
  PLANE_ASSET,
  CHAIN_ASSET,
  TURKEY_MAP_ASSET,
];

const BY_ID = new Map(BOARD_ASSETS.map((asset) => [asset.id, asset] as const));

export function boardAsset(id: string | null | undefined): BoardAsset | null {
  return id ? (BY_ID.get(id.trim().toLowerCase()) ?? null) : null;
}

/** Şemayı parametreleriyle kurar; parametre bozuksa varsayılanlarla. */
export function buildAsset(id: string, params: Record<string, unknown> = {}): AssetDrawing | null {
  const asset = boardAsset(id);
  if (!asset) return null;
  try {
    return asset.build(params);
  } catch {
    return asset.build({});
  }
}

/** Modelin istemindeki kitaplık listesi; sekmeye göre süzülebilir (verilmezse hepsi). */
export function assetCatalog(audience?: AssetAudience): string {
  return BOARD_ASSETS.filter((asset) => !audience || asset.audiences.includes(audience))
    .map((asset) => `- ${asset.id} (${asset.title}): ${asset.paramsDoc}`)
    .join("\n");
}
