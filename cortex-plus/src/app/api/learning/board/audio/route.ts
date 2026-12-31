import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { synthesizeIncluded } from "@/lib/learning/audio-cache";
import { tutorSpeechStyle } from "@/lib/ai/speech";
import { teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { verbalizeAcademicTextForTurkishSpeech } from "@/lib/speech/academic-to-turkish-speech";
import { rateLimitBy } from "@/lib/rate-limit";
import { BOARD_TOKEN_TTL_MS, boardAudioBudget, boardAudioReservation, boardTokenLineCount, verifyBoardLines } from "@/lib/board/token";

/**
 * Tahtanın sesi (11 Aralık 2026). Ses tahta dersinin kredisine dahildir: ek kredi yok. Bu yüzden yalnız imzalı
 * belirteçteki satırlar seslendirilir (`verifyBoardLines`: kullanıcı, tahta, metin özeti, 12 saat) ve bir tahta için en
 * çok `boardAudioBudget` satır (ders başına sınır; aşılırsa 429, tahta altyazıyla sürer). Metin önce akademik
 * seslendirme motorundan geçer (formül, birim, Roma rakamı Türkçe okunur); ses ve ton öğretmen karakterinden.
 * Aynı cümle önbellekten gelir.
 */

export const maxDuration = 60;

const bodySchema = z.object({
  boardId: z.string().uuid(),
  token: z.string().min(10).max(8000),
  items: z
    .array(z.object({ id: z.string().min(1).max(48), text: z.string().min(1).max(400) }))
    .min(1)
    .max(6),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "board-audio", limit: 60, dailyLimit: 1200 });
  if (!guard.ok) return guard.response;
  const { userId, service, userMetadata } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { boardId, token, items } = parsed.data;

  const verified = verifyBoardLines(token, { userId, boardId, items });
  if (!verified) return errorResponse(403, "board_token_invalid");

  const style = tutorSpeechStyle(teacherCharacterFromMetadata(userMetadata));
  const lines = verified
    .map((item) => ({ id: item.id, text: verbalizeAcademicTextForTurkishSpeech(item.text).trim() }))
    .filter((item) => /[\p{L}\d]/u.test(item.text));
  if (!lines.length) return NextResponse.json({ tracks: [] });

  const budget = boardAudioBudget(boardTokenLineCount(token, { userId, boardId }));
  const quota = await rateLimitBy(`board-audio:${userId}:${boardId}`, lines.length, budget, Math.ceil(BOARD_TOKEN_TTL_MS / 1000));
  if (!quota.allowed) return errorResponse(429, "board_audio_limit");

  const result = await synthesizeIncluded(
    service,
    userId,
    lines.map((line) => ({ text: line.text, speaker: "ada" as const, style })),
    { includedReceipt: boardAudioReservation(token, { userId, boardId }), includedOperation: "board:" + boardId },
  );
  if (!result.ok) return errorResponse(503, "audio_unavailable");

  return NextResponse.json({
    tracks: lines.flatMap((line, index) => {
      const track = result.tracks[index];
      return track ? [{ id: line.id, url: track.url, durationMs: track.durationMs }] : [];
    }),
  });
}
