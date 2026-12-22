import { createClient } from "@/lib/supabase/client";
import { compressImageForUpload } from "@/lib/upload/compress-image";

/** "Yoğun" (429) cevabında yükleme hazırlığının yeniden denenme sayısı. */
const PREPARE_RETRIES = 5;

type PreparedUpload = {
  documentId: string;
  path: string;
  token: string;
  mimeType: string;
};

/**
 * Yüklemenin hatası, yeniden denenebilir mi bilgisiyle (31 Ekim 2026, ortak yükleme motoru): ağ kopması, zaman aşımı,
 * 5xx ve 429 yeniden denenir; dosya türü, boyut, depolama dolu gibi 4xx denenmez (yeniden denemek bir şey değiştirmez).
 */
export class UploadError extends Error {
  /** `stop`: hedef kapandı (telefon kodunun süresi doldu): yeni dosya başlamaz, yeniden denenmez. */
  constructor(message: string, readonly status: number, readonly stop = false) {
    super(message);
    this.name = "UploadError";
  }

  get retryable(): boolean {
    if (this.stop) return false;
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

async function responseBody(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => ({}));
  return body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {};
}

function responseError(body: Record<string, unknown>, fallback: string, status: number): UploadError {
  return new UploadError(typeof body.error === "string" ? body.error : fallback, status);
}

/** Supabase, FormData içindeki File için contentType seçeneği yerine File.type kullanır.
 * Telefon türü boş ya da genel bildirdiğinde sunucunun seçtiği türü, aynı baytlarla gönder. */
export async function sendPreparedFile(file: File, path: string, token: string, mimeType: string): Promise<string | null> {
  try {
    const body = file.type === mimeType ? file : new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
    const { error } = await createClient().storage.from("documents").uploadToSignedUrl(path, token, body, {
      contentType: mimeType,
      upsert: false,
    });
    return error?.message ?? null;
  } catch {
    return "Dosya deposuna bağlantı kurulamadı.";
  }
}

/**
 * Browser bytes go straight to the private bucket; Next only signs and verifies.
 * Fotoğraf önce cihazda küçültülür (tek küçültücü `@/lib/upload/compress-image`: 1600 piksel, JPEG %82).
 */
export async function uploadDocumentFile(original: File): Promise<{ documentId: string }> {
  const file = await compressImageForUpload(original);
  // Toplu yüklemede "yoğun" (429) cevabı bir an sürer (aynı anda hazırlanan yükleme ya da dakika sınırı): kısa
  // bekleyip yeniden dener; dosya düşmez (31 Ekim 2026).
  let prepareResponse: Response;
  for (let attempt = 0; ; attempt += 1) {
    try {
      prepareResponse = await fetch("/api/documents/upload/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, mimeType: file.type, sizeBytes: file.size }),
      });
    } catch {
      throw new UploadError("Yükleme başlatılamadı: bağlantı koptu.", 0);
    }
    if (prepareResponse.status !== 429 || attempt >= PREPARE_RETRIES) break;
    const hinted = Number(prepareResponse.headers.get("retry-after"));
    const waitMs = Number.isFinite(hinted) && hinted > 0 ? Math.min(hinted * 1000, 15_000) : 1_500 * (attempt + 1);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  const prepareBody = await responseBody(prepareResponse);
  if (!prepareResponse.ok) throw responseError(prepareBody, "Yükleme başlatılamadı.", prepareResponse.status);
  const prepared = prepareBody as PreparedUpload;
  if (!prepared.documentId || !prepared.path || !prepared.token || !prepared.mimeType) {
    throw new UploadError("Yükleme bağlantısı alınamadı.", 502);
  }

  const uploadError = await sendPreparedFile(file, prepared.path, prepared.token, prepared.mimeType);

  const abortPending = async () => {
    await fetch("/api/documents/upload/abort", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: prepared.documentId }),
    }).catch(() => {});
  };

  // A dropped response may follow a successful Storage write. Verify before aborting.
  let completeResponse: Response;
  try {
    completeResponse = await fetch("/api/documents/upload/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: prepared.documentId }),
    });
  } catch {
    await abortPending();
    throw new UploadError(uploadError ?? "Yükleme sırasında bağlantı koptu.", 0);
  }
  const completeBody = await responseBody(completeResponse);
  if (completeResponse.ok && completeBody.documentId === prepared.documentId) return { documentId: prepared.documentId };
  await abortPending();
  if (completeResponse.ok) throw new UploadError("Dosya doğrulanamadı. Yeniden yükle.", 422);
  // Depoya yazılamadıysa (ağ) yeniden denemek işe yarar; doğrulama reddi (422) yaramaz.
  throw responseError(completeBody, uploadError ?? "Dosya doğrulanamadı. Yeniden yükle.", uploadError ? 0 : completeResponse.status);
}
