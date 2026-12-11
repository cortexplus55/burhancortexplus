import { arrowPath, circlePath, linePath, smoothPath, type PathSeg, type Pt } from "@/lib/board/geometry";
import { readNumber, type AssetDrawing, type AssetPath, type AssetText, type BoardAsset } from "@/lib/board/assets/types";

const seg = (part: PathSeg, extra: Omit<AssetPath, "d" | "len"> = {}): AssetPath => ({ d: part.d, len: part.len, ...extra });

const PLOTS = {
  parabola: { f: (x: number) => 0.5 * x * x - 2, df: (x: number) => x, label: "y = x²/2 − 2" },
  line: { f: (x: number) => 0.75 * x + 0.5, df: () => 0.75, label: "y = 0,75x + 0,5" },
  sine: { f: (x: number) => 2 * Math.sin(x), df: (x: number) => 2 * Math.cos(x), label: "y = 2 sin x" },
  cubic: { f: (x: number) => 0.15 * x * x * x - x, df: (x: number) => 0.45 * x * x - 1, label: "y = 0,15x³ − x" },
} as const;
type PlotKind = keyof typeof PLOTS;

const RANGE = 4;

/** Koordinat düzlemi: eksenler, isteğe bağlı eğri ve bir noktadaki teğet (türevin geometrik anlamı). */
export const PLANE_ASSET: BoardAsset = {
  id: "plane",
  title: "Koordinat düzlemi ve eğri",
  audiences: ["lise", "yks-lgs", "universite", "akademik"],
  paramsDoc:
    'params {plot?: "parabola"|"line"|"sine"|"cubic"|"none", tangentAt?: number (−3…3; o noktada teğet doğru)}; anchors: ' +
    "origin (orijin), xaxis (x ekseni), yaxis (y ekseni), curve (eğri), point (teğet noktası), tangent (teğet doğrusu)",
  build(params) {
    const w = 440;
    const h = 440;
    const toX = (x: number) => 20 + ((x + RANGE) / (RANGE * 2)) * 400;
    const toY = (y: number) => 420 - ((y + RANGE) / (RANGE * 2)) * 400;
    const paths: AssetPath[] = [
      seg(arrowPath({ x: toX(-RANGE), y: toY(0) }, { x: toX(RANGE) + 10, y: toY(0) }, 14), { width: 3 }),
      seg(arrowPath({ x: toX(0), y: toY(-RANGE) }, { x: toX(0), y: toY(RANGE) - 10 }, 14), { width: 3 }),
    ];
    for (let i = -3; i <= 3; i += 1) {
      if (!i) continue;
      paths.push(seg(linePath({ x: toX(i), y: toY(0) - 6 }, { x: toX(i), y: toY(0) + 6 }), { width: 2, color: "muted" }));
      paths.push(seg(linePath({ x: toX(0) - 6, y: toY(i) }, { x: toX(0) + 6, y: toY(i) }), { width: 2, color: "muted" }));
    }
    const texts: AssetText[] = [
      { text: "x", x: toX(RANGE) - 4, y: toY(0) + 34, size: 30, anchor: "middle" },
      { text: "y", x: toX(0) + 22, y: toY(RANGE) + 18, size: 30, anchor: "middle" },
      { text: "O", x: toX(0) - 18, y: toY(0) + 30, size: 26, color: "muted", anchor: "middle" },
    ];
    const anchors: AssetDrawing["anchors"] = {
      origin: { x: toX(0), y: toY(0), label: "Orijin" },
      xaxis: { x: toX(RANGE), y: toY(0), label: "x ekseni" },
      yaxis: { x: toX(0), y: toY(RANGE), label: "y ekseni" },
    };
    const kind = (typeof params.plot === "string" && params.plot in PLOTS ? params.plot : params.plot === "none" ? null : "parabola") as
      | PlotKind
      | null;
    if (kind) {
      const plot = PLOTS[kind];
      const points: Pt[] = [];
      for (let x = -RANGE; x <= RANGE + 1e-9; x += 0.25) {
        const y = plot.f(x);
        if (y < -RANGE || y > RANGE) continue;
        points.push({ x: toX(x), y: toY(y) });
      }
      paths.push(seg(smoothPath(points), { color: "indigo", width: 5 }));
      const cx = 2.5;
      const cy = Math.max(-RANGE, Math.min(RANGE, plot.f(cx)));
      anchors.curve = { x: toX(cx), y: toY(cy), label: plot.label };
      const tangent = readNumber(params.tangentAt, -3, 3);
      if (tangent !== null) {
        const a = tangent;
        const fa = plot.f(a);
        const slope = plot.df(a);
        const span = 1.6;
        const from = { x: toX(a - span), y: toY(fa - slope * span) };
        const to = { x: toX(a + span), y: toY(fa + slope * span) };
        paths.push(seg(linePath(from, to), { color: "amber", width: 4 }));
        paths.push(seg(circlePath(toX(a), toY(fa), 8), { color: "red", fill: true, width: 3 }));
        anchors.point = { x: toX(a), y: toY(fa), label: "Teğet noktası" };
        anchors.tangent = { x: to.x, y: to.y, label: "Teğet doğrusu" };
      }
    }
    return { w, h, paths, texts, anchors };
  },
};
