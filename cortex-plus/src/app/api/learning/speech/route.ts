import { NextResponse } from "next/server";
import { z } from "zod";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { cachedAudioOnly, synthesizeCharged } from "@/lib/learning/audio-cache";
import { splitSentences, SPEAKERS } from "@/lib/learning/podcast-script";
import { MAX_SPEECH_LINE_CHARS } from "@/lib/learning/podcast-audio-contract";

/**
 * Tek konuşma parçasını seslendirir — sözlü sınavda eğitmenin sesi buradan
 * geliyor. Podcast ile aynı önbelleği kullanıyor, bu yüzden tekrar eden
 * kalıplar ("Güzel, devam edelim.") ikinci kez üretilmiyor.
 *
 * Merkezi Kredi (3 Aralık 2026): sesli okuma tarifesi, konuşma parçası (yanıt) başına 1 Kredi; önbellekten gelen parça
 * 0 Kredi. Paket kilidi yok. Sözlü sınavda tekrar eden kalıplar önbellekte olduğu için çoğu parça bedava geliyor.
 */

const MAX_SENTENCES = 12;

const bodySchema = z.object({
  text: z.string().min(1).max(2000),
  speaker: z.enum(SPEAKERS).default("ada"),
  cacheOnly: z.boolean().optional(),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "speech", limit: 60 });
  if (!guard.ok) return guard.response;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const sentences = splitSentences(parsed.data.text);
  if (!sentences.length || sentences.length > MAX_SENTENCES || sentences.some((text) => text.length > MAX_SPEECH_LINE_CHARS)) {
    return errorResponse(400, "invalid_input");
  }

  const lines = sentences.map((text) => ({ text, speaker: parsed.data.speaker }));
  // Free navigation can replay existing audio, never create a paid recording.
  const result = parsed.data.cacheOnly
    ? await cachedAudioOnly(guard.ctx.service, lines)
    : await synthesizeCharged(guard.ctx.service, guard.ctx.userId, lines);
  if (!result.ok && result.reason === "not_cached") {
    return NextResponse.json({ creditsSpent: 0, parts: [] });
  }
  if (!result.ok && result.reason === "insufficient_credits") {
    return creditRefusalResponse(result);
  }
  if (!result.ok) return errorResponse(503, "audio_unavailable");

  return NextResponse.json({
    creditsSpent: "creditsSpent" in result ? result.creditsSpent : 0,
    parts: result.tracks.map((track, i) => ({
      text: sentences[i],
      url: track.url,
      durationMs: track.durationMs,
    })),
  });
}
