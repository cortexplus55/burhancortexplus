import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SOLVE_DOCUMENT_MISSING, solveImageProblem, solveImageProblemMessage, type SolveImageProblem } from "@/lib/solve/solve-image";
import { loadSolveDocumentImage, solveUploadDataUrl } from "@/lib/solve/solve-document-image";

/*
  Soru çözücünün iki ucu (`/api/ai/solve` ve kredisiz sayım `/api/ai/solve/detect`) fotoğrafı aynı yoldan alır:
  bilgisayardan seçilen dosya gövdede (`file`), telefondan (QR) gelen fotoğraf depoda (`documentId`, yalnız sahibine).
  Sınırlar ve cümleler `solve-image.ts`'te.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SolveImageRefusal = { status: 400; code: string; error: string };

export type PickedSolveImage =
  | { ok: true; uploaded: File | null; documentId: string | undefined }
  | { ok: false; refusal: SolveImageRefusal };

function problemRefusal(problem: SolveImageProblem): SolveImageRefusal {
  return { status: 400, code: `image_${problem}`, error: solveImageProblemMessage(problem) };
}

/** Formdan fotoğrafı seçer (dosya önce, yoksa telefondan gelen belge); dosyanın biçim ve boyunu denetler. */
export function pickSolveImage(form: FormData): PickedSolveImage {
  const file = form.get("file");
  const uploaded = file instanceof File && file.size > 0 ? file : null;
  const rawDocument = String(form.get("documentId") ?? "");
  const documentId = !uploaded && UUID.test(rawDocument) ? rawDocument : undefined;
  if (uploaded) {
    const problem = solveImageProblem(uploaded);
    if (problem) return { ok: false, refusal: problemRefusal(problem) };
  }
  return { ok: true, uploaded, documentId };
}

/** Seçilen fotoğrafı görüntü modeline hazırlar (data URL). Fotoğraf yoksa `imageDataUrl` boş. */
export async function loadSolveImage(
  service: SupabaseClient,
  userId: string,
  picked: Extract<PickedSolveImage, { ok: true }>,
): Promise<{ ok: true; imageDataUrl: string | undefined } | { ok: false; refusal: SolveImageRefusal }> {
  if (picked.uploaded) {
    const dataUrl = await solveUploadDataUrl(picked.uploaded);
    return dataUrl ? { ok: true, imageDataUrl: dataUrl } : { ok: false, refusal: problemRefusal("unsupported") };
  }
  if (picked.documentId) {
    const stored = await loadSolveDocumentImage(service, userId, picked.documentId);
    if (stored.ok) return { ok: true, imageDataUrl: stored.dataUrl };
    if (stored.reason === "not_found") {
      return { ok: false, refusal: { status: 400, code: "image_missing", error: SOLVE_DOCUMENT_MISSING } };
    }
    return { ok: false, refusal: problemRefusal(stored.reason === "too_large" ? "too_large" : "unsupported") };
  }
  return { ok: true, imageDataUrl: undefined };
}
