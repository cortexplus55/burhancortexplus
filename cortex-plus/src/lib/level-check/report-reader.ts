"use client";

import { cortexDevice, nativePluginHasMethod } from "@/lib/platform/native-device";
import { jpegPayload, localImageCanvas } from "@/lib/upload/compress-image";
import { paperOutline } from "@/lib/learning/term-review";
import { reportResult } from "./first-lesson";

const MAX_EDGE = 2048;
type LocalDetector = new () => { detect(source: HTMLCanvasElement): Promise<{rawValue:string}[]> };

/** Sonuç belgesinin pikseli veya OCR metni bir HTTP isteğine girmez. */
async function localText(canvas: HTMLCanvasElement) {
  const device = await cortexDevice();
  if (device?.readReportText && nativePluginHasMethod("readReportText")) {
    const jpeg = jpegPayload(canvas, 0.92);
    if (!jpeg || jpeg.length > 6_000_000) throw new Error("image_size");
    const result = await device.readReportText({ jpeg });
    return result.text;
  }
  const Detector = (globalThis as { TextDetector?: LocalDetector }).TextDetector;
  if (!Detector) throw new Error("ocr_unavailable");
  const lines = await new Detector().detect(canvas);
  return lines.map(line => line.rawValue).join("\n");
}

async function readPhoto(file: File) {
  const canvas = await localImageCanvas(file, MAX_EDGE);
  if (!canvas) throw new Error("image_unsupported");
  return localText(canvas);
}

async function readOnDevice(file: File) {
  if (!file.size || file.size > 8 * 1024 * 1024) throw new Error("size");
  if (/\.txt$/i.test(file.name)) return file.text();
  if (/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) return readPhoto(file);
  if (!/\.pdf$/i.test(file.name)) throw new Error("type");
  const { loadPdfjs } = await import("@/components/parity/source-pdf-viewer");
  const pdf = await loadPdfjs();
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    if (doc.numPages > 8) throw new Error("pages");
    const text: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      try {
        const content = await page.getTextContent();
        const layer = content.items.map(item => "str" in item ? item.str : "").join(" ").trim();
        if (layer) text.push(layer);
        else {
          const size = page.getViewport({scale: 1});
          const viewport = page.getViewport({ scale: MAX_EDGE / Math.max(size.width, size.height) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          text.push(await localText(canvas));
        }
      } finally { page.cleanup(); }
    }
    return text.join("\n");
  } finally { await task.destroy(); }
}

export async function readReport(file: File) {
  return reportResult(await readOnDevice(file));
}

export async function readPaperOutline(file: File, topics: string[]) {
  return paperOutline(await readOnDevice(file), topics);
}
