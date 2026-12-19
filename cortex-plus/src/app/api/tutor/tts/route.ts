import { NextResponse } from "next/server";
import { z } from "zod";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { synthesizeCharged } from "@/lib/learning/audio-cache";
import { tutorSpeechLines, TUTOR_TTS_MAX_INPUT } from "@/lib/speech/tutor-speech-lines";
import { tutorSpeechStyle } from "@/lib/ai/speech";
import { safeTutorText } from "@/lib/teacher/tutor-behavior";
import { teacherCharacterFromMetadata } from "@/lib/teacher/characters";

/**
 * Öğretmen sohbetinin sesi (öğretmen v3, 21 Kasım 2026): yanıtın altındaki 🔊 ve "Yanıtları sesli oku" buradan çalar.
 * Tarayıcının robot sesi kullanılmaz. Metin önce akademik seslendirme motorundan geçer (kök, üs, iyon, birim, madde,
 * Roma rakamı Türkçe okunur), cümlelere bölünür ve OpenAI TTS ile öğretmen üslubunda ("marin") seslendirilir.
 *
 * Bedel ses uçlarının ortak kuralıyla (`synthesizeCharged`): Merkezi Kredi (3 Aralık 2026) yanıt başına 1 Kredi
 * (`AUDIO_SYNTHESIZE`, karakter sayısıyla değil); aynı yanıt önbellekten gelir ve 0 Kredi. Paket kilidi yok; kredi
 * yetmezse 402 `INSUFFICIENT_CREDITS`.
 */

export const maxDuration = 60;

const bodySchema = z.object({ text: z.string().min(1).max(TUTOR_TTS_MAX_INPUT) });

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "tutor-tts", limit: 40 });
  if (!guard.ok) return guard.response;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const lines = tutorSpeechLines(safeTutorText(parsed.data.text, teacherCharacterFromMetadata(guard.ctx.userMetadata)));
  if (!lines.length) return errorResponse(400, "invalid_input");

  // Öğretmen karakteri (10 Aralık 2026): ses ve ton hesaptaki seçimden; varsayılanda (Bilge) eskisiyle aynı.
  const style = tutorSpeechStyle(teacherCharacterFromMetadata(guard.ctx.userMetadata));
  const result = await synthesizeCharged(
    guard.ctx.service,
    guard.ctx.userId,
    lines.map((text) => ({ text, speaker: "ada" as const, style })),
  );
  if (!result.ok && result.reason === "insufficient_credits") {
    return creditRefusalResponse(result);
  }
  if (!result.ok) return errorResponse(503, "audio_unavailable");

  return NextResponse.json({
    creditsSpent: result.creditsSpent,
    parts: result.tracks.map((track) => ({ url: track.url, durationMs: track.durationMs })),
  });
}
