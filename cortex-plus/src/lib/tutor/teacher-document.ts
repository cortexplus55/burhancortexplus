import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

type MessageSource = { role: string; citations: unknown };

type TeacherDocument =
  | { status: "selected"; documentId: string; documentTitle?: string; documentsOnly: boolean; pdfIntro?: true }
  | { status: "unavailable" }
  | null;

/**
 * Yalnız son turun açık belge seçimi geçerlidir. Normal alıntılar otomatik aramadan
 * gelebilir. Hazırlığın belgelerini de tek tek seçilmiş dosya saymıyoruz.
 */
export async function loadTeacherDocument(
  client: SupabaseClient,
  userId: string,
  directId: string | undefined,
  latest?: MessageSource,
): Promise<TeacherDocument> {
  let documentId = directId;
  let documentsOnly = false;
  let pdfIntro = false;
  if (documentId === undefined) {
    if (!latest || !Array.isArray(latest.citations)) return null;
    const markers = latest.citations.filter(value =>
      (value?.kind === "typed_source" && latest.role === "assistant") ||
      (value?.kind === "voice_source" && (latest.role === "assistant" || latest.role === "user")),
    );
    if (!markers.length || markers.every(marker => marker.prepId != null)) return null;
    const [marker] = markers;
    if (markers.length !== 1 || marker.prepId !== null ||
      (marker.sourceMode !== "mixed" && marker.sourceMode !== "only")) return { status: "unavailable" };
    documentId = marker.documentId;
    documentsOnly = marker.sourceMode === "only";
    pdfIntro = marker.kind === "typed_source" && !documentsOnly && marker.pdfIntro === true;
  }
  const parsed = z.string().uuid().safeParse(documentId);
  if (!parsed.success) return { status: "unavailable" };
  const id = parsed.data.toLowerCase();
  const { data, error } = await client.from("documents").select("id, file_name")
    .eq("id", id).eq("user_id", userId).eq("status", "completed").is("deleted_at", null).maybeSingle();
  if (error || data?.id !== id) return { status: "unavailable" };
  const name = typeof data.file_name === "string"
    ? data.file_name.split(/[\\/]/).at(-1)?.replace(/[\p{Cc}\p{Cf}]/gu, "").trim() : undefined;
  const documentTitle = name && name.length > 60 ? name.slice(0, 46) + "…" + name.slice(-12) : name;
  return { status: "selected", documentId: id, documentTitle, documentsOnly, ...(pdfIntro ? { pdfIntro: true } : {}) };
}
