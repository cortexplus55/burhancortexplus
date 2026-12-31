import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isOwnedDocumentStoragePath } from "@/lib/documents/storage-path";
import { preflightPdfPages } from "@/lib/documents/extract-text";
import { getDocumentLimits } from "@/lib/documents/document-limits";
import { AdminCheckError } from "@/lib/auth/roles";
import { userFacingIngestionMessage } from "@/lib/documents/ingestion-errors";
import { DOCUMENT_MAX_PAGES } from "@/lib/credits/config";
import { DOCUMENT_TOO_LARGE_WARNING, affordablePages, documentSummary } from "@/lib/documents/document-charge-preview";
import { creditTariff } from "@/lib/credits/tariff";
import { spendableCredits } from "@/lib/credits/spendable-server";

const bodySchema = z.object({ documentId: z.string().uuid() });

/** ~seconds per OCR page for ETA (conservative). */
const SECONDS_PER_SCAN_PAGE = 8;

/**
 * Belge ön kontrolü (yalnız bilgi verir). Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): belge başına tek kesinti,
 * tutar toplam sayfanın kademesi (`documentUploadCost`: 1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10 Kredi; metin
 * sayfası, fotoğraf ve taranmış sayfa aynı sayılır). 150 sayfayı aşan belge reddedilmez: öğrenci en çok 150 sayfalık
 * aralık seçer (`creditUse.pagesAffordable` 150'yi geçmez). Asıl kesinti okumanın ilk adımında (`pdf-ingestion.ts`).
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "doc-preflight", limit: 60, dailyLimit: 400 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, mime_type, storage_path, status, part_of")
    .eq("id", parsed.data.documentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!doc) return errorResponse(404, "not_found");
  if (doc.user_id !== userId) return errorResponse(403, "forbidden");

  let limits;
  try {
    limits = await getDocumentLimits(service, userId);
  } catch (error) {
    if (error instanceof AdminCheckError) {
      return NextResponse.json({
        code: "admin_check_failed",
        error: userFacingIngestionMessage("admin_check_failed"),
        retryable: true,
      }, { status: 503 });
    }
    throw error;
  }
  const quota = {
    unlimited: limits.unlimited,
    limit: limits.scanPagesPerMonth,
    used: limits.scanPagesUsed,
    remaining: limits.scanPagesRemaining,
    tier: limits.tier,
  };

  if (doc.mime_type !== "application/pdf") {
    // Fotoğraf tek sayfa; Word / sunu / metin ön tahminde 1 sayfa (gerçek sayfa okununca kademe kesinleşir).
    const photo = String(doc.mime_type ?? "").startsWith("image/");
    const document = documentSummary(1);
    return NextResponse.json({
      freePages: null,
      creditUse: await documentCreditUse(service, userId, 1),
      pageCount: 1,
      scannedPages: photo ? 1 : 0,
      textPages: photo ? 0 : 1,
      document,
      estimatedCredits: document.credits,
      quota,
      fits: true,
      estimatedMinutes: 1,
    });
  }

  if (!isOwnedDocumentStoragePath(doc.storage_path, userId, doc)) {
    console.error("storage_path_mismatch", { documentId: doc.id });
    return errorResponse(404, "not_found");
  }
  const { data: file, error: downloadError } = await service.storage
    .from("documents")
    .download(doc.storage_path);
  if (downloadError || !file) {
    return NextResponse.json({
      code: "download_failed",
      error: userFacingIngestionMessage("download_failed"),
      retryable: true,
    }, { status: 503 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // Şifreli ya da bozuk PDF ön kontrolde 500'e düşüyordu (31 Ekim 2026): öğrenci nedenini ve ne yapacağını görsün.
  let counts: Awaited<ReturnType<typeof preflightPdfPages>>;
  try {
    counts = await preflightPdfPages(buffer);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "encrypted_pdf" || code === "corrupt_pdf") {
      return NextResponse.json({ code, error: userFacingIngestionMessage(code), retryable: false }, { status: 422 });
    }
    throw error;
  }

  await service
    .from("documents")
    .update({ page_count: counts.pageCount })
    .eq("id", doc.id)
    .eq("user_id", userId);

  const document = documentSummary(counts.pageCount);
  const remaining = limits.scanPagesRemaining;
  const fits =
    limits.unlimited ||
    remaining == null ||
    counts.scannedPages <= remaining;

  const estimatedMinutes = Math.max(
    1,
    Math.ceil((Math.min(counts.scannedPages, DOCUMENT_MAX_PAGES) * SECONDS_PER_SCAN_PAGE) / 60),
  );

  return NextResponse.json({
    freePages: null,
    creditUse: await documentCreditUse(service, userId, counts.pageCount),
    pageCount: counts.pageCount,
    completedPdf: doc.status === "completed",
    scanPricing: (await creditTariff(service, userId)) === "v2",
    // Upper bound: pages without a text layer. Truly blank pages are counted
    // here but ingestion does not charge quota for them.
    scannedPages: counts.scannedPages,
    textPages: counts.textPages,
    document,
    // Belgenin tek kredisi (kademe). 150 sayfayı aşan belgede seçilecek aralığın en yüksek kademesi.
    estimatedCredits: document.credits,
    ...(document.tooLarge ? { warning: DOCUMENT_TOO_LARGE_WARNING, maxPages: DOCUMENT_MAX_PAGES } : {}),
    scannedPagesNote:
      "Ön kontrol metin katmanı olmayan sayfaları tarama sayar; gerçekten boş sayfalar sayılmaz.",
    quota,
    fits,
    estimatedMinutes,
  });
}

async function documentCreditUse(
  service: Parameters<typeof spendableCredits>[0],
  userId: string,
  pages: number,
): Promise<{ percent: number; pagesAffordable: number | null }> {
  const balance = await spendableCredits(service, userId).catch(() => Number.POSITIVE_INFINITY);
  return { percent: 0, pagesAffordable: affordablePages(balance, pages) };
}
