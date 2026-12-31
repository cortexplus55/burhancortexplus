import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnedDocumentPath } from "@/lib/documents/storage-path";

export type MaterialKind = "card" | "document";
export type Material = { kind: "card"; front: string; back: string } | { kind: "document"; pages: string[] };
export type Candidate = { id: string; label: string };

export function versionOf(...data: unknown[]) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

function documents(db: SupabaseClient, user: string) {
  return db.from("documents").select("id,file_name,storage_path,page_count,source_page_count,updated_at")
    .eq("user_id", user).eq("mime_type", "application/pdf").eq("status", "completed")
    .is("deleted_at", null).is("part_of", null);
}

/** Sadece oturum sahibine giden seçim listesi. Konuşma, yanlış defteri veya sınav sonuçlarını taramaz. */
export async function materialChoices(db: SupabaseClient, user: string, kind: MaterialKind): Promise<Candidate[]> {
  if (kind === "document") {
    const { data, error } = await documents(db, user).order("created_at", { ascending: false }).limit(20);
    if (error) throw new Error("documents_unavailable");
    return (data ?? []).filter(d => isOwnedDocumentPath(d.storage_path, user, d.id))
      .map(d => ({ id: d.id, label: d.file_name }));
  }
  const sets = await db.from("flashcard_sets").select("id").eq("user_id", user)
    .order("created_at", { ascending: false }).limit(20);
  if (sets.error) throw new Error("sets_unavailable");
  if (!sets.data?.length) return [];
  const cards = await db.from("flashcards").select("id,front_text")
    .in("set_id", sets.data.map(s => s.id)).order("sort_order", { ascending: true }).limit(100);
  if (cards.error) throw new Error("cards_unavailable");
  return (cards.data ?? []).map(c => ({ id: c.id, label: c.front_text.slice(0, 120) }));
}

/** Önizleme, izin ve okuma aynı içeriğe bağlı. Depo yolu, dosya adı ve imzalı adres alıcıya gitmez. */
export async function readMaterial(db: SupabaseClient, user: string, kind: MaterialKind, id: string) {
  if (kind === "card") {
    const card = await db.from("flashcards").select("set_id").eq("id", id).maybeSingle();
    if (card.error) throw new Error("card_unavailable");
    if (!card.data) return null;
    const set = await db.from("flashcard_sets").select("id").eq("id", card.data.set_id).eq("user_id", user).maybeSingle();
    if (set.error) throw new Error("deck_unavailable");
    if (!set.data) return null;
    const { data, error } = await db.from("flashcards").select("front_text,back_text")
      .eq("set_id", set.data.id).eq("id", id).maybeSingle();
    if (error) throw new Error("card_unavailable");
    if (!data?.front_text.trim() || !data.back_text.trim()) return null;
    const material: Material = { kind, front: data.front_text, back: data.back_text };
    return { material, version: versionOf(user, id, set.data.id, material) };
  }
  const { data, error } = await documents(db, user).eq("id", id).maybeSingle();
  if (error) throw new Error("document_unavailable");
  if (!data || !isOwnedDocumentPath(data.storage_path, user, id) || !data.page_count || data.page_count > 50
    || (data.source_page_count != null && data.source_page_count !== data.page_count)) return null;
  const pageRows = await db.from("document_pages").select("page_number,clean_text,text_content")
    .eq("document_id", id).order("page_number", { ascending: true }).limit(51);
  if (pageRows.error) throw new Error("pages_unavailable");
  if (pageRows.data?.length !== data.page_count) return null;
  const pages = pageRows.data.map((row, i) => row.page_number === i + 1 ? (row.clean_text || row.text_content || "").trim() : "");
  if (pages.some(page => !page) || pages.join("").length > 100_000) return null;
  const material: Material = { kind, pages };
  return { material, version: versionOf(user, id, data.updated_at, material) };
}
