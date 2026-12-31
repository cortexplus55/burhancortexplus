"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { PencilLine } from "lucide-react";

import { MAX_SKETCH, pens, pointCode, sketchLines, type Pen } from "@/lib/learning/mock-exam/sketch";

const COLORS: Record<Exclude<Pen, "erase">, string> = {
  white: "#f5f5f5",
  blue: "#7aa2ff",
  red: "#ff6b6b",
};

function ink(ctx: CanvasRenderingContext2D, pen: Pen) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalCompositeOperation = pen === "erase" ? "destination-out" : "source-over";
  ctx.lineWidth = pen === "erase" ? 18 : 2.5;
  if (pen !== "erase") ctx.strokeStyle = COLORS[pen];
}

function redraw(canvas: HTMLCanvasElement, drawing: string) {
  const width = canvas.clientWidth || 320;
  const height = 160;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  for (const line of sketchLines(drawing, width, height)) {
    ink(ctx, line.pen);
    ctx.beginPath();
    for (const [i, point] of line.points.entries()) {
      if (i === 0) ctx.moveTo(point.x, point.y);
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
  }
}

/** Yalnız deneme ekranı kendi taslağına taşır. Puanlama ve model girdisine gönderilmez. */
export function ScratchPad({ aside = null, value, onDrawing }: {
  aside?: ReactNode;
  value?: string;
  onDrawing?: (next: string) => boolean;
} = {}) {
  const [open, setOpen] = useState(false);
  const [pen, setPen] = useState<Pen>("white");
  const [local, setLocal] = useState("");
  const [full, setFull] = useState(false);
  const saved = value ?? local;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ id: number; line: string } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || !canvas) return;
    const paint = () => {
      if (!active.current) redraw(canvas, saved);
    };
    paint();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(paint);
      observer.observe(canvas);
      return () => observer.disconnect();
    }
  }, [open, saved]);

  function point(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return { x, y, code: pointCode(x, y, rect.width, rect.height) };
  }

  function down(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx || active.current) return;
    canvas.setPointerCapture(event.pointerId);
    const start = point(event);
    active.current = { id: event.pointerId, line: String(pens.indexOf(pen)) + start.code };
    ink(ctx, pen);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(start.x, start.y);
    ctx.stroke();
  }

  function move(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (active.current?.id !== event.pointerId) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx || active.current.line.length > MAX_SKETCH) return;
    const next = point(event);
    if (active.current.line.endsWith(next.code)) return;
    active.current.line += next.code;
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
  }

  function change(next: string) {
    if (next.length > MAX_SKETCH || onDrawing?.(next) === false) {
      setFull(true);
      if (canvasRef.current) redraw(canvasRef.current, saved);
      return;
    }
    setFull(false);
    if (!onDrawing) setLocal(next);
  }

  function up(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (active.current?.id !== event.pointerId) return;
    const line = active.current.line;
    active.current = null;
    const canvas = event.currentTarget;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    change(saved ? saved + "." + line : line);
  }

  return (
    // İkincil düğme (28 Kasım 2026, telefon): ana düğme biçimindeki parlayan "İşlem Tahtası" sayaca yapışık duruyor ve
    // ekranda "Kontrol et"le yarışıyordu. Zayıf dolgu, 44 px dokunma alanı, sayaçtan 12 px ayrık (`.cp-scratch`).
    // "Eğitmene Sor" (29 Kasım 2026) aynı satırda, İşlem Tahtası'nın yanında (`aside`).
    <div className="cp-scratch">
      <div className="cp-scratch-row">
        <button type="button" className="cp-scratch-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <PencilLine aria-hidden className="h-4 w-4" />
          İşlem Tahtası
        </button>
        {aside}
      </div>
      {open ? (
        <div className="mt-2 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-3">
          <div className="mb-2 flex flex-wrap gap-2" role="toolbar" aria-label="Kalem">
            {(
              [
                ["white", "Beyaz"],
                ["blue", "Mavi"],
                ["red", "Kırmızı"],
                ["erase", "Silgi"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={pen === id}
                className="cp-scratch-tool"
                onClick={() => setPen(id)}
              >
                {label}
              </button>
            ))}
            <button type="button" className="cp-scratch-tool" onClick={() => change("")}>
              Temizle
            </button>
          </div>
          {full && <p role="status" className="mb-2 text-sm">Tahta doldu. Çizime devam etmek için tahtayı temizle.</p>}
          <canvas
            ref={canvasRef}
            aria-label="İşlem tahtası"
            className="block w-full rounded-xl bg-[#141414]"
            style={{ height: 160, touchAction: "none" }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
          {onDrawing && <p className="mt-2 text-xs text-[color:var(--cp-muted)]">Çizimlerin deneme bitene kadar yanıtlarınla kaydedilir.</p>}
        </div>
      ) : null}
    </div>
  );
}
