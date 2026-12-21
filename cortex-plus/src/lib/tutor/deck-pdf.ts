import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { representativePages, WHOLE_DOCUMENT_PAGES } from "@/lib/documents/generation-context";
import { decodeGlyphIdText } from "@/lib/documents/glyph-id-text";
import { prepSourceDocumentIds } from "@/lib/learning/prep-source";
import { CONVERSATION_SOURCE_MAX_CHARS } from "@/lib/tutor/realtime/conversation-source";

export type DeckPdf = {
  documentId: string;
  title: string;
  pages: { page: number; text: string }[];
};

/** Yalnız sunucuda tutulan PDF sayfalarını kullan. Eksik metin için modele veya başka dosyaya geçme. */
export async function loadDeckPdf(
  service: SupabaseClient,
  userId: string,
  documentId: string,
  prepId?: string,
): Promise<DeckPdf | null> {
  if (prepId) {
    const { data: prep, error } = await service.from("exam_preps").select("document_id, source_document_ids")
      .eq("id", prepId).eq("user_id", userId).maybeSingle();
    if (error || !prep || !prepSourceDocumentIds({
      documentId: prep.document_id,
      sourceDocumentIds: prep.source_document_ids,
    }).includes(documentId)) return null;
  }
  const { data: doc, error } = await service.from("documents").select("file_name")
    .eq("user_id", userId).eq("id", documentId).is("deleted_at", null)
    .eq("mime_type", "application/pdf").eq("status", "completed").maybeSingle();
  if (error || !doc) return null;
  const title = String(doc.file_name ?? "").split(/[\\/]/).pop()?.trim().slice(0, 200) || "Seçili PDF";

  // Büyük belgede yalnız dizini tara. Başından, ortasından ve sonundan okunabilir sayfalar seç.
  const readable: number[] = [];
  const batch = 500;
  for (let offset = 0; ; offset += batch) {
    const { data, error } = await service.from("document_pages")
      .select("page_number, extraction_ok, page_kind").eq("document_id", documentId)
      .order("page_number").range(offset, offset + batch - 1);
    if (error || !data) return null;
    for (const row of data) {
      if (row.extraction_ok !== false && row.page_kind !== "blank" && row.page_kind !== "unreadable") {
        readable.push(row.page_number);
      }
    }
    if (data.length < batch) break;
  }
  const selected = representativePages(readable, WHOLE_DOCUMENT_PAGES);
  if (!selected.length) return { documentId, title, pages: [] };
  const { data, error: pageError } = await service.from("document_pages")
    .select("page_number, text_content").eq("document_id", documentId)
    .in("page_number", selected).order("page_number");
  if (pageError || !data) return null;
  const budget = Math.floor(CONVERSATION_SOURCE_MAX_CHARS / selected.length);
  const pages = data.map(row => ({
    page: row.page_number as number,
    text: decodeGlyphIdText(String(row.text_content ?? "").trim()).slice(0, budget),
  })).filter(row => row.text.trim());
  return { documentId, title, pages };
}
