import "server-only";
import { missingRelation } from "@/lib/learning/missing-column";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnedDocumentPath } from "@/lib/documents/storage-path";

/** Idempotent cleanup. The queue is persisted before this function runs. */
export async function purgeDeletedDocument(service: SupabaseClient, userId: string, documentId: string): Promise<boolean> {
  let step = "receipt_lookup";
  try {
    // deleted_at also covers recoverable trash. Only queued, irreversible
    // requests are allowed to remove a file or the underlying document.
    const { data: request, error: queueError } = await service.from("document_deletion_requests")
      .select("document_id").eq("document_id", documentId).eq("user_id", userId).is("processed_at", null).maybeSingle();
    if (queueError || !request) return false;
    step = "document_lookup";
    const { data: doc, error } = await service.from("documents")
      .select("*").eq("id", documentId).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(step);
    if (doc) {
      if (!doc.deleted_at) throw new Error("document_not_deleted");
      // Hızlı başlatmanın baş kopyası ana belgenin dosyasını paylaşır (document-head.ts): dosya ana belgeyle gider.
      if (!doc.part_of) {
        step = "storage_path";
        if (!isOwnedDocumentPath(doc.storage_path, userId, documentId)) throw new Error(step);
        // Dosyayı çöp kutusunda olsa bile başka bir belge de kullanıyorsa (kendi parça kopyaları hariç; onlar CASCADE ile gider)
        // dosya kalır, yalnız bu kayıt silinir (6 Kasım 2026, yönetim paneli belge silme).
        step = "storage_shared";
        const { data: sharers, error: sharedError } = await service.from("documents")
          .select("id, part_of").eq("storage_path", doc.storage_path).neq("id", documentId);
        if (sharedError) throw new Error(step);
        const shared = (sharers ?? []).some((row: { part_of?: string | null }) => row.part_of !== documentId);
        if (!shared) {
          step = "storage_remove";
          const { error: storageError } = await service.storage.from("documents").remove([doc.storage_path]);
          if (storageError) throw new Error(step);
        }
      }
      // Plan scope was resolved atomically. Never infer it from document_id.
      step = "document_remove";
      const { error: deleteError } = await service.from("documents").delete()
        .eq("id", documentId).eq("user_id", userId).not("deleted_at", "is", null);
      if (deleteError) throw new Error(step);
    }
    step = "deletion_receipt";
    const { data: receipt, error: receiptError } = await service.from("document_deletion_requests")
      .update({ processed_at: new Date().toISOString(), last_error: null })
      .eq("document_id", documentId).eq("user_id", userId).select("document_id").maybeSingle();
    if (receiptError || !receipt) throw new Error(step);
    return true;
  } catch {
    console.error("document_delete_failed", { documentId, step });
    await service.from("document_deletion_requests").update({ last_error: step })
      .eq("document_id", documentId).eq("user_id", userId);
    return false;
  }
}

export async function processPendingDocumentDeletions(service: SupabaseClient, limit = 20) {
  const { data: expired, error: binError } = await service.from("document_trash")
    .select("document_id,user_id,ticket").lte("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true }).limit(limit);
  // Keep the pre-existing cleanup queue available during migration rollout.
  if (binError && !missingRelation(binError)) console.error("document_trash_unavailable");
  for (const item of expired ?? []) {
    const { error: expireError } = await service.rpc("resolve_document_trash", {
      p_document_id: item.document_id, p_user_id: item.user_id, p_ticket: item.ticket, p_action: "expire",
    });
    if (expireError) console.error("document_trash_expiry_failed", { code: expireError.code });
  }
  const { data, error } = await service.from("document_deletion_requests")
    .select("document_id,user_id").is("processed_at", null).order("requested_at", { ascending: true }).limit(limit);
  if (error) throw new Error("document_deletion_queue_unavailable");
  let processed = 0;
  for (const row of data ?? []) {
    if (await purgeDeletedDocument(service, row.user_id, row.document_id)) processed += 1;
  }
  return processed;
}
