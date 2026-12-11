import { arrowPath, circlePath, ellipsePath, linePath, rectPath, smoothPath, wavyPath, type PathSeg } from "@/lib/board/geometry";
import { readNumber, type AssetDrawing, type AssetPath, type BoardAsset } from "@/lib/board/assets/types";
import type { BoardColor } from "@/lib/board/script";

const seg = (part: PathSeg, extra: Omit<AssetPath, "d" | "len"> = {}): AssetPath => ({ d: part.d, len: part.len, ...extra });

/** Hücre: hayvan ya da bitki hücresi; organeller ayrı ayrı çizilir, her birinin bağlantı noktası var. */
export const CELL_ASSET: BoardAsset = {
  id: "cell",
  title: "Hücre",
  audiences: ["lise", "yks-lgs", "universite"],
  paramsDoc:
    'params {type:"animal"|"plant"}; anchors: membrane (hücre zarı), wall (yalnız bitki: hücre duvarı), nucleus (çekirdek), ' +
    "nucleolus (çekirdekçik), mitochondria (mitokondri), golgi (Golgi cisimciği), er (endoplazmik retikulum), " +
    "ribosome (ribozom), vacuole (koful), chloroplast (yalnız bitki: kloroplast), cytoplasm (sitoplazma)",
  build(params) {
    const plant = params.type === "plant";
    const w = 460;
    const h = 360;
    const paths: AssetPath[] = [];
    if (plant) {
      paths.push(seg(rectPath(26, 26, 408, 308, 28), { color: "green", width: 2, fill: true, tint: 0.22 }));
      paths.push(seg(rectPath(8, 8, 444, 344, 36), { width: 6 }));
      paths.push(seg(rectPath(26, 26, 408, 308, 28)));
    } else {
      // Sitoplazma: zarın içi yarı saydam dolar, zar tebeşirle üstten çizilir.
      paths.push(seg(ellipsePath(230, 180, 212, 162), { color: "red", width: 2, fill: true, tint: 0.3 }));
      paths.push(seg(ellipsePath(230, 180, 212, 162), { width: 5 }));
    }
    paths.push(seg(circlePath(200, 172, 62), { color: "indigo", width: 5, fill: true, tint: 0.22 }));
    paths.push(seg(circlePath(200, 172, 50), { color: "indigo", width: 2, dashed: true }));
    paths.push(seg(circlePath(212, 166, 18), { color: "indigo", fill: true }));
    // Mitokondri: dış kabuk + iç kıvrımlar.
    paths.push(seg(ellipsePath(338, 108, 48, 22), { color: "red", width: 4 }));
    paths.push(seg(wavyPath({ x: 300, y: 108 }, { x: 376, y: 108 }, 4, 9), { color: "red", width: 3 }));
    // Golgi: üç kavisli kese.
    for (let i = 0; i < 3; i += 1) {
      const y = 232 + i * 16;
      paths.push(seg(smoothPath([{ x: 296, y }, { x: 336, y: y + 10 }, { x: 376, y }]), { color: "indigo", width: 3.5 }));
    }
    // Endoplazmik retikulum: çekirdeği saran dalgalı çizgiler.
    paths.push(seg(wavyPath({ x: 104, y: 236 }, { x: 176, y: 268 }, 4, 8), { color: "green", width: 3.5 }));
    paths.push(seg(wavyPath({ x: 96, y: 258 }, { x: 168, y: 292 }, 4, 8), { color: "green", width: 3.5 }));
    // Ribozom noktaları (ER üstünde).
    for (const [x, y] of [
      [112, 226],
      [138, 242],
      [160, 254],
      [252, 262],
      [270, 92],
    ] as const) {
      paths.push(seg(circlePath(x, y, 4), { fill: true, width: 2 }));
    }
    paths.push(seg(plant ? ellipsePath(110, 104, 62, 42) : ellipsePath(112, 108, 34, 24), { color: "cyan", fill: true, tint: 0.35 }));
    // Kesecikler: zarın yakınında küçük dolu daireler.
    for (const [x, y] of [
      [300, 46],
      [392, 168],
      [150, 318],
    ] as const) {
      paths.push(seg(circlePath(x, y, 9), { color: "cyan", fill: true, width: 2 }));
    }
    if (plant) {
      paths.push(seg(ellipsePath(344, 300, 34, 16), { color: "green" }));
      paths.push(seg(ellipsePath(392, 210, 30, 14), { color: "green" }));
    }
    const anchors: AssetDrawing["anchors"] = {
      membrane: plant ? { x: 26, y: 180, label: "Hücre zarı" } : { x: 18, y: 180, label: "Hücre zarı" },
      nucleus: { x: 150, y: 150, label: "Çekirdek" },
      nucleolus: { x: 212, y: 166, label: "Çekirdekçik" },
      mitochondria: { x: 380, y: 102, label: "Mitokondri" },
      golgi: { x: 376, y: 244, label: "Golgi cisimciği" },
      er: { x: 120, y: 262, label: "Endoplazmik retikulum" },
      ribosome: { x: 252, y: 262, label: "Ribozom" },
      vacuole: plant ? { x: 70, y: 104, label: "Koful" } : { x: 96, y: 108, label: "Koful" },
      cytoplasm: { x: 300, y: 172, label: "Sitoplazma" },
    };
    if (plant) {
      anchors.wall = { x: 8, y: 300, label: "Hücre duvarı" };
      anchors.chloroplast = { x: 378, y: 300, label: "Kloroplast" };
    }
    return { w, h, paths, anchors };
  },
};

/** Atom (Bohr modeli): katman başına elektron sayısı parametredir. */
export const ATOM_ASSET: BoardAsset = {
  id: "atom",
  title: "Atom modeli",
  audiences: ["lise", "yks-lgs"],
  paramsDoc:
    "params {shells:number[] (katman başına elektron, en çok 4 katman; ör. [2,8,1]), symbol?: string}; anchors: nucleus " +
    "(çekirdek), shell1…shell4 (katmanlar), electron (en dış katmandaki ilk elektron)",
  build(params) {
    const raw = Array.isArray(params.shells) ? params.shells : [2, 8, 1];
    const shells = raw
      .map((value) => readNumber(value, 0, 32))
      .filter((value): value is number => value !== null && value > 0)
      .slice(0, 4)
      .map(Math.round);
    const list = shells.length ? shells : [2, 8, 1];
    const outer = 60 + (list.length - 1) * 46;
    const size = outer * 2 + 40;
    const c = size / 2;
    const paths: AssetPath[] = [seg(circlePath(c, c, 34), { color: "red", width: 5 })];
    const anchors: AssetDrawing["anchors"] = { nucleus: { x: c, y: c, label: "Çekirdek" } };
    list.forEach((count, index) => {
      const radius = 60 + index * 46;
      paths.push(seg(circlePath(c, c, radius), { color: "muted", width: 2.5, dashed: true }));
      anchors[`shell${index + 1}`] = { x: c + radius * Math.cos(-Math.PI / 4), y: c + radius * Math.sin(-Math.PI / 4), label: `${index + 1}. katman` };
      for (let e = 0; e < count; e += 1) {
        const angle = -Math.PI / 2 + (2 * Math.PI * e) / count;
        const x = c + radius * Math.cos(angle);
        const y = c + radius * Math.sin(angle);
        paths.push(seg(circlePath(x, y, 7), { color: "cyan", fill: true, width: 2 }));
        if (index === list.length - 1 && e === 0) anchors.electron = { x, y, label: "Elektron" };
      }
    });
    const symbol = typeof params.symbol === "string" ? params.symbol.trim().slice(0, 3) : "";
    return {
      w: size,
      h: size,
      paths,
      texts: symbol ? [{ text: symbol, x: c, y: c + 12, size: 34, color: "chalk", anchor: "middle" }] : [],
      anchors,
    };
  },
};

/** Fotosentez: güneş, yaprak, giren ve çıkan maddelerin okları. */
export const LEAF_ASSET: BoardAsset = {
  id: "leaf",
  title: "Yaprak ve fotosentez",
  audiences: ["lise", "yks-lgs"],
  paramsDoc:
    "params {sun?: boolean (varsayılan true), arrows?: boolean (varsayılan true)}; anchors: sun (güneş ışığı), leaf (yaprak), " +
    "chloroplast (kloroplast), co2 (giren karbondioksit oku), water (giren su oku), o2 (çıkan oksijen oku), glucose (üretilen besin)",
  build(params) {
    const sun = params.sun !== false;
    const arrows = params.arrows !== false;
    const w = 460;
    const h = 360;
    const paths: AssetPath[] = [];
    const accent: BoardColor = "cyan";
    if (sun) {
      paths.push(seg(circlePath(64, 62, 30), { color: accent, width: 5 }));
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI * 2 * i) / 8;
        paths.push(
          seg(linePath({ x: 64 + 40 * Math.cos(a), y: 62 + 40 * Math.sin(a) }, { x: 64 + 54 * Math.cos(a), y: 62 + 54 * Math.sin(a) }), {
            color: accent,
            width: 3,
          }),
        );
      }
      if (arrows) paths.push(seg(arrowPath({ x: 108, y: 100 }, { x: 186, y: 150 }), { color: accent, width: 3.5 }));
    }
    // Yaprak: iki kavis + orta damar + yan damarlar.
    paths.push(seg(smoothPath([{ x: 150, y: 250 }, { x: 210, y: 150 }, { x: 330, y: 120 }, { x: 410, y: 128 }]), { color: "green", width: 5 }));
    paths.push(seg(smoothPath([{ x: 150, y: 250 }, { x: 250, y: 252 }, { x: 360, y: 200 }, { x: 410, y: 128 }]), { color: "green", width: 5 }));
    paths.push(seg(smoothPath([{ x: 132, y: 270 }, { x: 150, y: 250 }, { x: 280, y: 190 }, { x: 405, y: 132 }]), { color: "green", width: 3 }));
    for (const [x1, y1, x2, y2] of [
      [220, 222, 220, 182],
      [268, 200, 262, 158],
      [316, 178, 314, 142],
      [250, 210, 286, 232],
      [300, 188, 336, 210],
    ] as const) {
      paths.push(seg(linePath({ x: x1, y: y1 }, { x: x2, y: y2 }), { color: "green", width: 2 }));
    }
    paths.push(seg(ellipsePath(300, 196, 14, 8), { color: "green", fill: true, width: 2 }));
    if (arrows) {
      paths.push(seg(arrowPath({ x: 20, y: 200 }, { x: 140, y: 214 }), { color: "chalk", width: 3.5 }));
      paths.push(seg(arrowPath({ x: 150, y: 344 }, { x: 160, y: 276 }), { color: "cyan", width: 3.5 }));
      paths.push(seg(arrowPath({ x: 360, y: 232 }, { x: 446, y: 280 }), { color: "chalk", width: 3.5 }));
    }
    return {
      w,
      h,
      paths,
      anchors: {
        sun: { x: 64, y: 62, label: "Güneş ışığı" },
        leaf: { x: 360, y: 150, label: "Yaprak" },
        chloroplast: { x: 300, y: 196, label: "Kloroplast" },
        co2: { x: 40, y: 202, label: "Karbondioksit" },
        water: { x: 154, y: 330, label: "Su" },
        o2: { x: 430, y: 270, label: "Oksijen" },
        glucose: { x: 250, y: 232, label: "Glikoz" },
      },
    };
  },
};
