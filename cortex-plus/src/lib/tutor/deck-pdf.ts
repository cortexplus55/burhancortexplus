import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { representativePages, WHOLE_DOCUMENT_PAGES } from "@/lib/documents/generation-context";
import { decodeGlyphIdText } from "@/lib/documents/glyph-id-text";
import { pageChanges } from "@/lib/documents/revision";
import { prepSourceDocumentIds } from "@/lib/learning/prep-source";
import { CONVERSATION_SOURCE_MAX_CHARS } from "@/lib/tutor/realtime/conversation-source";

export type DeckPdf = {
  documentId: string;
  title: string;
  pages: { page: number; text: string }[];
  revision?: { before: string; credits: number };
};

/** Ek kartlar eski destenin üzerine yazılmaz. Önceki belge yalnız karşılaştırma içindir. */
export async function loadRevisionDeckPdf(
  service: SupabaseClient, userId: string, documentId: string,
  revision: { before: string; pages: number[]; credits: number },
): Promise<DeckPdf | null> {
  const { before, pages: selected, credits } = revision;
  const owned = await service.from("documents").select("id,file_name,source_page_count,sha256")
    .eq("user_id", userId).eq("status", "completed").is("deleted_at", null)
    .eq("mime_type", "application/pdf").in("id", [before, documentId]);
  if (owned.error || owned.data?.length !== 2) return null;
  const old = owned.data.find(doc => doc.id === before);
  const current = owned.data.find(doc => doc.id === documentId);
  if (!old || !current || (old.sha256 && old.sha256 === current.sha256) ||
      !old.source_page_count || !current.source_page_count ||
      selected.some(n => n > current.source_page_count)) return null;

  // Sayfa sayısı değiştiğinde yalnız seçime bakmak kaymış bir sayfayı
  // ücretli yeni içerik sayabilir. İki sürümü ayrı oku (REST satır sınırı).
  const align = old.source_page_count !== current.source_page_count;
  if (align && Math.max(old.source_page_count, current.source_page_count) > 1000) return null;
  const load = (id: string) => {
    const query = service.from("document_pages")
      .select("document_id,page_number,text_content,clean_text,extraction_ok,page_kind").eq("document_id", id);
    return (align ? query : query.in("page_number", selected)).order("page_number");
  };
  const [prior, next] = await Promise.all([load(before), load(documentId)]);
  if (prior.error || next.error || !prior.data || !next.data) return null;
  const previous = prior.data, updated = next.data;
  if (align && (previous.length !== old.source_page_count || updated.length !== current.source_page_count)) return null;
  if ([previous, updated].some(rows => rows.some((r, i) => r.page_number !== (align ? i + 1 : selected[i])))) return null;
  if (!align && (previous.length !== selected.length || updated.length !== selected.length)) return null;

  const fileName = String(current.file_name ?? "").split(/[\\/]/).pop()?.trim() || "Seçili PDF";
  const title = ("Ek kartlar · s. " + selected.join(", ") + " · " + fileName).slice(0, 200);
  const source = { documentId, title, revision: { before, credits } };
  if ([...previous, ...updated].some(row => !row.extraction_ok || ["blank", "unreadable", "uncertain"].includes(row.page_kind))) {
    return { ...source, pages: [] };
  }
  const delta = pageChanges(previous, updated, old.source_page_count, current.source_page_count);
  if (align && delta.partial) return null;
  const usable = new Set(delta.pages.filter(p => p.state === "changed" || p.state === "added").map(p => p.number));
  if (!selected.every(n => usable.has(n))) return null;
  const pages = updated.filter(row => selected.includes(row.page_number)).map(row => ({
    page: row.page_number,
    text: decodeGlyphIdText(row.text_content?.trim() || row.clean_text?.trim() || "").trim(),
  }));
  // Değişiklik sayfanın sonunda olabilir. Bütçe aşılırsa sessizce kırpma.
  if (pages.some(p => !p.text) || pages.map(p => p.text).join("\n").length > CONVERSATION_SOURCE_MAX_CHARS) {
    return { ...source, pages: [] };
  }
  return { ...source, pages };
}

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
