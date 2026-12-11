/**
 * Tahta çiziminin geometri yardımcıları (11 Aralık 2026). Her yardımcı SVG yol verisini (`d`) ve yaklaşık uzunluğunu
 * (`len`, birim) birlikte döndürür: uzunluk yalnız çizim süresinin payı için kullanılır, ekranda yol `pathLength="1"`
 * ile normalize edilir. Saf dosya.
 */

export type Pt = { x: number; y: number };
export type PathSeg = { d: string; len: number };

const r1 = (value: number) => Math.round(value * 10) / 10;
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

export function linePath(a: Pt, b: Pt): PathSeg {
  return { d: `M${r1(a.x)} ${r1(a.y)} L${r1(b.x)} ${r1(b.y)}`, len: dist(a, b) };
}

export function polylinePath(points: readonly Pt[], closed = false): PathSeg {
  if (points.length < 2) return { d: "", len: 0 };
  let len = 0;
  const parts = [`M${r1(points[0]!.x)} ${r1(points[0]!.y)}`];
  for (let i = 1; i < points.length; i += 1) {
    parts.push(`L${r1(points[i]!.x)} ${r1(points[i]!.y)}`);
    len += dist(points[i - 1]!, points[i]!);
  }
  if (closed) {
    parts.push("Z");
    len += dist(points[points.length - 1]!, points[0]!);
  }
  return { d: parts.join(" "), len };
}

/** Okun başı: uçta iki kısa çizgi (tek yol, kalemle çizilir gibi). */
export function arrowHead(from: Pt, to: Pt, size = 18): PathSeg {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const spread = 0.5;
  const left = { x: to.x - size * Math.cos(angle - spread), y: to.y - size * Math.sin(angle - spread) };
  const right = { x: to.x - size * Math.cos(angle + spread), y: to.y - size * Math.sin(angle + spread) };
  return {
    d: `M${r1(left.x)} ${r1(left.y)} L${r1(to.x)} ${r1(to.y)} L${r1(right.x)} ${r1(right.y)}`,
    len: size * 2,
  };
}

export function arrowPath(from: Pt, to: Pt, head = 18): PathSeg {
  const shaft = linePath(from, to);
  const tip = arrowHead(from, to, head);
  return { d: `${shaft.d} ${tip.d}`, len: shaft.len + tip.len };
}

/** Elips (iki yarım yay; kalemle tek hamlede çizilir). */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): PathSeg {
  const len = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  return {
    d: `M${r1(cx - rx)} ${r1(cy)} A${r1(rx)} ${r1(ry)} 0 1 0 ${r1(cx + rx)} ${r1(cy)} A${r1(rx)} ${r1(ry)} 0 1 0 ${r1(cx - rx)} ${r1(cy)}`,
    len,
  };
}

export function circlePath(cx: number, cy: number, r: number): PathSeg {
  return ellipsePath(cx, cy, r, r);
}

export function rectPath(x: number, y: number, w: number, h: number, radius = 0): PathSeg {
  const rr = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (!rr) return polylinePath([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], true);
  const d = [
    `M${r1(x + rr)} ${r1(y)}`,
    `L${r1(x + w - rr)} ${r1(y)}`,
    `Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + rr)}`,
    `L${r1(x + w)} ${r1(y + h - rr)}`,
    `Q${r1(x + w)} ${r1(y + h)} ${r1(x + w - rr)} ${r1(y + h)}`,
    `L${r1(x + rr)} ${r1(y + h)}`,
    `Q${r1(x)} ${r1(y + h)} ${r1(x)} ${r1(y + h - rr)}`,
    `L${r1(x)} ${r1(y + rr)}`,
    `Q${r1(x)} ${r1(y)} ${r1(x + rr)} ${r1(y)}`,
    "Z",
  ].join(" ");
  return { d, len: 2 * (w + h) - (8 - 2 * Math.PI) * rr };
}

/** Noktalardan yumuşak eğri (Catmull-Rom → kübik Bézier). */
export function smoothPath(points: readonly Pt[]): PathSeg {
  if (points.length < 3) return polylinePath(points);
  let len = 0;
  const parts = [`M${r1(points[0]!.x)} ${r1(points[0]!.y)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    parts.push(`C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p2.x)} ${r1(p2.y)}`);
    len += dist(p1, p2) * 1.05;
  }
  return { d: parts.join(" "), len };
}

/** Dalgalı çizgi (endoplazmik retikulum, nehir): `a`dan `b`ye `waves` dalga. */
export function wavyPath(a: Pt, b: Pt, waves: number, amplitude: number): PathSeg {
  const steps = Math.max(2, waves * 2);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const normal = { x: -Math.sin(angle), y: Math.cos(angle) };
  const points: Pt[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const offset = i === 0 || i === steps ? 0 : (i % 2 === 0 ? -1 : 1) * amplitude;
    points.push({ x: a.x + (b.x - a.x) * t + normal.x * offset, y: a.y + (b.y - a.y) * t + normal.y * offset });
  }
  return smoothPath(points);
}

/** ✓ işareti (sol alt kanadı kısa). */
export function checkPath(x: number, y: number, size = 40): PathSeg {
  return polylinePath([
    { x, y: y - size * 0.45 },
    { x: x + size * 0.35, y },
    { x: x + size, y: y - size },
  ]);
}

/** Bir sınır kutusu. */
export type Box = { x: number; y: number; w: number; h: number };

export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

export function unionBox(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
