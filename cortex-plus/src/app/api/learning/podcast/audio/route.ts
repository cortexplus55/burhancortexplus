import { requiresStudioReceipt, studioPodcastAccess } from "@/lib/learning/studio-podcast-settlement";
import { NextResponse } from "next/server";
import { z } from "zod";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { cachedAudioOnly, synthesizeCharged, synthesizeIncluded, synthesizeShared, type AudioTrack } from "@/lib/learning/audio-cache";
import { isOwnedPodcastScript } from "@/lib/learning/podcast-ownership";
import { isSharedPodcastScript, sharedBudgetAllows } from "@/lib/content-pool/shared-media";
import { podcastLineSpeech } from "@/lib/learning/podcast-speech";
import { flattenLines, normalizeChapters } from "@/lib/learning/podcast-script";
import { podcastBufferEnd, MAX_PODCAST_AUDIO_CHARS, MAX_PODCAST_AUDIO_LINES, MAX_SPEECH_LINE_CHARS } from "@/lib/learning/podcast-audio-contract";
import { durationVerdict, stampChapterDurations, sumDurationMs } from "@/lib/learning/podcast-duration";
import { PODCAST_LENGTHS, type PodcastLength } from "@/lib/learning/podcast-formats";

export const maxDuration = 300;

/**
 * Podcast seslendirme.
 *
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): podcast sesi podcast kredisine dahil (`PODCAST_GENERATE`, 15
 * Kredi, sesi dahil); öğrencinin kendi podcast'inin satırları kredisiz seslendirilir (`isOwnedPodcastScript`). Kayıtta
 * bulunmayan senaryo (istemci başka metin gönderdi) sesli okuma tarifesiyle (1 Kredi) ücretlenir; paket kilidi yok.
 * Önbellekten gelen cümle her durumda bedava. Misafir `withUser` ile 401 alır.
 *
 * `stream: true` satırları bittiği anda NDJSON yazar. Tek ayırma tüm
 * senaryoyu kapsar; parçalamak krediyi artırmaz.
 */

const bodySchema = z.object({
  cachedOnly: z.literal(true).optional(),
  savedPodcastId: z.string().uuid().optional(),
  chapters: z.array(z.unknown()).min(1).max(10).optional(),
  stream: z.boolean().optional(),
  bufferFrom: z.number().int().min(0).max(MAX_PODCAST_AUDIO_LINES - 1).optional(),
  length: z.enum(PODCAST_LENGTHS).optional(),
}).refine(body => Boolean(body.savedPodcastId) !== Boolean(body.chapters))
  .refine(body => !body.cachedOnly || (body.savedPodcastId && body.stream))
  .refine(body => body.bufferFrom === undefined || (body.savedPodcastId && body.stream));

function logMeasuredDuration(
  chapters: ReturnType<typeof normalizeChapters>,
  durations: readonly number[],
  length?: PodcastLength,
) {
  let cursor = 0;
  const withLineDuration = chapters.map((chapter) => ({
    ...chapter,
    lines: chapter.lines.map((line) => ({ ...line, durationMs: durations[cursor++] ?? 0 })),
  }));
  const stamped = stampChapterDurations(withLineDuration);
  const measuredMs = sumDurationMs(stamped.flatMap((chapter) => chapter.lines));
  console.info("podcast_duration", {
    measuredMs,
    chapters: stamped.map((chapter) => ({ title: chapter.title, durationMs: chapter.durationMs })),
    ...(length ? { length, verdict: durationVerdict(measuredMs, length) } : {}),
  });
  return { stamped, measuredMs };
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "podcast-audio", limit: 12 });
  if (!guard.ok) return guard.response;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  // Kütüphane kaydı açılırken ses her zaman ilk ücretin içindedir. Eski
  // kayıtlarda yalnız "script" vardır, ilk cümle araması eşleşmeyebilir.
  // İstemciden metin alma, öğrencinin tam kaydını yeniden oku. Okuma
  // hatasını hiçbir zaman bağımsız, ücretli seslendirmeye dönüştürme.
  const { savedPodcastId } = parsed.data;
  let includedReceipt: string | undefined;
  let source: unknown = parsed.data.chapters;
  if (savedPodcastId) {
    try {
      const { data, error } = await guard.ctx.service.from("podcasts")
        .select("chapters").eq("user_id", guard.ctx.userId).eq("id", savedPodcastId).maybeSingle();
      if (error) return errorResponse(503, "audio_unavailable");
      if (!data) return errorResponse(404, "not_found");
      if (requiresStudioReceipt(data.chapters) &&
          await studioPodcastAccess(guard.ctx.service, guard.ctx.userId, savedPodcastId, id => { includedReceipt = id; }) !== "ready") {
        return errorResponse(409, "podcast_delivery_unverified");
      }
      source = data.chapters;
    } catch {
      return errorResponse(503, "audio_unavailable");
    }
  }
  const chapters = normalizeChapters(source);
  if (!chapters.length) return errorResponse(400, "invalid_input");

  const lines = flattenLines(chapters);
  if (lines.length > MAX_PODCAST_AUDIO_LINES ||
      lines.some((line) => line.text.length > MAX_SPEECH_LINE_CHARS) ||
      lines.reduce((sum, line) => sum + line.text.length, 0) > MAX_PODCAST_AUDIO_CHARS) {
    return errorResponse(400, "invalid_input");
  }

  const { bufferFrom } = parsed.data;
  const end = bufferFrom === undefined ? lines.length : podcastBufferEnd(lines.length, bufferFrom);
  if (end === null) return errorResponse(400, "invalid_input");

  const speech = lines.map((line) => ({ text: podcastLineSpeech(line), speaker: line.speaker }));
  if (speech.some((line) => line.text.length > MAX_SPEECH_LINE_CHARS) ||
      speech.reduce((sum, line) => sum + line.text.length, 0) > MAX_PODCAST_AUDIO_CHARS) {
    return errorResponse(400, "invalid_input");
  }

  // A device bookmark replays a verified recording. A missing segment never
  // authorizes a fresh synthesis, even when the original price included speech.
  if (parsed.data.cachedOnly) {
    if (!includedReceipt) return errorResponse(409, "podcast_delivery_unverified");
    const cached = await cachedAudioOnly(guard.ctx.service, speech.slice(0,end)).catch(() => null);
    if (!cached?.ok) return errorResponse(503, "audio_unavailable");
    const event = {
      type: end === lines.length ? "done" : "buffer",
      creditsSpent: 0,
      lines: cached.tracks.map((track,i) => ({
        chapterIndex: lines[i].chapterIndex, speaker: lines[i].speaker, text: lines[i].text,
        url: track.url, durationMs: track.durationMs,
      })),
    };
    return new Response(JSON.stringify(event)+"\n", {
      headers: {"Content-Type":"application/x-ndjson","Cache-Control":"private, no-store"},
    });
  }

  // Paylaşımlı ünite podcast'i: kredi yok, maliyet SHARED_CONTENT_MEDIA; tavan doluysa öğrencinin podcast'i gibi.
  const shared = !savedPodcastId &&
    (await isSharedPodcastScript(guard.ctx.service, lines).catch(() => false)) &&
    (await sharedBudgetAllows(guard.ctx.service, "podcast").catch(() => false));
  const owned = Boolean(savedPodcastId) ||
    (!shared && await isOwnedPodcastScript(guard.ctx.service, guard.ctx.userId, lines).catch(() => false));
  const synthesize: typeof synthesizeCharged = (...args) =>
    shared ? synthesizeShared(...args) : owned ? synthesizeIncluded(...args) : synthesizeCharged(...args);

  const attribution = savedPodcastId ? { includedReceipt, includedOperation: "podcast:" + savedPodcastId } : undefined;
  if (!parsed.data.stream) {
    const result = await synthesize(guard.ctx.service, guard.ctx.userId, speech, attribution);
    if (!result.ok && result.reason === "insufficient_credits") {
      return creditRefusalResponse(result);
    }
    if (!result.ok) return errorResponse(503, "audio_unavailable");
    const measured = logMeasuredDuration(
      chapters,
      result.tracks.map((track) => track.durationMs),
      parsed.data.length,
    );
    return NextResponse.json({
      creditsSpent: result.creditsSpent,
      measuredMs: measured.measuredMs,
      chapters: measured.stamped,
      lines: lines.map((line, i) => ({
        chapterIndex: line.chapterIndex,
        speaker: line.speaker,
        text: line.text,
        url: result.tracks[i].url,
        durationMs: result.tracks[i].durationMs,
      })),
    });
  }

  const encoder = new TextEncoder();
  // Tam senaryo isteyen eski istemci yavaş parçayı bırakıp yeniden isteyebilir (19 Kasım 2026, Faz 1-A §4.2). Akış kapandıktan sonra yazmak
  // atar ve sentezi ortada düşürürdü; sentez sürer, satırlar önbelleğe girer, yeniden istek aynı anahtarla onları bekler
  // (`waitForInFlightAudio`), kredi ikinci kez yazılmaz.
  let streamOpen = true;
  const stream = new ReadableStream({
    cancel() {
      streamOpen = false;
    },
    async start(controller) {
      const send = (payload: unknown) => {
        if (!streamOpen) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch (closed) {
          streamOpen = false;
          console.warn("podcast_audio_client_gone", { code: closed instanceof Error ? closed.name : "closed" });
        }
      };
      let ready = bufferFrom ?? 0;
      const result = await synthesize(guard.ctx.service, guard.ctx.userId, speech, {
        ...attribution,
        ...(bufferFrom === undefined ? {} : {
          playback: { from: bufferFrom, end, stopped: () => !streamOpen || request.signal.aborted },
        }),
        onTrack: (index, track: AudioTrack) => {
          ready += 1;
          const line = lines[index];
          if (!line) return;
          send({
            type: "line",
            index,
            ready,
            total: lines.length,
            chapterIndex: line.chapterIndex,
            speaker: line.speaker,
            text: line.text,
            url: track.url,
            durationMs: track.durationMs,
          });
        },
      });
      if (!result.ok && result.reason === "insufficient_credits") {
        send({ type: "error", code: "INSUFFICIENT_CREDITS", required: result.required, available: result.available, deficit: result.deficit });
      } else if (!result.ok) {
        send({ type: "error", code: "audio_unavailable" });
      } else if (bufferFrom !== undefined && result.tracks.length < lines.length) {
        send({
          type: "buffer",
          lines: result.tracks.map((track, index) => ({
            chapterIndex: lines[index].chapterIndex,
            speaker: lines[index].speaker,
            text: lines[index].text,
            url: track.url,
            durationMs: track.durationMs,
          })),
        });
      } else {
        const measured = logMeasuredDuration(
          chapters,
          result.tracks.map((track) => track.durationMs),
          parsed.data.length,
        );
        send({
          type: "done",
          creditsSpent: result.creditsSpent,
          total: lines.length,
          measuredMs: measured.measuredMs,
          chapters: measured.stamped.map((chapter) => ({ title: chapter.title, durationMs: chapter.durationMs })),
          lines: lines.map((line, i) => ({
            chapterIndex: line.chapterIndex,
            speaker: line.speaker,
            text: line.text,
            url: result.tracks[i].url,
            durationMs: result.tracks[i].durationMs,
          })),
        });
      }
      if (streamOpen) {
        streamOpen = false;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
