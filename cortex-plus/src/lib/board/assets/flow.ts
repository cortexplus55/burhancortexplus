import { arrowPath, rectPath, type PathSeg } from "@/lib/board/geometry";
import { readStringList, type AssetDrawing, type AssetPath, type AssetText, type BoardAsset } from "@/lib/board/assets/types";
import { boardWriteText } from "@/lib/board/text";

const seg = (part: PathSeg, extra: Omit<AssetPath, "d" | "len"> = {}): AssetPath => ({ d: part.d, len: part.len, ...extra });

const DEFAULT_CHAIN = ["Ot", "Çekirge", "Kurbağa", "Yılan"];

/**
 * Akış / zincir: kutular ve aralarında oklar (besin zinciri, süreç basamakları, neden-sonuç). Dikey tahtada yukarıdan
 * aşağı akar; kutunun yazısı el yazısıyla kutunun içinde.
 */
export const CHAIN_ASSET: BoardAsset = {
  id: "chain",
  title: "Zincir / akış",
  audiences: ["lise", "yks-lgs", "universite", "akademik"],
  paramsDoc:
    "params {items: string[] (2–5 kısa ad, sırayla; ör. besin zinciri ya da süreç basamakları)}; anchors: item1…item5 (kutular), " +
    "arrow1…arrow4 (aralarındaki oklar)",
  build(params) {
    const items = (readStringList(params.items, 5) ?? DEFAULT_CHAIN).map((item) => boardWriteText(item, 22));
    const list = items.length >= 2 ? items : DEFAULT_CHAIN;
    const boxW = 300;
    const boxH = 78;
    const gap = 62;
    const w = 340;
    const h = list.length * boxH + (list.length - 1) * gap + 8;
    const paths: AssetPath[] = [];
    const texts: AssetText[] = [];
    const anchors: AssetDrawing["anchors"] = {};
    list.forEach((item, index) => {
      const y = 4 + index * (boxH + gap);
      paths.push(seg(rectPath(20, y, boxW, boxH, 22), { width: 4, color: index === 0 ? "green" : "chalk" }));
      texts.push({ text: item, x: 20 + boxW / 2, y: y + boxH / 2 + 12, size: 36, anchor: "middle" });
      anchors[`item${index + 1}`] = { x: 20 + boxW, y: y + boxH / 2, label: item };
      if (index < list.length - 1) {
        const from = { x: 20 + boxW / 2, y: y + boxH + 6 };
        const to = { x: 20 + boxW / 2, y: y + boxH + gap - 8 };
        paths.push(seg(arrowPath(from, to, 14), { color: "amber", width: 4 }));
        anchors[`arrow${index + 1}`] = { x: 20 + boxW / 2 + 8, y: (from.y + to.y) / 2, label: "Enerji akışı" };
      }
    });
    return { w, h, paths, texts, anchors };
  },
};
