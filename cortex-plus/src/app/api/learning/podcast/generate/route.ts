import { NextResponse } from "next/server";
import { v5 as uuidv5 } from "uuid";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { parsePodcastLength } from "@/lib/learning/podcast-formats";
import { coversPodcastFocus, weakPodcastFocus } from "@/lib/learning/podcast-weak-focus";
import { runTeacherPodcast } from "@/lib/learning/teacher-podcast-run";
import { studioTeacherSource } from "@/lib/learning/studio-teacher-source";
import { studioTopicLabel, uniqueTopics } from "@/lib/learning/studio-topics";
import { studioTopicsSchema } from "@/lib/learning/studio-topics-schema";
import { creditCostsFor } from "@/lib/credits/config";
import { requiresStudioReceipt, studioRefundVerified } from "@/lib/learning/studio-podcast-settlement";
import { PODCAST_REVIEW, PODCAST_UPDATE } from "@/lib/learning/podcast-retry";
import { readCreditWallet } from "@/lib/credits/service";
import { creditTariff } from "@/lib/credits/tariff";

// Bilge yalnız onay verildikten sonra POST yapar. Teklif kredi ayırmaz.
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "podcast-quote", limit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const focusId = new URL(request.url).searchParams.get("weakDocumentId");
  let weakTopics: string[] | undefined;
  if (focusId !== null) {
    if (!z.string().uuid().safeParse(focusId).success) return errorResponse(400, "invalid_input");
    const focus = await weakPodcastFocus(service, userId, focusId);
    if ("error" in focus) return errorResponse(focus.error === "document_not_ready" ? 409 : 503, focus.error);
    weakTopics = focus.topics.map(item => item.title);
  }
  const [wallet, tariff] = await Promise.all([readCreditWallet(service, userId), creditTariff(service, userId)]);
  if (!wallet) return errorResponse(503, "wallet_unavailable");
  return NextResponse.json({ price: creditCostsFor(tariff).podcast, total: wallet.totalCredits, weakTopics },
    { headers: { "Cache-Control": "private, no-store" } });
}

const bodySchema = z.object({
  approvedCredits: z.number().int().nonnegative().optional(),
  clientRequestId: z.string().uuid().optional(),
  topic: z.string().min(3).max(300),
  /** "Belgem" kaynağı: senaryo yalnızca bu belgeden. */
  documentId: z.string().uuid().optional(),
  /** Tür ve süre (Özet 1 dk, Diyalog 5, Soru-Cevap 7, Basit 5, Derinlemesine 10); 19 Ekim 2026'dan beri seçilir. */
  length: z.string().max(20).optional(),
  /**
   * Birden çok konu (10 Aralık 2026): 2–6 konu; motora giden ad listeden kurulur, belgeyle her konunun sayfaları
   * birleşir (toplam ≤ 14 sayfa, bedel aynı). Yoksa tek konu (`topic`).
   */
  topics: studioTopicsSchema.optional(),
  // Teklifte öğrencinin gördüğü, onayladığı başlıklar. Yetki ve kapsam aşağıda yeniden okunur.
  weakTopics: z.array(z.string().min(3).max(120)).min(1).max(3).optional(),
});

/*
  Araçlar > Podcast (3 Ekim 2026): sınav hazırlığındaki öğretmen podcast
  motoru — temiz çekirdek sayfalar (belge seçildiyse), belgeyle eşleme,
  modelin düzeltmesi. Eski tek-anlatıcı şablonu ve kalıp denetimi kalktı.
*/
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "podcast", limit: 6, trackSharing: true, expensive: true });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  /*
    Merkezi Kredi (3 Aralık 2026): podcast kredisi yeten herkese açık, paket kilidi yok. Bedel tek seferde
    `PODCAST_GENERATE` (15 Kredi, sesi dahil): ses ucu bu podcast'in sesine ayrıca kredi düşmez. Misafir `withUser`
    ile 401 AUTH_REQUIRED alır ve modele ulaşmaz.
  */

  const parsedBody = bodySchema.safeParse(await request.json());
  if (!parsedBody.success) return errorResponse(400, "invalid_input");
  const { documentId, weakTopics } = parsedBody.data;
  if (weakTopics && (!documentId || parsedBody.data.approvedCredits === undefined || parsedBody.data.topics ||
      parsedBody.data.topic !== "Seçili PDF")) return errorResponse(400, "invalid_input");
  const topics = weakTopics ?? (parsedBody.data.topics ? uniqueTopics(parsedBody.data.topics) : undefined);
  // Tek kişisel başlıkta da öğrencinin onayladığı konu adını kullan.
  const topic = weakTopics
    ? studioTopicLabel(weakTopics[0], weakTopics)
    : studioTopicLabel(parsedBody.data.topic, topics);
  const length = parsePodcastLength(parsedBody.data.length);

  // İstemci aynı üretimi tekrar istediğinde (yanıt kaybı dahil) aynı kaydı aç.
  // Kimlik kullanıcıya özel, yazma tekil ve asla mevcut bir satırı güncellemez.
  const clientRequestId = parsedBody.data.clientRequestId?.toLowerCase();
  // Eski stüdyo kayıp yanıtı kimliksiz tekrar gönderebilir. Yeni kimlik
  // üretmek ikinci tahsilata yol açar. Konu veya belge de onay kimliği değildir.
  if (!clientRequestId) return errorResponse(400, "missing_operation", { error: PODCAST_UPDATE });
  const checkOnly = request.headers.get("X-Podcast-Check") === "1";
  const podcastId = uuidv5(JSON.stringify([weakTopics ? "weak-podcast" : "studio-podcast", userId, clientRequestId, documentId, topic, topics, length]), uuidv5.URL);
  // Aynı onayın kapsamı değişirse kayıt kimliği değişir ama kredi anahtarı
  // değişmez. Eşzamanlı istekleri de merkezi ayırma/sahiplenme işlemi sınırlar.
  const previousKey = 'studio-podcast:' + userId + ':' + podcastId;
  const key = 'studio-podcast:request:' + userId + ':' + clientRequestId;
  async function reservation(id: string) {
    return service.from("credit_reservations")
      .select("id,status,amount,ledger_key").eq("user_id", userId).eq("idempotency_key", id).eq("action_code", "PODCAST_GENERATE").maybeSingle();
  }
  async function refundResult(row: NonNullable<Awaited<ReturnType<typeof reservation>>["data"]>) {
    if (!await studioRefundVerified(service, userId, row, podcastId)) return errorResponse(409, "operation_pending");
    // İlk okumadan sonra da yazım bitmiş olabilir. İade doğrulandığında tekrar oku.
    const saved = await service.from("podcasts").select("id").eq("id", podcastId).eq("user_id", userId).maybeSingle();
    if (saved.error) return errorResponse(409, "operation_pending");
    if (saved.data) return errorResponse(409, "podcast_refund_review", {
      clientRequestId, settlement: "refunded", delivery: "unverified", error: PODCAST_REVIEW,
    });
    return errorResponse(409, "operation_refunded", {
      clientRequestId, refunded: true, settlement: "refunded", error: "Podcast hazırlanamadı. Kredin iade edildi.",
    });
  }
  {
    const { data: saved, error } = await service.from("podcasts")
      .select("title,tagline,chapters").eq("id", podcastId).eq("user_id", userId).maybeSingle();
    if (error) return errorResponse(503, "podcast_cache_unavailable");
    const current = await reservation(key);
    if (current.error) return errorResponse(503, "podcast_cache_unavailable");
    // Eski istemci bölüm kimliğini anahtar olarak kullanıyordu. Kayıt yokken de kontrol et.
    const paid = current.data ? current : await reservation(previousKey);
    if (paid.error) return errorResponse(503, "podcast_cache_unavailable");
    const row = paid.data;
    if (row?.status === "refunded") return refundResult(row);
    if (!saved && row?.status === "committed") return errorResponse(409, "operation_conflict");
    // Yanıt kaybı sonrası sorgu hiçbir zaman üretime düşmez. Kayıt ve tahsilat birlikte doğrulanır.
    if (saved ? row?.status !== "committed" : row || checkOnly) return errorResponse(409, "operation_pending");
    if (saved) {
      // Saklama işaretini öğrenciye dönen senaryoya ekleme.
      let chapters = saved.chapters;
      if (requiresStudioReceipt(chapters)) {
        const first = { ...chapters[0] };
        delete first.studioReceipt;
        chapters = [first, ...chapters.slice(1)];
      }
      return NextResponse.json({
        ...saved, chapters, podcastId, length, cached: true, creditsSpent: 0,
        source: documentId ? { kind: "document", documentId } : { kind: "topic" },
      });
    }
  }

  // Kredi ayrılmadan önce: belge hazır değilse net sebep, kayıp yok.
  let confirmedFocus;
  if (weakTopics && documentId) {
    const focus = await weakPodcastFocus(service, userId, documentId);
    if ("error" in focus) return errorResponse(focus.error === "document_not_ready" ? 409 : 503, focus.error);
    if (focus.topics.length !== weakTopics.length || focus.topics.some((item, i) => item.title !== weakTopics[i])) {
      return errorResponse(409, "focus_changed");
    }
    confirmedFocus = focus.topics;
  } else if (parsedBody.data.approvedCredits !== undefined && documentId) {
    const pdf = await service.from("documents").select("id").eq("id", documentId).eq("user_id", userId)
      .eq("mime_type", "application/pdf").eq("status", "completed").is("deleted_at", null).maybeSingle();
    if (pdf.error || !pdf.data) return errorResponse(409, "document_not_ready");
  }
  const selected = await studioTeacherSource(service, { userId, topic, documentId, ...(topics ? { topics } : {}) });
  if (!selected) return errorResponse(409, "document_not_ready");
  if (confirmedFocus && !coversPodcastFocus(selected, confirmedFocus)) return errorResponse(409, "focus_changed");
  const source = confirmedFocus ? {
    ...selected,
    scopeLine: selected.scopeLine + " Her başlıkta karıştırılabilecek bir ayrımı kaynağa bağlı bir örnekle açıkla. " +
      "Öğrenciye herhangi bir hata veya başarı düzeyi atfetme.",
  } : selected;

  const outcome = await runTeacherPodcast(service, {
    userId,
    actionCode: "PODCAST_GENERATE",
    ...(parsedBody.data.approvedCredits !== undefined ? { approvedCredits: parsedBody.data.approvedCredits } : {}),
    idempotencyKey: key,
    creditAttempt: podcastId,
    saveEpisode: async (episode) => {
      const { error } = await service.from("podcasts").insert({
        id: podcastId, user_id: userId, document_id: documentId ?? null, topic,
        title: episode.title, tagline: episode.chapters[0]?.title ?? topic,
        // Sunucu işareti içerik ve ücret kaydının birlikte doğrulanmasını zorunlu kılar.
        chapters: episode.chapters.map((chapter, i) => i === 0 ? { ...chapter, studioReceipt: true } : chapter),
      });
      if (error) throw new Error("podcast_save_failed");
    },
    topicLabel: topic,
    prepTitle: confirmedFocus ? topic : source.fileName ?? topic,
    pages: source.pages,
    mode: source.mode,
    length,
    runningHeaders: source.edges,
    // Seçilen konu dışındaki sayfa içeriği bölüm olmasın (30 Ekim 2026, `topicScopeLine`).
    ...(source.scopeLine ? { syllabusLine: source.scopeLine } : {}),
  });
  if (!outcome.ok && outcome.settlement === "refunded") {
    const held = await reservation(key);
    if (held.error || !held.data) return errorResponse(409, "operation_pending");
    return refundResult(held.data);
  }
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, {
    settlement: outcome.settlement ?? "not_charged", refunded: outcome.settlement === "refunded", ...outcome.credit,
  });
  const settled = await reservation(key);
  if (settled.error || settled.data?.status !== "committed") return errorResponse(409, "operation_pending");
  const episode = {
    title: outcome.episode.title,
    tagline: outcome.episode.chapters[0]?.title ?? topic,
    chapters: outcome.episode.chapters,
  };

  return NextResponse.json({
    ...episode,
    podcastId,
    length,
    source: documentId
      ? { kind: "document", documentId, fileName: source.fileName, wholeDocument: source.wholeDocument, matched: source.matched }
      : { kind: "topic" },
  });
}

/** Platform işlevi 300 sn çalışabilir; motorun sert tavanı (270 sn) iadeyi ondan önce yapar (10 Kasım 2026). */
export const maxDuration = 300;
