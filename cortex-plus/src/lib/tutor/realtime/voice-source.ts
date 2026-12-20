import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { prepSourceDocumentIds } from "@/lib/learning/prep-source";
import { CONVERSATION_PREPS_TABLE } from "@/lib/tutor/conversation-groups";
import type { VoiceSourceMode } from "./config";

/** Oturum açılırken sabitlenir. Tur gövdeleri bu listeye belge ekleyemez. */
export type VoiceSource = {
  mode: VoiceSourceMode;
  documentIds: string[];
};

export type VoiceSourceSelection = {
  prepId: string | null;
  documentId?: string | null;
  sourceMode?: VoiceSourceMode;
};

type SourceRow = { document_id?: unknown; source_document_ids?: unknown };

/** Boş liste hiçbir zaman hesaptaki bütün dosyalar anlamına gelmez. */
export async function resolveVoiceSource(
  service: SupabaseClient,
  userId: string,
  selection: VoiceSourceSelection,
  ownedPrep: SourceRow | null,
): Promise<VoiceSource> {
  const mode = selection.sourceMode ?? (selection.prepId || selection.documentId ? "mixed" : "general");
  const empty: VoiceSource = { mode, documentIds: [] };
  if (mode === "general") return empty;
  const prepIds = prepSourceDocumentIds({
    documentId: typeof ownedPrep?.document_id === "string" ? ownedPrep.document_id : null,
    sourceDocumentIds: Array.isArray(ownedPrep?.source_document_ids) ? ownedPrep.source_document_ids : [],
  });
  const selected = selection.documentId;
  if (selected && selection.prepId && !prepIds.includes(selected)) return empty;
  const ids = selected ? [selected] : prepIds;
  if (!ids.length) return empty;

  // Hazırlık öğrencinin olsa da silinmiş, bekleyen ya da başka hesaba ait bir belgeyi alma.
  const { data, error } = await service.from("documents").select("id")
    .eq("user_id", userId).is("deleted_at", null).eq("status", "completed").in("id", ids);
  if (error || !Array.isArray(data)) return empty;
  const owned = new Set(data.map(row => String(row.id)));
  return { ...empty, documentIds: ids.filter(id => owned.has(id)) };
}

/** Eski hazırlıktan gelen alıntıları yeni konuşmanın bilgisi gibi kullanma. */
export async function sameVoiceConversation(
  service: SupabaseClient,
  userId: string,
  conversationId: string,
  prepId: string | null,
): Promise<boolean> {
  const { data, error } = await service.from(CONVERSATION_PREPS_TABLE).select("prep_id")
    .eq("user_id", userId).eq("conversation_id", conversationId).maybeSingle();
  return !error && (data?.prep_id ?? null) === prepId;
}
