import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { splitNumberedQuestions } from "@/lib/solve/multi-question";

export const dynamic = "force-dynamic";

/** Okunan en çok sayfa (soru PDF'i birkaç sayfadır; uzun not kitabı soru listesi değildir). */
const PAGE_LIMIT = 20;

const bodySchema = z.object({ documentId: z.string().uuid() });

/**
 * Soru PDF'i (ya da Word / metin) → numaralı sorular (30 Kasım 2026, Sor ekranı orkestrasyonu). Salt okur: model ve
 * kredi yok. Belge yalnız sahibine açılır. İşlenmesi sürüyorsa `processing` döner (istemci kısa aralıkla yeniden sorar);
 * soru bulunamazsa boş liste (istemci belgeyle sohbete düşer). Sorular sonra soru çözücüye yazılı soru olarak gider.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "solve-questions", limit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, file_name, status, deleted_at")
    .eq("id", parsed.data.documentId)
    .maybeSingle();
  if (!doc || doc.deleted_at || doc.user_id !== userId) return errorResponse(404, "not_found");
  if (doc.status === "failed") return NextResponse.json({ state: "failed", questions: [] });

  const { data: pages } = await service
    .from("document_pages")
    .select("page_number, clean_text, text_content")
    .eq("document_id", parsed.data.documentId)
    .order("page_number", { ascending: true })
    .limit(PAGE_LIMIT);
  const text = (pages ?? [])
    .map((page) => String(page.clean_text || page.text_content || "").trim())
    .filter(Boolean)
    .join("\n");
  if (!text) {
    return NextResponse.json({ state: doc.status === "completed" ? "ready" : "processing", questions: [] });
  }
  if (doc.status !== "completed" && !(pages ?? []).length) {
    return NextResponse.json({ state: "processing", questions: [] });
  }
  return NextResponse.json({
    state: doc.status === "completed" ? "ready" : "processing",
    fileName: doc.file_name ?? null,
    questions: splitNumberedQuestions(text),
  });
}
