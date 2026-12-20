import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { PDFDict, PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";

type Source = "CP_PDF_CORPUS" | "CP_FLOW_PDFS";

export function pdfMode(source: Source) {
  return process.env[source] ? source : "üretilmiş örnek PDF";
}

const light = [
  "Bitki, ışığın taşıdığı enerjiyi fotosentezde kullanır.",
  "Işık, şekerin yapıldığı maddelerden biri değildir.",
  "Bitki suyu ve karbondioksiti kullanarak şeker üretir.",
  "Çözümlü örnek",
  "Bir bitkiye su vermek tek başına yeterli değildir.",
  "Bitki uzun süre karanlıkta kalırsa fotosentez için gereken ışığı alamaz.",
  "Su malzemedir; ışık enerji sağlar.",
];

function ratio(x: number, y: number) {
  return [
    "Oran, iki çokluğun birbirine nasıl karşılık geldiğini gösterir.",
    "Aynı koşullarda karşılaştırma yapılır.",
    `İlk düzenekte ${x} birim giriş başına ${y} birim sonuç var.`,
    "Giriş ikiye katlandığında aynı oran korunursa sonuç ne olur?",
    `Sabit oran altında ${2*x} birim giriş, ${2*y} birim sonuç verir.`,
  ];
}

// Generate actual PDF streams for CI. A configured corpus is always authoritative:
// a missing or corrupt file must fail its test, never fall back to generated data.
export async function lessonPdf(source: Source, name: string): Promise<Buffer> {
  const dir = process.env[source];
  if (dir) return readFile(join(dir, name));

  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  function page(lines: string[]) {
    const sheet = doc.addPage();
    // Encode Turkish letters at their Windows-1254 byte positions in the standard font.
    const text = lines.join("\n").replace(/[ĞİŞğış]/g, char => "ÐÝÞðýþ"["ĞİŞğış".indexOf(char)]);
    sheet.drawText(text, { x: 44, y: 760, font, size: 12, lineHeight: 20 });
    return sheet;
  }
  switch (name) {
    case "01-isik-ve-fotosentez.pdf":
      page(light);
      break;
    case "02-oran-ve-gundelik-kararlar.pdf":
      for (let i = 0; i < 24; i++) page(ratio(2 + i, 7 + 2*i));
      break;
    case "03-isik-ve-fotosentez-tarama.pdf": {
      // Render the same note as an image only. A blank page would also give no_text.
      const { createCanvas, GlobalFonts } = await import("@napi-rs/canvas");
      // Headless runners can have no default fonts. Use the Turkish glyphs shipped with PDF.js.
      const fontPath = createRequire(import.meta.url).resolve("pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
      const face = GlobalFonts.registerFromPath(fontPath, "LessonScan");
      if (!face) throw new Error("Tarama için PDF.js yazı tipi yüklenemedi.");
      const canvas = createCanvas(1100, 320);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "black";
      ctx.font = "24px LessonScan";
      try {
        light.forEach((line, i) => ctx.fillText(line, 20, 40 + i*40));
      } finally {
        GlobalFonts.remove(face);
      }
      if (!ctx.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value < 128)) {
        throw new Error("Tarama örneği boş kaldı.");
      }
      const scan = await doc.embedPng(canvas.toBuffer("image/png"));
      doc.addPage().drawImage(scan, { x: 22, y: 600, width: 550, height: 160 });
      break;
    }
    case "04-gorselle-oran.pdf": {
      const sheet = page(["Mavi kutuların turuncu kutulara oranını aşağıdaki şekilden bulun."]);
      for (let i = 0; i < 5; i++) {
        sheet.drawRectangle({ x: 44 + 52*i, y: 680, width: 44, height: 44,
          color: i < 2 ? rgb(0, 0.3, 1) : rgb(1, 0.5, 0) });
      }
      break;
    }
    case "05-kaynaklar.pdf":
      page([
        "Olayı yaşayan kişinin o gün tuttuğu kayıt birinci el kaynaktır.",
        "Daha sonra bu kaydı inceleyen bir yazı yorum içerir.",
        "Çözümlü örnek",
        "Okul şenliğinde yaşananları öğrenmek için günlüğe mi,",
        "yıllar sonra yazılan incelemeye mi bakarız?",
        "Şenliğe katılan öğrencinin o gün tuttuğu günlük doğrudan tanıklık sunar.",
        "Sonraki yazı bu tanıklığı yorumlar.",
      ]);
      break;
    case "06-oran.pdf":
      page(ratio(2, 3));
      break;
    default:
      throw new Error("Örnek PDF bulunamadı " + name);
  }
  await doc.flush();
  doc.context.lookup(font.ref, PDFDict).set(PDFName.of("Encoding"), doc.context.obj({
    Type: "Encoding", BaseEncoding: "WinAnsiEncoding",
    Differences: [208, "Gbreve", 221, "Idotaccent", "Scedilla", 240, "gbreve", 253, "dotlessi", "scedilla"],
  }));
  return Buffer.from(await doc.save());
}
