import "server-only";
import { randomUUID } from "node:crypto";
import { synthesizeLine, type SpeechAttempt, type SpeechStyle } from "@/lib/ai/speech";
import type { UsageTrace } from "@/lib/billing/usage-meter";
import { recordUsage, type UsageCode } from "@/lib/credits/service";
import type { SpeakerId } from "@/lib/learning/podcast-script";

/** Aynı satırın tekrarları aynı turda, farklı sağlayıcı denemeleri ayrı. Depolama sonucu ücreti belirlemez. */
export function meteredLine(service: Parameters<typeof recordUsage>[0], input: {
  userId?: string; reservationId?: string | null; actionCode: UsageCode; operation: string; basis: UsageTrace["basis"];
}) {
  const { userId, reservationId, actionCode, operation, basis } = input;
  const turn = randomUUID();
  let attempt = 0;
  return async (text: string, speaker: SpeakerId, style?: SpeechStyle) => {
    const attempts: SpeechAttempt[] = [];
    const audio = await synthesizeLine(text, speaker, style, entry => attempts.push(entry));
    if (userId) {
      // Ayrıntılı deneme bildirmeyen eski bağdaştırıcının toplu kullanımını yalnız bir kez koru.
      if (!attempts.length && audio) {
        for (const row of audio.usage) attempts.push({ usage: [row], outcome: "unknown" });
      }
      for (const entry of attempts) {
        attempt++;
        const localResponse = randomUUID();
        await Promise.all(entry.usage.map(row => recordUsage(service, {
          userId, actionCode, ...row, reservationId,
          trace: { operation, turn, attempt, localResponse, response: entry.response, outcome: entry.outcome, stage: "tts", basis,
            cachedInput: row.model.endsWith("-audio") ? undefined : entry.cachedInput,
            ...(entry.characters ? { unit: "characters", measurement: "derived" } : {}),
          },
        })));
      }
    }
    return audio;
  };
}
