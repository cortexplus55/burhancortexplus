import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { uncertainWords } from "@/lib/tutor/realtime/voice-stt";
import { transcribeAudio, type FileTranscriptionAttempt } from "@/lib/ai/speech";
import { env } from "@/lib/env";
import { recordUsage } from "@/lib/credits/service";

/**
 * Sözlü sınavda öğrencinin sesini metne çevirir.
 *
 * Kayıt saklanmıyor: çözümlenip atılıyor, hiçbir kovaya ve hiçbir tabloya
 * yazılmıyor. Ses kaydı öğrencinin en kişisel verisi; tutmamak için bir
 * sebebimiz yok, tutmak için de.
 *
 * Çözümleme düğümün bedeline dahil — her cevap ayrıca kredi yakmıyor.
 */

export const maxDuration = 60;

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"];

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "oral-stt", limit: 60 });
  if (!guard.ok) return guard.response;

  // Sözlü çözümleme kayıtlı her hesapta açık (Merkezi Kredi: bedeli sözlü sınavın 4 Kredisine dahil). Misafir
  // withUser'da kalır.

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, "invalid_input");
  }

  const file = form.get("audio");
  if (!(file instanceof File)) return errorResponse(400, "invalid_input");
  if (file.size === 0 || file.size > MAX_BYTES) {
    return errorResponse(400, "invalid_input");
  }

  const type = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type && !ALLOWED.includes(type)) return errorResponse(400, "invalid_input");

  let uncertain: string[] = [];
  const attempts: FileTranscriptionAttempt[] = [];
  const text = await transcribeAudio(file, scores => { uncertain = uncertainWords(scores); }, attempts);
  const operation = crypto.randomUUID();
  // Birim maliyet satırı dakikada 180 birim. Süre yoksa eski KB yaklaşımı yalnız tahmin.
  await Promise.all(attempts.map(({ request, seconds, completed }, index) => {
    const derived = completed && text;
    return recordUsage(guard.ctx.service, {
      userId: guard.ctx.userId, actionCode: "STT_TRANSCRIBE", model: env.OPENAI_STT_MODEL,
      tokensIn: seconds ? Math.max(1, Math.round(seconds * 3)) : derived ? Math.ceil(file.size / 1024) : 0,
      tokensOut: derived && !seconds ? text.length : 0,
      trace: { operation, request, attempt: index + 1, basis: "included", stage: "stt",
        measurement: seconds ? "reported" : derived ? "derived" : "unknown",
        unit: seconds ? "third_seconds" : "kb_characters",
        outcome: completed ? (text ? "completed" : "unknown") : "failed" },
    });
  }));
  if (!text) return errorResponse(503, "transcribe_unavailable");

  return NextResponse.json({ text, ...(uncertain.length ? { uncertain } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
