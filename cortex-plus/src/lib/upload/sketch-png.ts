/** Defter ve soru çizimlerini kayıpsız aktarır. Fotoğraf boyutlandırması burada yapılmaz. */
export async function sketchPng(canvas: HTMLCanvasElement, name: string): Promise<File | null> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new File([blob], name, { type: "image/png" }) : null;
}
