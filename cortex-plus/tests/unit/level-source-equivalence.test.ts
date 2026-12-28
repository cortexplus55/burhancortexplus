import { execFileSync } from "node:child_process";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, expect, it, vi } from "vitest";
import { readReport } from "@/lib/level-check/report-reader";
import { reportResult } from "@/lib/level-check/first-lesson";

vi.mock("@/components/parity/source-pdf-viewer", () => ({
  loadPdfjs: () => import("pdfjs-dist/legacy/build/pdf.mjs"),
}));
afterEach(() => {vi.unstubAllGlobals();});

it("K038 · iki oturumda PDF metin katmanı ve fotoğraftaki sonuç aynı nete dönüşür", async () => {
  const title = "TOPLAM NET: 46,75";
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([840,160]).drawText(title,{x:20,y:70,size:55,font});
  const file = new File([new Uint8Array(await pdf.save())], "sonuc.pdf", {type:"application/pdf"});
  const net = await readReport(file);
  expect(net).toBe("46,75 net");

  const image = createCanvas(840,160);
  const ctx = image.getContext("2d");
  ctx.fillStyle="white";
  ctx.fillRect(0,0,840,160);
  ctx.fillStyle="black";
  ctx.font="bold 56px sans-serif";
  ctx.fillText(title,20,100);
  const photo = new File([new Uint8Array(image.toBuffer("image/jpeg"))],"sonuc.jpg",{type:"image/jpeg"});
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async (source: File) => {
    const bitmap = await loadImage(Buffer.from(await source.arrayBuffer()));
    return Object.assign(bitmap,{close});
  });
  vi.stubGlobal("document", {createElement:()=>createCanvas(1,1)});
  vi.stubGlobal("TextDetector", class {
    async detect(canvas: typeof image) {
      // Normal CI yerel tarayıcı algılayıcısını taklit eder. İsteğe bağlı prova,
      // gerçekten JPEG piksellerini yerel Tesseract'a okutur. Ağa çıkılmaz.
      const rawValue = process.env.CP_LOCAL_REPORT_OCR === "1"
        ? execFileSync("tesseract", ["stdin","stdout","--psm","7"],{input:canvas.toBuffer("image/png"),encoding:"utf8"})
        : "TOPLAM\nNET: 46, 75";
      return [{rawValue}];
    }
  });
  expect(await readReport(photo)).toBe(net);
  expect(close).toHaveBeenCalledOnce();
});

it("OCR belirsizse sayı veya kimlikten net üretmez", () => {
  expect(reportResult("TOPLAM NET: 46,7S")).toBeNull();
  expect(reportResult("TOPLAM NET: 47\nTOPLAM NET: 46, 75")).toBeNull();
  expect(reportResult("NET SAYISI: −2,50")).toBe("-2,5 net");
  expect(reportResult("Başarı\nyüzdesi %78")).toBe("%78 başarı");
});
