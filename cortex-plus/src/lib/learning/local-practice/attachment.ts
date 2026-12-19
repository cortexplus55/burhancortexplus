import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnedDocumentPath } from "@/lib/documents/storage-path";
import { uploadRoot } from "./uploads";

// Only the loopback pilot. Authorize the original complete object on each use.
// Split/ranged documents would disclose pages outside the chosen source.
export async function ownedAttachment(service: SupabaseClient, userId: string, documentId: string) {
  if (!uploadRoot()) return null;
  const { data, error } = await service.from("documents")
    .select("id, user_id, file_name, storage_path, size_bytes, mime_type, status, part_of, page_range_start, page_range_end, deleted_at")
    .eq("id", documentId).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (error || !data || data.user_id !== userId || data.id !== documentId || data.deleted_at != null ||
      data.mime_type !== "application/pdf" || data.status !== "completed" || data.part_of != null ||
      data.page_range_start != null || data.page_range_end != null ||
      !Number.isSafeInteger(data.size_bytes) || data.size_bytes < 5 || data.size_bytes > 512 * 1024 ||
      !isOwnedDocumentPath(data.storage_path, userId, documentId) ||
      /[％%?#\p{Cc}]/u.test(data.storage_path) ||
      !/^[\p{L}\p{M}\p{N} ._()-]{1,140}\.pdf$/iu.test(data.file_name)) return null;
  const fingerprint = createHash("sha256").update(JSON.stringify(
    [data.storage_path, data.size_bytes, data.file_name])).digest("hex");
  return { name: String(data.file_name), path: data.storage_path, size: data.size_bytes, fingerprint };
}
