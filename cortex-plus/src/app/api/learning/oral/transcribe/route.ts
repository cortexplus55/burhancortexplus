import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { uncertainWords } from "@/lib/tutor/realtime/voice-stt";
import { transcribeAudio } from "@/lib/ai/speech";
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
  const text = await transcribeAudio(file, scores => { uncertain = uncertainWords(scores); });

  /*
    Cozumlemenin bedeli krediden dusmuyor ama bize para ediyor; bugune kadar
    hicbir yere yazilmiyordu. Fatura sesin suresiyle olculuyor, sunucuda
    sureyi cozmeden bilmiyoruz: yuklenen kilobayt sabit bit hizinda sureyle
    dogru orantili oldugu icin fatura birimi olarak o yaziliyor. Cikti da
    gercek: donen metnin karakter sayisi.
  */
  await recordUsage(guard.ctx.service, {
    userId: guard.ctx.userId,
    actionCode: "STT_TRANSCRIBE",
    model: env.OPENAI_STT_MODEL,
    tokensIn: text ? Math.ceil(file.size / 1024) : 0,
    tokensOut: text?.length ?? 0,
    trace: { basis: "free", stage: "stt", measurement: "derived", unit: "kb_characters",
      outcome: text ? "completed" : "failed" },
  });
  if (!text) return errorResponse(503, "transcribe_unavailable");

  return NextResponse.json({ text, ...(uncertain.length ? { uncertain } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
