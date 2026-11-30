import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnedDocumentStoragePath } from "@/lib/documents/storage-path";
import { visionReadyImage } from "@/lib/documents/vision-image";
import { SOLVE_MAX_STORED_IMAGE_BYTES, SOLVE_SERVER_IMAGE_TYPES, solveImageType } from "@/lib/solve/solve-image";

/**
 * Telefondan (QR) yüklenen fotoğrafı soru çözücüye hazırlar (30 Kasım 2026, stres testi P0).
 *
 * Önceden telefondan gelen görsel belge sohbetine "Yüklediğim dosyayı özetle" istemiyle gidiyordu; "Soruyu çöz" seçeneği
 * hiç çıkmıyor, fotoğraf çözücüye ulaşmıyordu. Dosya tarayıcıda olmadığı için sunucu depodan kendisi okur:
 * belge yalnız sahibine açılır (`user_id`, silinmemiş, depo yolu sahibinin klasöründe), yalnız görüntü türü, ham boy
 * sınırı; HEIC JPEG'e çevrilir.
 */
export type SolveDocumentImage =
  | { ok: true; dataUrl: string }
  | { ok: false; reason: "not_found" | "unsupported" | "too_large" | "unreadable" };

export async function loadSolveDocumentImage(
  service: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<SolveDocumentImage> {
  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, file_name, mime_type, storage_path, deleted_at, part_of")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.deleted_at || doc.user_id !== userId) return { ok: false, reason: "not_found" };
  const type = solveImageType({ name: String(doc.file_name ?? ""), type: String(doc.mime_type ?? "") });
  if (!SOLVE_SERVER_IMAGE_TYPES.includes(type)) return { ok: false, reason: "unsupported" };
  if (!isOwnedDocumentStoragePath(doc.storage_path, userId, { id: doc.id as string, part_of: doc.part_of as string | null })) {
    console.error("storage_path_mismatch", { documentId });
    return { ok: false, reason: "not_found" };
  }
  const { data: file, error } = await service.storage.from("documents").download(doc.storage_path);
  if (error || !file) return { ok: false, reason: "not_found" };
  if (file.size > SOLVE_MAX_STORED_IMAGE_BYTES) return { ok: false, reason: "too_large" };
  const ready = await visionReadyImage(Buffer.from(await file.arrayBuffer()), type);
  if (!ready) return { ok: false, reason: "unreadable" };
  return { ok: true, dataUrl: `data:${ready.mimeType};base64,${ready.buffer.toString("base64")}` };
}

/** Yüklenen dosyayı (istek gövdesinden) görüntü modeline hazırlar; HEIC JPEG'e çevrilir. */
export async function solveUploadDataUrl(file: File): Promise<string | null> {
  const type = solveImageType(file);
  const ready = await visionReadyImage(Buffer.from(await file.arrayBuffer()), type);
  return ready ? `data:${ready.mimeType};base64,${ready.buffer.toString("base64")}` : null;
}
