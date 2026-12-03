"use client";

import { useEffect, useRef, useState } from "react";
import { encodeImage } from "@/lib/upload/compress-image";
import {
  CROP_INITIAL,
  isWholeImage,
  moveRect,
  resizeRect,
  type CropCorner,
  type CropRect,
} from "@/lib/learning/photo-crop";
import "@/styles/photo-cropper.css";

/**
 * Soru fotoğrafını kırpma ekranı (4 Aralık 2026, mobil uygulama). Kamera ya da galeriden gelen fotoğraf yüklenmeden
 * önce açılır; öğrenci çerçeveyi sürükleyip köşelerinden daraltarak yalnız çözdürmek istediği soruyu seçer. Kırpılan
 * görüntü telefonda, tek küçültücüyle üretilir (`encodeImage` + `crop`: yön düzeltme, 1600 px, JPEG %82); sunucuya tam
 * fotoğraf gitmez. Tarayıcı fotoğrafı çözemezse (bazı HEIC) dosya olduğu gibi kullanılır.
 */

export const CROP_COPY = {
  title: "Soruyu çerçevele",
  hint: "Çerçeveyi sürükle, köşelerinden daralt. Yalnız çözülmesini istediğin soru kalsın.",
  confirm: "Kırp ve kullan",
  whole: "Tamamını kullan",
  cancel: "Vazgeç",
} as const;

type Drag = { mode: "move" | CropCorner; startX: number; startY: number; rect: CropRect; width: number; height: number };

const CORNERS: CropCorner[] = ["nw", "ne", "sw", "se"];

export function PhotoCropper({
  file,
  onDone,
  onCancel,
}: {
  file: File;
  onDone: (file: File) => void;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [rect, setRect] = useState<CropRect>(CROP_INITIAL);
  const [busy, setBusy] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    setRect(CROP_INITIAL);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function begin(mode: Drag["mode"], event: React.PointerEvent) {
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    drag.current = { mode, startX: event.clientX, startY: event.clientY, rect, width: stage.width, height: stage.height };
  }

  function move(event: React.PointerEvent) {
    const current = drag.current;
    if (!current) return;
    const dx = (event.clientX - current.startX) / current.width;
    const dy = (event.clientY - current.startY) / current.height;
    setRect(current.mode === "move" ? moveRect(current.rect, dx, dy) : resizeRect(current.rect, current.mode, dx, dy));
  }

  function end() {
    drag.current = null;
  }

  async function confirm() {
    if (isWholeImage(rect)) {
      onDone(file);
      return;
    }
    setBusy(true);
    try {
      const encoded = await encodeImage(file, { crop: rect });
      onDone(encoded ? new File([encoded.blob], "soru-kirpilmis.jpg", { type: "image/jpeg" }) : file);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cx-crop" role="dialog" aria-modal="true" aria-labelledby="cx-crop-title" aria-describedby="cx-crop-hint">
      <div className="cx-crop-head">
        <h2 id="cx-crop-title">{CROP_COPY.title}</h2>
        <p id="cx-crop-hint">{CROP_COPY.hint}</p>
      </div>
      <div className="cx-crop-body">
        {url ? (
          <div className="cx-crop-stage" ref={stageRef} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt="Kırpılacak soru fotoğrafı"
              draggable={false}
              onError={() => onDone(file)}
            />
            <div
              className="cx-crop-frame"
              data-testid="crop-frame"
              style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
              onPointerDown={(event) => begin("move", event)}
            >
              {CORNERS.map((corner) => (
                <span
                  key={corner}
                  className="cx-crop-handle"
                  data-corner={corner}
                  aria-hidden
                  onPointerDown={(event) => begin(corner, event)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <div className="cx-crop-actions">
        <button type="button" className="cx-crop-primary" onClick={() => void confirm()} disabled={busy}>
          {CROP_COPY.confirm}
        </button>
        <button type="button" className="cx-crop-secondary" onClick={() => onDone(file)} disabled={busy}>
          {CROP_COPY.whole}
        </button>
        <button type="button" className="cx-crop-secondary" onClick={onCancel} disabled={busy}>
          {CROP_COPY.cancel}
        </button>
      </div>
    </div>
  );
}
