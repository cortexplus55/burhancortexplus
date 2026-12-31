import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isBoardNote, type CramConcept, type CramSheet, type CramSheetInput, type CramSourceResolver } from "./cram-sheet";
import type { LessonV3 } from "./lesson-v3";

// No draft, file name or personal answer in the URL or in the device's star list.
// Rebuild from the unlocked, owned sheet on both sides of the chat link.
export function cramConcepts(sheet: CramSheet, owner: string, prepId: string): CramConcept[] {
  const rows = [
    ...sheet.formulas.map(row => ({ ...row, kind: "formula" as const })),
    ...sheet.sections.filter(section => !isBoardNote(section)).flatMap(section =>
      section.items.map(item => ({ ...item, topic: section.topic }))),
  ];
  return rows.map(row => ({
    ...row,
    id: createHash("sha256").update(JSON.stringify([owner, prepId, row.topic, row.kind, row.title, row.text])).digest("hex"),
  }));
}

export function cramPrompt(row: CramConcept) {
  const title = [row.topic, row.title].filter(Boolean).join(" · ");
  return `${title}\n${row.text}\nSınav sabahı kâğıdımdaki bu kavramı bir örnekle açıklar mısın?`;
}

const normalize = (text: string) => text.normalize("NFC").trim().replace(/\s+/gu, " ");
type Document = { id: string; file_name: string; mime_type: string; status: string; deleted_at: string | null; part_of: string | null };
type Page = { extraction_ok?: boolean; document_id: string; page_number: number; clean_text: string | null; text_content: string | null };

// A lesson screen cites a file name, not a document id. Never infer a match from
// the first document, a substring, a topic range or the mere existence of a page.
export function verifiedCramSources(docs: Document[], pages: Page[]): CramSourceResolver {
  return (ref, item, analysisDocumentId) => {
    if (!ref.page || !Number.isSafeInteger(ref.page) || ref.page < 1) return;
    // Yalnız sunucudaki analizde açık belge kimliği vardır. Ders ekranından
    // gelen dosya adı çakışıyorsa kimlik çıkarsamayız.
    const matches = docs.filter(doc => analysisDocumentId
      ? doc.id === analysisDocumentId
      : doc.file_name?.normalize("NFC") === ref.file.normalize("NFC"));
    if (matches.length !== 1) return;
    const [doc] = matches;
    if (!doc.file_name || doc.deleted_at || doc.part_of || doc.mime_type !== "application/pdf" || doc.status !== "completed" ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(doc.id)) return;
    const rows = pages.filter(row => row.document_id === doc.id && row.page_number === ref.page);
    if (rows.length !== 1 || rows[0].extraction_ok === false) return;
    const text = normalize(item.kind === "formula" ? item.text.split(" — ")[0] : item.text);
    if (!text) return;
    // A substring of another number or word (e.g. x = 3 in x = 30) is not evidence.
    const literal = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const quote = new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, "u");
    if (!quote.test(normalize(rows[0].clean_text || rows[0].text_content || ""))) return;
    return { documentId: doc.id, fileName: doc.file_name, page: ref.page };
  };
}

export async function loadCramSources(service: SupabaseClient, userId: string, ids: string[], lessons: LessonV3[], points: CramSheetInput["examPoints"] = []) {
  const refs = lessons.flatMap(lesson => lesson.screens.flatMap(s => s.source?.page ? [s.source] : []));
  if ((!refs.length && !points.length) || !ids.length || ids.length > 150) return;
  const docs = await service.from("documents").select("id, file_name, mime_type, status, deleted_at, part_of")
    .eq("user_id", userId).in("id", ids);
  if (docs.error || !docs.data || docs.data.length !== ids.length) return;
  const documents = docs.data as Document[];
  const referenced = documents.filter(doc => points.some(group => group.documentId === doc.id) || refs.some(ref => ref.file.normalize("NFC") === doc.file_name?.normalize("NFC")));
  const numbers = [...new Set([...refs.map(ref => ref.page), ...points.flatMap(group => group.pages ?? [])])];
  if (!numbers.length || !referenced.length || referenced.length * numbers.length > 500) return;
  const pages = await service.from("document_pages").select("document_id, page_number, clean_text, text_content, extraction_ok")
    .in("document_id", referenced.map(doc => doc.id)).in("page_number", numbers);
  if (pages.error || !pages.data) return;
  return verifiedCramSources(documents, pages.data as Page[]);
}
