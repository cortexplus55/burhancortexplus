import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isOwnedDocumentStoragePath } from "@/lib/documents/storage-path";
import { previewKind } from "@/lib/learning/source-preview";

/** Dersin içinden kaynak sayfa. Belge yalnız sahibine açılır; imza 10 dakikadır. */
export async function GET(
  request: Request,
  context: { params: Promise<{ documentId: string }> },
) {
  const guard = await withUser(request, { scope: "documents-page-preview", limit: 40 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const { documentId } = await context.params;
  if (!z.string().uuid().safeParse(documentId).success) return errorResponse(400, "invalid_input");

  const page = Math.max(1, Math.trunc(Number(new URL(request.url).searchParams.get("page")) || 1));
  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, file_name, mime_type, storage_path, status, deleted_at, part_of")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.deleted_at || doc.user_id !== userId) return errorResponse(404, "not_found");

  const { data: pageRow } = await service
    .from("document_pages")
    .select("clean_text, text_content")
    .eq("document_id", documentId)
    .eq("page_number", page)
    .maybeSingle();
  const raw = (pageRow?.clean_text || pageRow?.text_content || "").trim();
  const text = raw ? raw.slice(0, 8000) : null;

  let signedUrl: string | null = null;
  // Kaynak notu (29 Kasım 2026, Özel Ders Hocası Yükseltmesi): tek fotoğraf belgesinde öğrencinin kendi resmi gösterilir
  // (önceden yalnız okunan metin). Tarayıcının çizemediği HEIC metinle kalır. Slayt ve Word'ün sayfa resmi yok.
  const kind = previewKind(doc.mime_type as string | null);
  if (kind !== "text" && doc.status === "completed" && doc.storage_path) {
    // Parça kopyası ana belgenin dosyasını paylaşır (document-head.ts): ana belgenin klasörü de kabul.
    if (!isOwnedDocumentStoragePath(doc.storage_path, userId, doc)) {
      console.error("storage_path_mismatch", { documentId });
      return errorResponse(404, "not_found");
    }
    const { data: signed } = await service.storage.from("documents").createSignedUrl(doc.storage_path, 600);
    signedUrl = signed?.signedUrl ?? null;
  }

  return NextResponse.json({
    ok: true,
    page,
    fileName: doc.file_name ?? "Belge",
    mime: doc.mime_type,
    kind: signedUrl ? kind : "text",
    signedUrl,
    text,
  });
}
