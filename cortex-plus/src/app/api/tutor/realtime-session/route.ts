import { lessonConsent } from "@/lib/tutor/realtime/device-consent";
import { readLessonMemory } from "@/lib/tutor/realtime/lesson-memory";
import { lessonCharacter } from "@/lib/learning/local-practice/server";
import { teacherCharacter } from "@/lib/teacher/characters";
import { realtimeVoice } from "@/lib/tutor/realtime/config";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/guards";
import { HEAVY_AI_BLOCK_CODE, HEAVY_AI_BLOCK_MESSAGE, heavyAiProtectionActive } from "@/lib/founder-cockpit/breaker";
import { NO_STORE, outcomeResponse, readJson, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { createVoiceSession, voiceCreateBodySchema } from "@/lib/tutor/realtime/session";

/** Bekçi (yanıttan sonra) bağlantı penceresinin ya da ödenen sürenin bitiminden 15 sn sonrasına kadar uyur. */
export const maxDuration = 120;

/**
 * Canlı sesli öğretmen oturumu (teacher.v2, 21 Kasım 2026; 4 Aralık 2026'dan beri yazı tabanlı ses motoru). Gövde:
 * isteğe bağlı sohbet ve hazırlık kimliği, ses ve hız. Merkezi Kredi (3 Aralık 2026): paket kilidi yok; bakiye bir
 * dakikaya (15 Kredi) yetmiyorsa 402 `INSUFFICIENT_CREDITS`. Kredi burada düşmez, oturum hazır olunca (/connected).
 * OpenAI'ye açılışta istek gitmez; sözler `/turn` ucunda işlenir. Dakikada 6, günde 60 oturum.
 */
export async function POST(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-session", limit: 6, dailyLimit: 60 });
  if (!guard.ok) return guard.response;
  const parsed = voiceCreateBodySchema.safeParse(await readJson(request));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  // Koruma modu (Faz 13, Kurucu Kokpiti): günlük OpenAI bütçesi aşıldıysa yeni sesli oturum açılmaz (süren oturum biter).
  if (await heavyAiProtectionActive(service)) {
    return NextResponse.json(
      { ok: false, code: HEAVY_AI_BLOCK_CODE, message: HEAVY_AI_BLOCK_MESSAGE },
      { status: 503, headers: NO_STORE },
    );
  }
  // A stale device mirror cannot override the authenticated account. Preserve
  // legacy voice-only preferences until the student saves a character.
  const prepId = parsed.data.sourceMode === "general" ? null : parsed.data.prepId;
  const selected = await lessonCharacter(service, userId, prepId, guard.ctx.userMetadata);
  const voice = selected ? teacherCharacter(selected).voice : realtimeVoice(parsed.data.voice);
  // Seçim başka bir cihazda değiştiyse önizlemedeki öğretmenin yerine başkasını başlatma.
  // Oturum (dolayısıyla sayaç, hediye veya kredi) açılmadan yeni seçimi göster.
  if (parsed.data.requireVoiceMatch && parsed.data.voice !== voice) {
    return NextResponse.json(
      { ok: false, code: "voice_changed", voice, message: "Öğretmen seçimin değişti. Başlamadan önce tekrar kontrol et." },
      { status: 409, headers: NO_STORE },
    );
  }
  const memory = readLessonMemory(guard.ctx.userMetadata);
  return outcomeResponse(await createVoiceSession(service, routeDeps(), { userId, consent: await lessonConsent(guard.ctx), ...(memory ? { memory } : {}), body: { ...parsed.data, voice } }));
}
