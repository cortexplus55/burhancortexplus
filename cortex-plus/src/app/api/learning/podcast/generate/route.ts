import { NextResponse } from "next/server";
import { v5 as uuidv5 } from "uuid";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { parsePodcastLength } from "@/lib/learning/podcast-formats";
import { runTeacherPodcast } from "@/lib/learning/teacher-podcast-run";
import { studioTeacherSource } from "@/lib/learning/studio-teacher-source";
import { studioTopicLabel, uniqueTopics } from "@/lib/learning/studio-topics";
import { studioTopicsSchema } from "@/lib/learning/studio-topics-schema";

const bodySchema = z.object({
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
  const { documentId } = parsedBody.data;
  const topics = parsedBody.data.topics ? uniqueTopics(parsedBody.data.topics) : undefined;
  const topic = studioTopicLabel(parsedBody.data.topic, topics);
  const length = parsePodcastLength(parsedBody.data.length);

  // İstemci aynı üretimi tekrar istediğinde (yanıt kaybı dahil) aynı kaydı aç.
  // Kimlik kullanıcıya özel, yazma tekil ve asla mevcut bir satırı güncellemez.
  const { clientRequestId } = parsedBody.data;
  const podcastId = clientRequestId
    ? uuidv5(JSON.stringify(["studio-podcast", userId, clientRequestId, documentId, topic, topics, length]), uuidv5.URL)
    : crypto.randomUUID();
  if (clientRequestId) {
    const { data: saved, error } = await service.from("podcasts")
      .select("title,tagline,chapters").eq("id", podcastId).eq("user_id", userId).maybeSingle();
    if (error) return errorResponse(503, "podcast_cache_unavailable");
    if (saved) return NextResponse.json({
      ...saved, podcastId, length, cached: true, creditsSpent: 0,
      source: documentId ? { kind: "document", documentId } : { kind: "topic" },
    });
  }

  // Kredi ayrılmadan önce: belge hazır değilse net sebep, kayıp yok.
  const source = await studioTeacherSource(service, { userId, topic, documentId, ...(topics ? { topics } : {}) });
  if (!source) return errorResponse(409, "document_not_ready");

  const outcome = await runTeacherPodcast(service, {
    userId,
    actionCode: "PODCAST_GENERATE",
    idempotencyKey: `studio-podcast:${userId}:${podcastId}`,
    saveEpisode: async (episode) => {
      const { error } = await service.from("podcasts").insert({
        id: podcastId, user_id: userId, document_id: documentId ?? null, topic,
        title: episode.title, tagline: episode.chapters[0]?.title ?? topic, chapters: episode.chapters,
      });
      if (error) throw new Error("podcast_save_failed");
    },
    topicLabel: topic,
    prepTitle: source.fileName ?? topic,
    pages: source.pages,
    mode: source.mode,
    length,
    runningHeaders: source.edges,
    // Seçilen konu dışındaki sayfa içeriği bölüm olmasın (30 Ekim 2026, `topicScopeLine`).
    ...(source.scopeLine ? { syllabusLine: source.scopeLine } : {}),
  });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, {
    settlement: outcome.settlement ?? "not_charged", refunded: outcome.settlement === "refunded", ...outcome.credit,
  });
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
