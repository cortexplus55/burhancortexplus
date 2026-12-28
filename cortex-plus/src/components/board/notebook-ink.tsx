"use client";

import { useRef, useState, type PointerEvent } from "react";
import { MAX_SKETCH, pointCode, sketchLines } from "@/lib/learning/mock-exam/sketch";

// İşlem tahtasının oransal kalem izleri. Ekranda ve kontrol için üretilen
// resimde aynı oran kullanılır. Kılavuz kareler ve öğretmen notları gönderilmez.
const WIDTH = 640;
const HEIGHT = 360;
const INK = "#27223e";
const STROKE = 4;

export async function inkFile(value: string): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const ctx = canvas.getContext("2d");
  const lines = sketchLines(value, WIDTH, HEIGHT);
  if (!ctx || !lines.length) throw new Error("empty_sketch");
  ctx.scale(2, 2);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = INK;
  ctx.lineWidth = STROKE;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const { points } of lines) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const { x, y } of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("empty_sketch");
  return new File([blob], "cozum.png", { type: "image/png" });
}

export function NotebookInk({ value, onChange }: { value: string; onChange?: (next: string) => void }) {
  const stroke = useRef<{ id: number; line: string } | null>(null);
  const [live, setLive] = useState("");
  const [full, setFull] = useState(false);
  const drawing = live && onChange ? live : value;

  function draw(event: PointerEvent<SVGSVGElement>) {
    if (!onChange) return;
    const { pointerId: id, currentTarget: surface } = event;
    const { left, top, width, height } = surface.getBoundingClientRect();
    const code = pointCode(event.clientX - left, event.clientY - top, width, height);
    if (event.type === "pointerdown") {
      if (stroke.current || event.button !== 0) return;
      if (value.length + 8 > MAX_SKETCH) return setFull(true);
      setFull(false);
      stroke.current = { id, line: (value ? value + "." : "") + "1" + code };
      surface.setPointerCapture(id);
    }
    const active = stroke.current;
    if (!active || active.id !== id) return;
    if (event.type === "pointermove" && !active.line.endsWith(code)) {
      if (active.line.length + 6 > MAX_SKETCH) return setFull(true);
      active.line += code;
    }
    if (event.type === "pointerdown" || event.type === "pointermove") {
      setLive(active.line);
      return;
    }
    stroke.current = null;
    setLive("");
    onChange(active.line);
  }

  return (
    <div className="cx-math-ink">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="El yazın"
        onPointerDown={draw}
        onPointerMove={draw}
        onPointerUp={draw}
        onPointerCancel={draw}
        onLostPointerCapture={draw}
        style={{ touchAction: onChange ? "none" : "auto" }}
      >
        {sketchLines(drawing, WIDTH, HEIGHT).map(({ points }, index) => (
          <polyline
            key={index}
            fill="none" stroke={INK} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round"
            points={[points[0], ...points].map(({ x, y }) => `${x},${y}`).join(" ")}
          />
        ))}
      </svg>
      {onChange && full && value.length + 8 > MAX_SKETCH && <p role="status">Alan doldu. Son çizgiyi geri alabilir ya da klavyeyle yazabilirsin.</p>}
    </div>
  );
}
