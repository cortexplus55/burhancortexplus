import { arrowPath, circlePath, linePath, polylinePath, rectPath, type PathSeg, type Pt } from "@/lib/board/geometry";
import type { AssetDrawing, AssetPath, AssetText, BoardAsset } from "@/lib/board/assets/types";

const seg = (part: PathSeg, extra: Omit<AssetPath, "d" | "len"> = {}): AssetPath => ({ d: part.d, len: part.len, ...extra });

const FORCES = ["applied", "friction", "weight", "normal"] as const;
type Force = (typeof FORCES)[number];

/** Kuvvet diyagramı: zemin üstünde kütle; uygulanan kuvvet, sürtünme, ağırlık ve tepki okları. */
export const FORCE_ASSET: BoardAsset = {
  id: "force_block",
  title: "Kuvvet diyagramı",
  audiences: ["lise", "yks-lgs", "universite"],
  paramsDoc:
    'params {forces?: ("applied"|"friction"|"weight"|"normal")[] (varsayılan dördü), mass?: string (kutunun üstündeki yazı, ör. "m")}; ' +
    "anchors: block (kütle), applied (uygulanan kuvvet F), friction (sürtünme), weight (ağırlık), normal (tepki kuvveti), ground (zemin)",
  build(params) {
    const list = Array.isArray(params.forces)
      ? (params.forces.filter((value): value is Force => (FORCES as readonly string[]).includes(String(value))) as Force[])
      : [...FORCES];
    const forces = new Set<Force>(list.length ? list : FORCES);
    const w = 460;
    const h = 330;
    const paths: AssetPath[] = [seg(linePath({ x: 20, y: 240 }, { x: 440, y: 240 }), { width: 5 })];
    for (let x = 36; x < 440; x += 28) paths.push(seg(linePath({ x, y: 240 }, { x: x - 14, y: 258 }), { width: 2, color: "muted" }));
    paths.push(seg(rectPath(170, 140, 120, 100, 6), { width: 5 }));
    const texts: AssetText[] = [];
    const mass = typeof params.mass === "string" ? params.mass.trim().slice(0, 4) : "m";
    if (mass) texts.push({ text: mass, x: 230, y: 202, size: 40, anchor: "middle" });
    const anchors: AssetDrawing["anchors"] = {
      block: { x: 230, y: 140, label: "Kütle" },
      ground: { x: 60, y: 240, label: "Zemin" },
    };
    if (forces.has("applied")) {
      paths.push(seg(arrowPath({ x: 290, y: 190 }, { x: 420, y: 190 }), { color: "indigo", width: 5 }));
      texts.push({ text: "F", x: 400, y: 172, size: 34, color: "indigo", anchor: "middle" });
      anchors.applied = { x: 420, y: 190, label: "Uygulanan kuvvet" };
    }
    if (forces.has("friction")) {
      paths.push(seg(arrowPath({ x: 170, y: 226 }, { x: 70, y: 226 }), { color: "red", width: 5 }));
      texts.push({ text: "fs", x: 92, y: 212, size: 30, color: "red", anchor: "middle" });
      anchors.friction = { x: 70, y: 226, label: "Sürtünme" };
    }
    if (forces.has("weight")) {
      paths.push(seg(arrowPath({ x: 230, y: 190 }, { x: 230, y: 320 }), { color: "amber", width: 5 }));
      texts.push({ text: "G", x: 252, y: 314, size: 30, color: "amber", anchor: "start" });
      anchors.weight = { x: 230, y: 320, label: "Ağırlık" };
    }
    if (forces.has("normal")) {
      paths.push(seg(arrowPath({ x: 230, y: 140 }, { x: 230, y: 20 }), { color: "green", width: 5 }));
      texts.push({ text: "N", x: 252, y: 40, size: 30, color: "green", anchor: "start" });
      anchors.normal = { x: 230, y: 20, label: "Tepki kuvveti" };
    }
    return { w, h, paths, texts, anchors };
  },
};

const PARTS = ["battery", "resistor", "bulb", "switch"] as const;
type Part = (typeof PARTS)[number];

/** Basit devre: üreteç, direnç, ampul ve anahtar tek halka üstünde. */
export const CIRCUIT_ASSET: BoardAsset = {
  id: "circuit",
  title: "Elektrik devresi",
  audiences: ["lise", "yks-lgs", "universite"],
  paramsDoc:
    'params {parts?: ("battery"|"resistor"|"bulb"|"switch")[] (varsayılan dördü)}; anchors: battery (üreteç), resistor (direnç), ' +
    "bulb (ampul), switch (anahtar), current (akım yönü oku)",
  build(params) {
    const list = Array.isArray(params.parts)
      ? (params.parts.filter((value): value is Part => (PARTS as readonly string[]).includes(String(value))) as Part[])
      : [...PARTS];
    const parts = new Set<Part>(list.length ? list : PARTS);
    const w = 440;
    const h = 300;
    const paths: AssetPath[] = [];
    const anchors: AssetDrawing["anchors"] = {};
    const left = 40;
    const right = 400;
    const top = 50;
    const bottom = 250;
    // Sol kenar: üreteç (uzun + kısa çizgi).
    if (parts.has("battery")) {
      paths.push(seg(linePath({ x: left, y: top }, { x: left, y: 130 }), { width: 4 }));
      paths.push(seg(linePath({ x: left - 30, y: 130 }, { x: left + 30, y: 130 }), { width: 5, color: "amber" }));
      paths.push(seg(linePath({ x: left - 16, y: 150 }, { x: left + 16, y: 150 }), { width: 8, color: "amber" }));
      paths.push(seg(linePath({ x: left, y: 150 }, { x: left, y: bottom }), { width: 4 }));
      anchors.battery = { x: left, y: 140, label: "Üreteç" };
    } else {
      paths.push(seg(linePath({ x: left, y: top }, { x: left, y: bottom }), { width: 4 }));
    }
    // Üst kenar: direnç (zikzak).
    if (parts.has("resistor")) {
      paths.push(seg(linePath({ x: left, y: top }, { x: 150, y: top }), { width: 4 }));
      const zig: Pt[] = [{ x: 150, y: top }];
      for (let i = 0; i < 6; i += 1) zig.push({ x: 160 + i * 20, y: top + (i % 2 === 0 ? -16 : 16) });
      zig.push({ x: 290, y: top });
      paths.push(seg(polylinePath(zig), { width: 4, color: "red" }));
      paths.push(seg(linePath({ x: 290, y: top }, { x: right, y: top }), { width: 4 }));
      anchors.resistor = { x: 220, y: top - 18, label: "Direnç" };
    } else {
      paths.push(seg(linePath({ x: left, y: top }, { x: right, y: top }), { width: 4 }));
    }
    // Sağ kenar: ampul.
    if (parts.has("bulb")) {
      paths.push(seg(linePath({ x: right, y: top }, { x: right, y: 120 }), { width: 4 }));
      paths.push(seg(circlePath(right, 150, 30), { width: 4, color: "amber" }));
      paths.push(seg(linePath({ x: right - 20, y: 130 }, { x: right + 20, y: 170 }), { width: 3, color: "amber" }));
      paths.push(seg(linePath({ x: right + 20, y: 130 }, { x: right - 20, y: 170 }), { width: 3, color: "amber" }));
      paths.push(seg(linePath({ x: right, y: 180 }, { x: right, y: bottom }), { width: 4 }));
      anchors.bulb = { x: right + 30, y: 150, label: "Ampul" };
    } else {
      paths.push(seg(linePath({ x: right, y: top }, { x: right, y: bottom }), { width: 4 }));
    }
    // Alt kenar: anahtar.
    if (parts.has("switch")) {
      paths.push(seg(linePath({ x: right, y: bottom }, { x: 260, y: bottom }), { width: 4 }));
      paths.push(seg(circlePath(256, bottom, 5), { width: 3, fill: true }));
      paths.push(seg(linePath({ x: 256, y: bottom }, { x: 196, y: bottom - 34 }), { width: 4, color: "cyan" }));
      paths.push(seg(circlePath(190, bottom, 5), { width: 3, fill: true }));
      paths.push(seg(linePath({ x: 186, y: bottom }, { x: left, y: bottom }), { width: 4 }));
      anchors.switch = { x: 224, y: bottom - 20, label: "Anahtar" };
    } else {
      paths.push(seg(linePath({ x: right, y: bottom }, { x: left, y: bottom }), { width: 4 }));
    }
    paths.push(seg(arrowPath({ x: 110, y: top + 26 }, { x: 140, y: top + 26 }, 12), { color: "cyan", width: 3 }));
    anchors.current = { x: 140, y: top + 26, label: "Akım" };
    return { w, h, paths, anchors };
  },
};
