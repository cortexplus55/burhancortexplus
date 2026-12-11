import { elementProgress, reactionProgress, visibilityMap, type BoardPlaybackState } from "@/lib/board/playback";
import type { BoardElement, BoardModel, BoardTextElement } from "@/lib/board/model";
import { textWidth } from "@/lib/board/layout";

/**
 * Tahtanın çizim motoru (11 Aralık 2026). React'e dokunmaz: her karede öğelerin DOM düğümlerine yalnız stil yazar
 * (yol için `stroke-dashoffset`, yazı için kırpma genişliği, formül ve şema için `clip-path`). Canlı Defter motorunun
 * (`live-engine.ts`) kalem ucu bileşeni ve "önce yer kapla, sonra aç" kuralı burada da geçerli: açılmamış öğe görünmez
 * ama yerini kaplar.
 *
 * Kalem: o an çizilen öğenin ucunda; yanında öğretmenin adı. Hareket azaltmada çizim anlıktır, kalem görünmez.
 */

type Cached = {
  root: Element;
  kind: BoardElement["kind"];
  lines: SVGTextElement[];
  rects: SVGRectElement[];
  widths: number[];
  paths: SVGPathElement[];
  pathLens: number[];
  html: HTMLElement | null;
  last: number;
  lastVisibility: number;
};

export type StageGeometry = { scale: number; x: number; y: number };

export type BoardRenderer = {
  render(model: BoardModel, state: BoardPlaybackState, extras: readonly BoardElement[]): void;
  /** Öğe listesi değişti (tepki öğeleri eklendi): düğümler yeniden aranır. */
  refresh(): void;
  /**
   * Şu an yazılan yer (tahta birimi): kalemin ucu, kalem yoksa (hareket azaltma) en son açılan öğenin alt kenarı.
   * Tahta görünen alana okunur ölçekte sığmayınca oynatıcı alanı buraya kaydırır.
   */
  focus(): { x: number; y: number } | null;
  destroy(): void;
};

/** Kurşun kalemin ucu (28 px simgenin sol alt köşesi): yazının değdiği nokta. */
const PEN_TIP = { x: 3, y: 26 };

/** Öznitelik seçicisinde kimlik (eski tarayıcıda `CSS.escape` yoksa tırnak ve ters bölü kaçışı). */
function escapeAttr(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

function measure(line: SVGTextElement, fallback: number): number {
  try {
    const width = line.getComputedTextLength();
    return width > 0 ? width : fallback;
  } catch {
    return fallback;
  }
}

export function createBoardRenderer(options: {
  stage: HTMLElement;
  pen: HTMLElement | null;
  geometry: () => StageGeometry;
}): BoardRenderer {
  const cache = new Map<string, Cached>();

  function collect(id: string, element: BoardElement): Cached | null {
    const existing = cache.get(id);
    if (existing && existing.root.isConnected) return existing;
    const root = options.stage.querySelector(`[data-board-el="${escapeAttr(id)}"]`);
    if (!root) return null;
    const lines = [...root.querySelectorAll<SVGTextElement>("text[data-line]")];
    const rects = [...root.querySelectorAll<SVGRectElement>("rect[data-clip-line]")];
    const paths = [...root.querySelectorAll<SVGPathElement>("path[data-part]")];
    const widths = element.kind === "text" ? lines.map((line, index) => measure(line, textWidth(element.lines[index] ?? "", element.size))) : [];
    const pathLens = paths.map((path) => {
      try {
        return path.getTotalLength();
      } catch {
        return 0;
      }
    });
    const entry: Cached = {
      root,
      kind: element.kind,
      lines,
      rects,
      widths,
      paths,
      pathLens,
      html: root instanceof HTMLElement ? root : null,
      last: -1,
      lastVisibility: -1,
    };
    cache.set(id, entry);
    return entry;
  }

  function applyText(entry: Cached, element: BoardTextElement, progress: number) {
    const total = entry.widths.reduce((sum, width) => sum + width, 0) || 1;
    let remaining = progress * total;
    entry.rects.forEach((rect, index) => {
      const width = entry.widths[index] ?? 0;
      const shown = progress >= 1 ? width + 40 : Math.max(0, Math.min(width, remaining));
      remaining -= width;
      rect.setAttribute("width", String(Math.ceil(shown + (progress >= 1 ? 0 : 2))));
      if (element.anchor === "middle") rect.setAttribute("x", String(element.x - width / 2 - 6));
    });
    entry.root.setAttribute("data-done", progress >= 1 ? "1" : "0");
  }

  function applyPath(entry: Cached, element: Extract<BoardElement, { kind: "path" }>, progress: number) {
    const lens = element.parts.map((part) => Math.max(1, part.len));
    const total = lens.reduce((sum, len) => sum + len, 0);
    let cursor = 0;
    entry.paths.forEach((path, index) => {
      const len = lens[index] ?? 1;
      const from = cursor / total;
      const to = (cursor + len) / total;
      cursor += len;
      const local = progress <= from ? 0 : progress >= to ? 1 : (progress - from) / Math.max(1e-6, to - from);
      const part = element.parts[index];
      if (local >= 1 && part?.dashed) {
        path.style.strokeDasharray = `${(14 / len).toFixed(4)} ${(10 / len).toFixed(4)}`;
        path.style.strokeDashoffset = "0";
      } else {
        path.style.strokeDasharray = "1 1";
        path.style.strokeDashoffset = String(1 - local);
      }
      path.style.opacity = local > 0 ? "1" : "0";
      if (part?.fill) path.style.fillOpacity = local >= 1 ? String(part.tint ?? 1) : "0";
    });
  }

  function applyHtml(entry: Cached, progress: number) {
    if (!entry.html) return;
    entry.html.style.visibility = progress > 0 ? "visible" : "hidden";
    entry.html.style.clipPath = progress >= 1 ? "none" : `inset(0 ${((1 - progress) * 100).toFixed(1)}% 0 0)`;
  }

  /** Kalemin tahta koordinatı (öğenin o anki ucu). */
  function penPoint(entry: Cached, element: BoardElement, progress: number): { x: number; y: number } | null {
    if (element.kind === "text") {
      const total = entry.widths.reduce((sum, width) => sum + width, 0) || 1;
      let remaining = progress * total;
      for (const [index, width] of entry.widths.entries()) {
        if (remaining <= width || index === entry.widths.length - 1) {
          const left = element.anchor === "middle" ? element.x - width / 2 : element.x;
          const baseline = element.y + element.size * 0.9 + index * element.size * element.lineHeight;
          return { x: left + Math.min(width, remaining), y: baseline };
        }
        remaining -= width;
      }
      return null;
    }
    if (element.kind === "path") {
      const lens = element.parts.map((part) => Math.max(1, part.len));
      const total = lens.reduce((sum, len) => sum + len, 0);
      let cursor = 0;
      for (const [index, len] of lens.entries()) {
        const to = (cursor + len) / total;
        if (progress <= to || index === lens.length - 1) {
          const from = cursor / total;
          const local = (progress - from) / Math.max(1e-6, to - from);
          const path = entry.paths[index];
          const length = entry.pathLens[index] ?? 0;
          if (!path || !length) return null;
          let point: DOMPoint;
          try {
            point = path.getPointAtLength(Math.max(0, Math.min(1, local)) * length);
          } catch {
            return null;
          }
          const t = element.transform;
          return t ? { x: t.x + point.x * t.scale, y: t.y + point.y * t.scale } : { x: point.x, y: point.y };
        }
        cursor += len;
      }
      return null;
    }
    if (element.kind === "formula" || element.kind === "figure") {
      return { x: element.box.x + element.box.w * progress, y: element.box.y + element.box.h * 0.7 };
    }
    return null;
  }

  function placePen(point: { x: number; y: number } | null) {
    const pen = options.pen;
    if (!pen) return;
    if (!point) {
      pen.classList.remove("is-on");
      return;
    }
    const g = options.geometry();
    const x = g.x + point.x * g.scale;
    const y = g.y + point.y * g.scale;
    pen.style.transform = `translate3d(${(x - PEN_TIP.x).toFixed(1)}px, ${(y - PEN_TIP.y).toFixed(1)}px, 0)`;
    pen.classList.add("is-on");
  }

  let focusAt: { x: number; y: number } | null = null;

  return {
    render(model, state, extras) {
      const visibility = visibilityMap(model, state);
      let penAt: { x: number; y: number } | null = null;
      let opened: { x: number; y: number } | null = null;
      const drawing = state.status === "playing" || state.status === "reacting" || state.status === "asking";
      const all: { element: BoardElement; progress: number }[] = [
        ...model.elements.map((element) => ({ element, progress: elementProgress(model, state, element) })),
        ...extras.map((element) => ({ element, progress: reactionProgress(state, element) })),
      ];
      for (const { element, progress } of all) {
        if (element.kind === "erase") continue;
        const entry = collect(element.id, element);
        if (!entry) continue;
        const visible = visibility.get(element.id) ?? 1;
        if (visible !== entry.lastVisibility) {
          (entry.root as HTMLElement | SVGElement).style.opacity = visible >= 1 ? "" : String(visible);
          entry.lastVisibility = visible;
        }
        if (progress !== entry.last) {
          if (element.kind === "text") applyText(entry, element, progress);
          else if (element.kind === "path") applyPath(entry, element, progress);
          else applyHtml(entry, progress);
          entry.root.setAttribute("data-started", progress > 0 ? "1" : "0");
          if (progress > 0 && progress > entry.last) opened = { x: element.box.x, y: element.box.y + element.box.h };
          entry.last = progress;
        }
        if (drawing && !state.reducedMotion && progress > 0 && progress < 1) penAt = penPoint(entry, element, progress) ?? penAt;
      }
      placePen(state.status === "paused" ? null : penAt);
      if (penAt) focusAt = penAt;
      else if (opened && state.status !== "ended") focusAt = opened;
    },
    focus() {
      return focusAt;
    },
    refresh() {
      for (const [id, entry] of cache) if (!entry.root.isConnected) cache.delete(id);
    },
    destroy() {
      cache.clear();
      options.pen?.classList.remove("is-on");
    },
  };
}
