/**
 * Soru çözücüye giden görüntünün sınırları ve öğrenciye söylenen cümleler (30 Kasım 2026, stres testi).
 *
 * Tek dosyada, çünkü istemci (küçültme sonrası denetim) ve sunucu (`/api/ai/solve`) aynı sınırı ve aynı cümleyi
 * kullanmalı. Önceden 4 MB'ı aşan ya da tarayıcının çözemediği fotoğraf sunucudan 400 alıyor, istemci de "soruyu yaz"
 * diyordu: öğrenci fotoğraf seçtiği hâlde sorunu yazmadığını sanıyordu.
 */

/** Sunucunun aldığı en büyük fotoğraf (Vercel istek gövdesi 4,5 MB; form alanları için pay). */
export const SOLVE_MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Telefondan (QR) gelen fotoğraf depodan okunur; ham boy sınırı (görüntü modeli 20 MB'a kadar alır). */
export const SOLVE_MAX_STORED_IMAGE_BYTES = 15 * 1024 * 1024;

/** Sunucunun olduğu gibi aldığı türler; HEIC/HEIF sunucuda JPEG'e çevrilir. */
export const SOLVE_SERVER_IMAGE_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

export const SOLVE_IMAGE_TOO_LARGE =
  "Fotoğraf çok büyük ve bu cihazda küçültülemedi. Ekran görüntüsü alıp ya da kamerayla yeniden çekip dene.";
export const SOLVE_IMAGE_UNSUPPORTED = "Bu fotoğraf biçimi okunamadı. JPG ya da PNG olarak yeniden dene.";
export const SOLVE_TEXT_TOO_SHORT = "Bir soru fotoğrafı seç ya da soruyu yaz (en az birkaç kelime).";
export const SOLVE_DOCUMENT_MISSING = "Telefondan gelen fotoğraf bulunamadı. Yeniden yükleyip dene.";

/** Fotoğraf okunamadı (görüntü modeli soruyu çıkaramadı). */
export const SOLVE_UNREADABLE_PHOTO =
  "Fotoğrafın bir kısmı okunmuyor. Soruyu kadraja tam alıp, ışıkta ve düz tutarak yeniden çek.";

/** Yazılı soru eksik ya da anlaşılmıyor: fotoğraf uyarısı yazılı soruya gösterilmez (30 Kasım 2026). */
export const SOLVE_INCOMPLETE_TEXT =
  "Sorun eksik görünüyor; bilinenleri veya denklemi biraz daha net yazar mısın?";

export type SolveImageProblem = "too_large" | "unsupported";

export function solveImageProblemMessage(problem: SolveImageProblem): string {
  return problem === "too_large" ? SOLVE_IMAGE_TOO_LARGE : SOLVE_IMAGE_UNSUPPORTED;
}

/** Dosya türü boşsa (bazı Android galerileri) uzantıdan bulunur. */
export function solveImageType(file: { name: string; type: string }): string {
  const type = file.type.toLowerCase();
  if (type) return type === "image/jpg" ? "image/jpeg" : type;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "heic") return "image/heic";
  if (ext === "heif") return "image/heif";
  return "";
}

/** Sunucuya gönderilebilir mi? Değilse neden. */
export function solveImageProblem(file: { name: string; type: string; size: number }): SolveImageProblem | null {
  if (!SOLVE_SERVER_IMAGE_TYPES.includes(solveImageType(file))) return "unsupported";
  if (file.size > SOLVE_MAX_IMAGE_BYTES) return "too_large";
  return null;
}
