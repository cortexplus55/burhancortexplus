import { polylinePath, smoothPath, type PathSeg, type Pt } from "@/lib/board/geometry";
import type { AssetDrawing, AssetPath, BoardAsset } from "@/lib/board/assets/types";

const seg = (part: PathSeg, extra: Omit<AssetPath, "d" | "len"> = {}): AssetPath => ({ d: part.d, len: part.len, ...extra });

/*
  Türkiye'nin ana hatları (şematik): kıyı ve sınır yaklaşık 70 noktayla (boylam, enlem). Ölçekli harita değil, tahtada
  bölge ve iklim tiplerini konumlandırmaya yeten çizim. Marmara Denizi ayrı kesikli şekil.
*/
const OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [26.04, 40.74], [26.35, 41.25], [26.6, 41.6], [26.55, 41.85], [27.3, 42.05], [28.0, 41.98], [28.6, 41.5], [29.1, 41.25],
  [29.9, 41.15], [30.8, 41.1], [31.5, 41.3], [32.3, 41.75], [33.3, 42.0], [34.2, 41.98], [35.1, 42.03], [35.6, 41.7],
  [36.3, 41.3], [37.0, 41.2], [37.9, 41.05], [38.9, 40.95], [39.7, 41.0], [40.5, 41.05], [41.5, 41.5], [42.5, 41.45],
  [43.5, 41.1], [43.45, 40.55], [43.75, 40.2], [44.6, 39.9], [44.8, 39.65], [44.4, 39.4], [44.2, 38.9], [44.4, 38.4],
  [44.3, 37.95], [44.75, 37.2], [44.2, 37.25], [42.8, 37.35], [42.2, 37.3], [41.2, 37.08], [40.2, 36.85], [39.2, 36.66],
  [38.2, 36.85], [37.1, 36.65], [36.6, 36.85], [36.5, 36.2], [36.2, 35.85], [35.8, 35.95], [35.9, 36.3], [36.2, 36.6],
  [35.8, 36.75], [35.3, 36.6], [34.7, 36.8], [34.1, 36.3], [33.6, 36.15], [32.8, 36.05], [32.3, 36.4], [31.9, 36.6],
  [31.2, 36.8], [30.7, 36.88], [30.55, 36.5], [30.4, 36.2], [29.6, 36.2], [29.1, 36.65], [28.6, 36.75], [28.2, 36.65],
  [27.6, 36.7], [27.4, 37.05], [27.3, 37.4], [27.2, 37.85], [26.6, 38.2], [26.75, 38.45], [26.8, 38.9], [26.65, 39.3],
  [26.2, 39.5], [26.1, 39.95], [26.4, 40.15], [26.15, 40.1], [26.2, 40.4], [26.6, 40.62],
];

const MARMARA: ReadonlyArray<readonly [number, number]> = [
  [26.8, 40.5], [27.6, 40.95], [28.6, 40.98], [29.3, 40.8], [29.0, 40.45], [28.0, 40.38], [27.2, 40.42], [26.8, 40.5],
];

const W = 480;
const H = 214;
const project = ([lon, lat]: readonly [number, number]): Pt => ({ x: ((lon - 25.6) / 19.4) * W, y: ((42.3 - lat) / 6.7) * H });

export const TURKEY_MAP_ASSET: BoardAsset = {
  id: "turkey_map",
  title: "Türkiye haritası (ana hatlar)",
  audiences: ["lise", "yks-lgs", "akademik"],
  paramsDoc:
    "params {climate?: boolean (iklim kuşaklarını kesikli çizgiyle ayırır)}; anchors: karadeniz, marmara, ege, akdeniz, " +
    "ic_anadolu, dogu_anadolu, guneydogu (bölgelerin içindeki noktalar)",
  build(params) {
    const paths: AssetPath[] = [seg(polylinePath(OUTLINE.map(project), true), { width: 4 })];
    paths.push(seg(polylinePath(MARMARA.map(project), true), { width: 2.5, color: "cyan", dashed: true }));
    if (params.climate === true) {
      // Karadeniz kuşağı: kıyıya paralel dar şerit.
      paths.push(seg(smoothPath([[30.2, 40.7], [33.5, 41.25], [37.5, 40.55], [41.2, 40.75]].map((p) => project(p as [number, number]))), { color: "green", width: 3, dashed: true }));
      // Akdeniz kuşağı: Ege ve Akdeniz kıyısı.
      paths.push(seg(smoothPath([[27.6, 39.3], [28.7, 38.0], [30.4, 37.45], [33.0, 37.0], [36.3, 37.25]].map((p) => project(p as [number, number]))), { color: "indigo", width: 3, dashed: true }));
    }
    const at = (lon: number, lat: number, label: string) => ({ ...project([lon, lat]), label });
    const anchors: AssetDrawing["anchors"] = {
      karadeniz: at(35.8, 41.45, "Karadeniz"),
      marmara: at(28.1, 40.7, "Marmara"),
      ege: at(27.6, 38.5, "Ege"),
      akdeniz: at(31.6, 37.0, "Akdeniz"),
      ic_anadolu: at(33.3, 39.2, "İç Anadolu"),
      dogu_anadolu: at(41.5, 39.4, "Doğu Anadolu"),
      guneydogu: at(39.6, 37.35, "Güneydoğu Anadolu"),
    };
    return { w: W, h: H, paths, anchors };
  },
};
