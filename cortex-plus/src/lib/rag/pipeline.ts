import "server-only";
import type { UsageTrace } from "@/lib/billing/usage-meter";
import { extractText } from "@/lib/documents/extract-text";
import {
  extractImagePages,
  extractImageText,
  isImageDocument,
  type ModelUsage,
} from "@/lib/documents/extract-image-text";
import { visionReadyImage } from "@/lib/documents/vision-image";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import { BLANK_INK_RATIO, MAX_SCAN_PAGES, renderPdfPages } from "@/lib/documents/render-pdf-pages";
import {
  extractOfficePackage,
  isOfficeDocument,
  type OfficeEmbeddedImage,
} from "@/lib/documents/extract-office-text";
import { attachOfficeFigures } from "@/lib/documents/office-figures";
import { fillLateOfficeFigures, splitOfficeFigures } from "@/lib/documents/office-head-start";
import { after } from "next/server";
import {
  claimPhotoPages,
  planTier,
  releasePhotoPages,
} from "@/lib/documents/photo-quota";
import { recordUsage, type UsageCode } from "@/lib/credits/service";
import { isOwnedDocumentStoragePath } from "@/lib/documents/storage-path";
import { PHOTO_ABUSE_CODE, photoAbuseBlocked, recordUnreadablePhoto } from "@/lib/billing/photo-abuse-guard";
import { cloneDocumentContent, ensureDocumentEmbeddings, findDuplicateSource, sha256Hex, stampDocumentSha } from "@/lib/documents/document-dedup";
import { recordAbuse } from "@/lib/abuse/record";
import { chunkText } from "@/lib/rag/chunk";
export { chunkText } from "@/lib/rag/chunk";
export { extractText } from "@/lib/documents/extract-text";
import { openaiClient } from "@/lib/ai/openai-client";
import { contentMatchesMime } from "@/lib/documents/store-upload";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import {
  isFeatureEnabled,
  PDF_LEARNING_V2_FLAG,
} from "@/lib/admin/feature-flags";
import { logOpsEvent } from "@/lib/observability/ops-log";
import { mapExtractFailure, userMessageForProcessError } from "@/lib/documents/process-user-message";

export const EMBEDDING_MODEL = "text-embedding-3-small";

/** Gömme kullanımının kaydı: kimin hesabına ve hangi iş koduyla (`ai_usage_events`). */
export type EmbeddingUsage = { service: SupabaseClient; userId: string; actionCode: UsageCode; reservationId?: string | null; context?: Pick<UsageTrace, "operation" | "turn" | "basis"> };

/** Gömme isteğinin süre sınırı: SDK varsayılanı (10 dk, 2 yeniden deneme) belge işlemeyi fonksiyon ömrü boyunca askıda bırakıyordu. */
export const EMBEDDING_TIMEOUT_MS = 30_000;

export async function embedTexts(texts: string[], usage?: EmbeddingUsage): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (!env.OPENAI_API_KEY) throw new Error("embedding_unavailable");
  const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: EMBEDDING_TIMEOUT_MS, maxRetries: 1 });
  const meter = async (outcome: "completed" | "failed", tokensIn: number, response?: string) => {
    if (!usage) return;
    try {
      await recordUsage(usage.service, {
        userId: usage.userId, actionCode: usage.actionCode, model: EMBEDDING_MODEL,
        tokensIn, tokensOut: 0, reservationId: usage.reservationId,
        trace: { ...usage.context, stage: "embedding", response, outcome },
      });
    } catch {
      console.warn("embedding_usage_record_failed");
    }
  };
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: texts,
  }).catch(async error => {
    await meter("failed", 0);
    throw error;
  });
  await meter("completed", Number(response.usage?.prompt_tokens ?? 0), response._request_id ?? undefined);
  const ordered = [...response.data].sort((a, b) => a.index - b.index);
  if (ordered.length !== texts.length || ordered.some((item, index) => item.index !== index || !item.embedding?.length || item.embedding.some((n) => !Number.isFinite(n)))) {
    throw new Error("embedding_incomplete");
  }
  return ordered.map((item) => item.embedding);
}

export async function processDocument(
  service: SupabaseClient,
  documentId: string,
  options?: {
    deferTopicMap?: boolean;
    /** Sunu/Word belgesinin arkada okunan resimleri (`office-head-start.ts`). Merkezi Kredi: ayrı ücret yok. */
    onLateScanPages?: (pages: number) => Promise<void>;
    /**
     * Merkezi Kredi (3 Aralık 2026): belgenin sayfası belli olunca TEK kesinti (`DOCUMENT_UPLOAD`, sayfa kademesi).
     * Kod döndürürse (yetersiz kredi, 150 sayfa sınırı) belge işlenmez.
     */
    chargePages?: (pages: number) => Promise<{ ok: true } | { ok: false; code: string }>;
  },
): Promise<{
  ok: boolean;
  chunks: number;
  error?: string;
  /** Öğrenciye söylenecek, hata olmayan durum — örn. uzun belge kesildi. */
  notice?: string;
  topicMap?: { ok: boolean; topics: number; coverageStatus?: string };
  pageCount?: number;
  /** OCR ile okunan (taranmış/fotoğraf) sayfa sayısı — sayfa başına ek kredi. */
  scannedPages?: number;
  /** Konu haritası bu istekte çalışmadı; sonraki tur sürdürür. */
  deferred?: boolean;
}> {
  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, storage_path, mime_type, part_of")
    .eq("id", documentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!doc) return { ok: false, chunks: 0, error: "not_found" };
  if (!isOwnedDocumentStoragePath(doc.storage_path, String(doc.user_id), { id: documentId, part_of: doc.part_of })) {
    console.error("storage_path_mismatch", { documentId });
    return { ok: false, chunks: 0, error: "not_found" };
  }

  const fail = async (code: string) => {
    const message = userMessageForProcessError(code);
    logOpsEvent("document_parse_failed", { documentId, code });
    await service
      .from("documents")
      .update({ status: "failed", error_message: message })
      .eq("id", documentId);
    await service
      .from("processing_jobs")
      .update({ status: "failed", error_message: message })
      .eq("document_id", documentId);
    return { ok: false, chunks: 0, error: code };
  };

  await service
    .from("processing_jobs")
    .update({ status: "processing", progress: 0, error_message: null })
    .eq("document_id", documentId);

  const download = await service.storage
    .from("documents")
    .download(doc.storage_path);

  if (download.error || !download.data) return fail("download_failed");

  const userId = doc.user_id as string;

  /**
   * Bu belgenin yaktığı fotoğraf sayfası kotası.
   *
   * `try` bloğunun DIŞINDA duruyor: beklenmeyen bir hata da kota yakmamalı.
   * İçeride olsaydı `catch` ona erişemez ve düşen her istek öğrencinin
   * hakkından bir sayfa götürürdü.
   */
  let claimedPages = 0;
  const failAndRelease = async (message: string) => {
    if (claimedPages) {
      await releasePhotoPages(service, userId, claimedPages);
      claimedPages = 0;
    }
    return fail(message);
  };

  try {
  const buffer = Buffer.from(await download.data.arrayBuffer());
  // İmzalı yükleme baytları sunucudan geçirmez: içerik ilk okunduğu yerde türüyle karşılaştırılır (güvenlik denetimi,
  // 4 Aralık 2026). Uyuşmayan dosya hiçbir modele ve kredi hattına gitmez.
  if (!contentMatchesMime(String(doc.mime_type ?? ""), buffer)) return failAndRelease("unsupported_type");

  /*
    Aynı belgeyi tekrar okumama (5 Kasım 2026, lansman zırhı): yüklenen baytların SHA-256'sı daha önce bitmiş bir
    belgeyle aynıysa (aynı öğrenci ya da sınıftaki başka öğrenci) görüntü okuma ve gömme çağrısı yapılmaz; sayfa,
    parça ve gömmeler veritabanında kopyalanır. Göç yoksa ya da kopya çıkmazsa eski yol aynen sürer.
  */
  const sha256 = sha256Hex(buffer);
  await stampDocumentSha(service, documentId, sha256);
  const duplicate = await findDuplicateSource(service, { sha256, excludeId: documentId, userId });
  if (duplicate) {
    // Merkezi Kredi (3 Aralık 2026): öğrencinin kendi daha önce işlenmiş belgesinin aynısı 0 Kredi; başkasının belgesinin
    // kopyası belgenin kademeli ücretini öder (okuma ve gömme yapılmasa da).
    if (duplicate.userId !== userId && options?.chargePages) {
      const charged = await options.chargePages(Math.max(1, duplicate.pageCount));
      if (!charged.ok) return failAndRelease(charged.code);
    }
    const cloned = await cloneDocumentContent(service, { sourceId: duplicate.id, targetId: documentId });
    if (cloned && cloned.pages > 0) {
      await service.from("document_topic_nodes").delete().eq("document_id", documentId);
      await service.from("document_coverage_reports").delete().eq("document_id", documentId);
      // Kaynağın gömmeleri tahliye edilmişse yalnız gömme çağrısı (OCR yok).
      const embedded = cloned.embeddings < cloned.chunks ? await ensureDocumentEmbeddings(service, documentId, embedTexts) : 0;
      console.info("pipeline_timing", {
        documentId, stage: "dedup_clone", source: duplicate.id, pages: cloned.pages, chunks: cloned.chunks, embeddings: cloned.embeddings + embedded,
      });
      const reset = { topic_map_status: "none", topic_map_error: null, topic_map_updated_at: null, error_message: null, page_count: cloned.pages };
      if (options?.deferTopicMap) {
        const { error: deferError } = await service.from("documents").update({ status: "processing", ...reset }).eq("id", documentId);
        if (deferError) return fail("completion_update_failed");
        await service.from("processing_jobs").update({ status: "processing", progress: 40, error_message: null }).eq("document_id", documentId);
        return { ok: true, chunks: cloned.chunks, pageCount: cloned.pages, scannedPages: 0, deferred: true };
      }
      const { error: completedError } = await service.from("documents").update({ status: "completed", ...reset }).eq("id", documentId);
      if (completedError) return fail("completion_update_failed");
      await service.from("processing_jobs").update({ status: "completed", progress: 100 }).eq("document_id", documentId);
      return { ok: true, chunks: cloned.chunks, pageCount: cloned.pages, scannedPages: 0 };
    }
  }

  /*
    Görüntüden okuma iki yerden giriyor: yüklenen fotoğraf ve METİN KATMANI
    OLMAYAN PDF.

    İkincisi 18 Eylül 2026'da geldi. Tarayıcıdan ya da telefondan çıkmış bir
    ders notu PDF'inde metin katmanı yok; `extractText` boş dönüyordu ve
    öğrenci "metin katmanı olan bir PDF deneyin" uyarısı alıyordu. Türkiye'de
    dolaşan ders PDF'lerinin büyük kısmı tam olarak bu.

    KOTA BURADA İŞLİYOR, uçta değil. Sebebi: bir belgenin kaç fotoğraf
    sayfası yakacağını ancak burada biliyoruz — PDF'in metin katmanı olup
    olmadığı açılmadan belli olmuyor. Uç noktada tahmin etmek, taranmış bir
    PDF'i ya bedavaya geçirir ya da metin katmanı olan bir PDF'ten haksız
    yere kota keserdi.
  */
  const claim = async (count: number): Promise<boolean> => {
    if (count <= 0) return true;
    const tier = await planTier(service, userId);
    const ok = await claimPhotoPages(service, userId, count, tier);
    if (ok) claimedPages += count;
    return ok;
  };

  // Okunamayan denemenin faturası da bize geliyor; her deneme kendi modeliyle
  // kayda geçer, yoksa kademeli okumanın gerçek bedeli görünmez.
  const recordVision = (usage: ModelUsage[]) => {
    for (const entry of usage) {
      if (!entry.tokensIn && !entry.tokensOut) continue;
      void recordUsage(service, {
        userId,
        actionCode: "DOCUMENT_PAGE_PROCESS",
        model: entry.model,
        tokensIn: entry.tokensIn,
        tokensOut: entry.tokensOut,
      });
    }
  };

  const reportBlocked = () => {
    void recordAbuse({
      signal: "moderation",
      severity: "high",
      scope: "document-image",
      userId,
      // Görselin kendisi kaydedilmiyor; hangi belgede olduğu yeterli.
      metadata: { documentId },
    });
  };

  let pages: string[];
  let notice: string | undefined;
  /** Kota yüzünden okunmayan gömülü resim. Belge metni yine kaydolur. */
  let officeSkipped = 0;
  /** Arkada okunacak sunu/Word resimleri: kotası alındı, ücreti okununca kesilir. */
  let lateOffice: { basePages: string[]; tail: OfficeEmbeddedImage[]; fast: boolean; pageNumberOf: Map<number, number> } | null = null;

  if (isImageDocument(doc.mime_type)) {
    // Lansman zırhı (5 Kasım 2026): ücretsiz hesapta aynı gün 3 okunamayan fotoğraftan sonra yeni fotoğraf okunmaz.
    if (await photoAbuseBlocked(service, userId)) return fail(PHOTO_ABUSE_CODE);
    if (!(await claim(1))) return fail("photo_quota_exhausted");

    const prepared = await visionReadyImage(buffer, doc.mime_type);
    if (!prepared) {
      await recordUnreadablePhoto(userId);
      return failAndRelease("image_unreadable");
    }
    // Ücretli hesapta ve kurucuda hızlı işlem (31 Ekim 2026): telefon fotoğrafı 18-20 sn → 8-9 sn.
    const read = await extractImageText(prepared.buffer, prepared.mimeType, { fast: await fastAllowedFor(service, userId) });
    recordVision(read.usage);

    if (read.reason === "blocked") {
      reportBlocked();
      return failAndRelease("image_blocked");
    }
    if (!read.ok || !read.pages.length) {
      if (read.reason === "too_large") return failAndRelease("image_too_large");
      await recordUnreadablePhoto(userId);
      return failAndRelease("image_unreadable");
    }
    pages = read.pages;
  } else if (isOfficeDocument(doc.mime_type)) {
    /*
      Metin XML'den gelir. ppt/media ve word/media resimleri slayt/sayfa ile
      eşlenir ve taranmış sayfa gibi okunur: kota resim başına, ücret
      DOCUMENT_SCAN_PAGE. Kota dolunca metin kaydolur, resim atlanır.
    */
    const read = extractOfficePackage(buffer, doc.mime_type);
    if (!read.ok) {
      return fail(read.reason === "too_large" ? "office_too_large" : "office_unreadable");
    }
    const claimedImages: OfficeEmbeddedImage[] = [];
    for (const image of read.images) {
      if (!(await claim(1))) {
        officeSkipped += 1;
        continue;
      }
      claimedImages.push(image);
    }
    // Paralel ve (ücretli hesapta) hızlı işlemle (31 Ekim 2026): 40 resimli sunu sırayla ~10 dk sürüyordu.
    // Çok resimli belgede yalnız ilk slaytların ve yazısız slaytların resimleri beklerken okunur; kalanı arkada.
    const fast = await fastAllowedFor(service, userId);
    const split = splitOfficeFigures(read.pages, claimedImages);
    const attached = await attachOfficeFigures(read.pages, split.head, {
      fast,
      deadlineMs: Date.now() + 240_000,
    });
    recordVision(attached.usage);
    const missed = split.head.length - attached.readCount;
    if (missed > 0) {
      await releasePhotoPages(service, userId, missed);
      claimedPages -= missed;
    }
    if (attached.blocked) reportBlocked();
    const kept = attached.pages.map((text, index) => ({ text, index })).filter((page) => page.text.trim().length > 0);
    pages = kept.map((page) => page.text);
    if (split.tail.length) {
      lateOffice = {
        basePages: attached.pages,
        tail: split.tail,
        fast,
        pageNumberOf: new Map(kept.map((page, position) => [page.index, position + 1])),
      };
    }
    if (!pages.length) {
      if (officeSkipped > 0 && officeSkipped === read.images.length) return fail("photo_quota_exhausted");
      return failAndRelease(attached.blocked ? "image_blocked" : "office_unreadable");
    }
  } else {
    let extracted;
    try {
      extracted = await extractText(buffer, doc.mime_type);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "encrypted_pdf") return fail("encrypted_pdf");
      return fail(mapExtractFailure(msg));
    }

    if (extracted.ok && extracted.pages.length) {
      pages = extracted.pages;
    } else if (doc.mime_type === "application/pdf") {
      /*
        Metin katmanı yok — taranmış say ve sayfaları çizerek oku.

        Çizim bize hiçbir şeye mal olmuyor (model çağrısı yok), o yüzden kota
        ÇİZİMDEN SONRA isteniyor: kaç sayfa okunacağını ancak o zaman
        biliyoruz ve öğrenci gerçekten okunacak sayfa kadar ödüyor.
      */
      const images: Buffer[] = [];
      const scanOrdinals: number[] = [];
      let start = 1;
      let total = 1;
      while (start <= total) {
        const rendered = await renderPdfPages(buffer, MAX_SCAN_PAGES, start);
        total = Math.max(rendered.total, 1);
        for (const page of rendered.pages) {
          if (page.scanRenderFailed) continue;
          if (page.inkRatio < BLANK_INK_RATIO && !page.hasImageContent) continue;
          images.push(page.image);
          scanOrdinals.push(page.pageNumber);
        }
        if (!rendered.pages.length) break;
        start += rendered.pages.length;
      }
      if (!images.length) return fail("text_extraction_unsupported");

      if (!(await claim(images.length))) {
        return fail("photo_quota_exhausted");
      }

      const read = await extractImagePages(images, "image/jpeg", { scanOrdinals, fast: await fastAllowedFor(service, userId) });
      recordVision(read.usage);

      if (read.blocked) {
        reportBlocked();
        return failAndRelease("image_blocked");
      }
      if (!read.readCount) return failAndRelease("scan_unreadable");

      /*
        Okunamayan tek sayfa belgeyi düşürmüyor ama boş sayfa da kaydedilmiyor:
        gömülü boş bir parça, alakasız sorularda bağlam diye geri gelirdi.
      */
      pages = read.pages.filter((page) => page.trim().length > 0);

      // Okunamayan sayfalar kota yakmasın.
      const unread = images.length - read.readCount;
      if (unread > 0) {
        await releasePhotoPages(service, userId, unread);
        claimedPages -= unread;
      }

      if (total > images.length && read.readCount < total) {
        notice = `${total} sayfalık belgenin ${read.readCount} sayfası okundu.`;
      }
    } else {
      return fail("text_extraction_unsupported");
    }
  }

  // Merkezi Kredi (3 Aralık 2026): ücretsiz sayfa sınırı kalktı. Belge, sayfası belli olunca tek kesintiyle ücretlenir.
  const sourcePages = pages.length;
  if (options?.chargePages) {
    const charged = await options.chargePages(pages.length);
    if (!charged.ok) return failAndRelease(charged.code);
  }

  await service
    .from("documents")
    .update({
      status: "processing",
      page_count: pages.length,
      source_page_count: sourcePages,
      ...(officeSkipped > 0 ? { scan_pages_skipped: officeSkipped } : {}),
    })
    .eq("id", documentId);

  // A request can be interrupted after writing only part of the derived data.
  // Retrying starts from a clean derived-data set; the source file stays intact.
  const { error: cleanupError } = await service
    .from("document_pages")
    .delete()
    .eq("document_id", documentId);
  if (cleanupError) return failAndRelease("cleanup_failed");

  // Topic links cascade from pages; clear topic nodes so rebuilds never orphan.
  await service
    .from("document_topic_nodes")
    .delete()
    .eq("document_id", documentId);
  await service
    .from("document_coverage_reports")
    .delete()
    .eq("document_id", documentId);
  await service
    .from("documents")
    .update({
      topic_map_status: "none",
      topic_map_error: null,
      topic_map_updated_at: null,
    })
    .eq("id", documentId);

  let chunkIndex = 0;
  const allChunks: { pageId: string; content: string }[] = [];

  for (const [pageNumber, pageText] of pages.entries()) {
    const { data: page, error: pageError } = await service
      .from("document_pages")
      .insert({
        document_id: documentId,
        page_number: pageNumber + 1,
        text_content: pageText.slice(0, 200000),
      })
      .select("id")
      .single();

    if (pageError || !page) {
      console.error("document page insert failed", { code: pageError?.code });
      return failAndRelease("page_insert_failed");
    }

    for (const content of chunkText(pageText)) {
      allChunks.push({ pageId: page.id, content });
    }
  }

  if (!allChunks.length) return failAndRelease("empty_content");

  // Tek seferde gömmek uzun belgede isteği zaman aşımına bırakıyordu.
  const EMBED_BATCH = 24;
  const embeddings: number[][] = [];
  for (let offset = 0; offset < allChunks.length; offset += EMBED_BATCH) {
    const slice = allChunks.slice(offset, offset + EMBED_BATCH).map((chunk) => chunk.content);
    embeddings.push(...(await embedTexts(slice, { service, userId, actionCode: "DOCUMENT_PAGE_PROCESS" })));
  }

  for (const [index, chunk] of allChunks.entries()) {
    const { data: inserted, error: chunkError } = await service
      .from("document_chunks")
      .insert({
        document_id: documentId,
        page_id: chunk.pageId,
        chunk_index: chunkIndex++,
        content: chunk.content,
        token_count: Math.ceil(chunk.content.length / 4),
      })
      .select("id")
      .single();

    if (chunkError || !inserted) return failAndRelease("chunk_insert_failed");

    const vector = embeddings[index];
    if (inserted && vector) {
      const { error: embeddingError } = await service.from("document_embeddings").insert({
        chunk_id: inserted.id,
        embedding: vector as unknown as string,
      });
      if (embeddingError) return failAndRelease("embedding_insert_failed");
    }
  }

  // Arkada okunacak resimler: kotaları alındı ama ücretleri yalnız okunanlar için (okunmayanın kotası geri verilir).
  const lateClaimed = lateOffice?.tail.length ?? 0;
  if (lateOffice) {
    const late = lateOffice;
    const run = async () => {
      try {
        const filled = await fillLateOfficeFigures(service, {
          documentId,
          basePages: late.basePages,
          pageNumberOf: late.pageNumberOf,
          tail: late.tail,
          fast: late.fast,
          embed: embedTexts,
        });
        recordVision(filled.usage);
        if (filled.blocked) reportBlocked();
        const unread = late.tail.length - filled.readCount;
        if (unread > 0) await releasePhotoPages(service, userId, unread);
        if (filled.readCount > 0) await options?.onLateScanPages?.(filled.readCount);
        console.info(JSON.stringify({ event: "office_late_figures", documentId, tail: late.tail.length, read: filled.readCount, pages: filled.updatedPages }));
      } catch (error) {
        await releasePhotoPages(service, userId, late.tail.length).catch(() => undefined);
        console.error("office_late_figures_failed", { documentId, cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
      }
    };
    try {
      after(run);
    } catch {
      void run();
    }
  }

  if (options?.deferTopicMap) {
    const { error: deferError } = await service
      .from("documents")
      .update({ status: "processing", error_message: null, page_count: pages.length })
      .eq("id", documentId);
    if (deferError) return failAndRelease("completion_update_failed");
    await service
      .from("processing_jobs")
      .update({ status: "processing", progress: 40, error_message: null })
      .eq("document_id", documentId);
    return {
      ok: true,
      chunks: allChunks.length,
      notice,
      pageCount: pages.length,
      scannedPages: claimedPages - lateClaimed,
      deferred: true,
    };
  }

  const { error: completedError } = await service
    .from("documents")
    .update({ status: "completed", error_message: null })
    .eq("id", documentId);
  if (completedError) return failAndRelease("completion_update_failed");
  await service
    .from("processing_jobs")
    .update({ status: "completed", progress: 100 })
    .eq("document_id", documentId);

  if (!(await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG))) {
    console.info(JSON.stringify({
      event: "teacher_analysis",
      documentId,
      status: "not_started",
      error: "pdf_learning_v2_off",
    }));
  }
  // With v2 on, the topic map is built by the course pipeline (process route).

  return { ok: true, chunks: allChunks.length, notice, pageCount: pages.length, scannedPages: claimedPages - lateClaimed };
  } catch (error) {
    console.error("document processing failed", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return failAndRelease("processing_failed");
  }
}

/**
 * Alakasız sorularda bağlam enjekte etmemek için taban eşik.
 *
 * Ölçüm: kaynak içi sorular 0,35-0,38; tamamen alakasız bir soru 0,20 verdi.
 * Eşik bunları ayırıyor. Ayıramadığı şey, konuya yakın ama belgede olmayan
 * soru — o da 0,35 civarı veriyor. Kaynak dışına çıkıldığını söylemek eşiğin
 * değil, prompt'un işi.
 */
export const MIN_CHUNK_SIMILARITY = 0.25;

export type DocumentMatch = {
  chunkId: string;
  documentId: string;
  content: string;
  documentName: string;
  similarity: number;
  pageNumber: number | null;
  chunkIndex: number | null;
};

export async function searchDocumentChunks(
  service: SupabaseClient,
  userId: string,
  query: string,
  limit = 5,
  options: { documentId?: string | null; minSimilarity?: number } = {},
): Promise<DocumentMatch[]> {
  // Arama sohbetin ve öğretmenin bağlamı için yapılır; gider sohbet koduyla kayda geçer.
  const [embedding] = await embedTexts([query], { service, userId, actionCode: "AI_CHAT_STANDARD" });
  if (!embedding) return [];

  const { data, error } = await service.rpc("match_document_chunks", {
    p_user_id: userId,
    p_query_embedding: embedding as unknown as string,
    p_match_count: limit,
    p_min_similarity: options.minSimilarity ?? MIN_CHUNK_SIMILARITY,
    p_document_id: options.documentId ?? null,
  });
  if (error) throw new Error("retrieval_unavailable");

  return (data ?? []).map(mapChunkRow);
}

type ChunkRow = {
  chunk_id: string;
  document_id: string;
  content: string;
  file_name: string;
  similarity: number;
  page_number?: number | null;
  chunk_index?: number | null;
};

function mapChunkRow(row: ChunkRow): DocumentMatch {
  return {
    chunkId: row.chunk_id,
    documentId: row.document_id,
    content: row.content,
    documentName: row.file_name,
    similarity: Number(row.similarity ?? 0),
    pageNumber: row.page_number ?? null,
    chunkIndex: row.chunk_index ?? null,
  };
}

/**
 * Bir gömme, hazırlıktaki her belge. Tek belgede aramak çok dosyalı
 * hazırlıkta ilgili notu kaçırıyordu.
 */
export async function searchDocumentChunksAcross(
  service: SupabaseClient,
  userId: string,
  query: string,
  documentIds: string[],
  options: { limit?: number; minSimilarity?: number; perDocument?: number; voice?: EmbeddingUsage["context"] } = {},
): Promise<DocumentMatch[]> {
  const ids = [...new Set(documentIds.filter(Boolean))].slice(0, 12);
  if (!ids.length) return [];
  const [embedding] = await embedTexts([query], { service, userId,
    actionCode: options.voice ? "REALTIME_VOICE" : "AI_CHAT_STANDARD", context: options.voice });
  if (!embedding) return [];
  const perDocument = options.perDocument ?? 2;
  const minSimilarity = options.minSimilarity ?? MIN_CHUNK_SIMILARITY;
  const batches = await Promise.all(ids.map(async (documentId) => {
    const { data, error } = await service.rpc("match_document_chunks", {
      p_user_id: userId,
      p_query_embedding: embedding as unknown as string,
      p_match_count: perDocument,
      p_min_similarity: minSimilarity,
      p_document_id: documentId,
    });
    if (error) return [] as DocumentMatch[];
    return ((data ?? []) as ChunkRow[]).map(mapChunkRow);
  }));
  return batches
    .flat()
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, options.limit ?? 8);
}

