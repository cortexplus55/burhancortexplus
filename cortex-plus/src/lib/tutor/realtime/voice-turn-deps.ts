import "server-only";
import { prepareSpeech } from "@/lib/ai/speech";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openaiClient } from "@/lib/ai/openai-client";
import { recordUsage } from "@/lib/credits/service";
import { streamVoiceAnswer } from "@/lib/tutor/realtime/voice-llm";
import {
  fillerAudio,
  searchVoiceDocuments,
  searchVoiceWeb,
  synthesizeVoiceSentence,
  ttsModel,
  WEB_SEARCH_CALL_USD,
} from "@/lib/tutor/realtime/voice-speech";
import { transcribeVoice } from "@/lib/tutor/realtime/voice-stt";
import type { UsageRow, VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import { topicOnlyQuery } from "@/lib/tutor/realtime/voice-grounding";
import { screenStudentInput } from "@/lib/ai/student-input-guard";

/*
  Tur ucunun üretim bağımlılıkları (4 Aralık 2026): OpenAI (yazıya döküm, metin modeli, seslendirme, web araması),
  öğrencinin belgeleri (RAG) ve gider satırları. İstemci tur başına bir kez kurulur; Node'un bağlantı havuzu aynı
  sunucu örneğindeki ardışık turlarda bağlantıyı açık tutar. Gider satırları (`REALTIME_VOICE`, kredi düşmez) tur
  bitince yazılır (`flushUsage`).
*/

export function voiceTurnDeps(
  service: SupabaseClient,
  userId: string,
  options: {
    /** Yerel deneme fikstürü: öğrenci belgesi yok, gider satırı veritabanına değil fikstür kaydına. */
    documents?: boolean;
    record?: (row: UsageRow) => Promise<void>;
    /** A4 eki (bayrak `prep_station_context`): web aramasına yalnız konu gider, belge metni gitmez. */
    topicOnlySearch?: boolean;
    /** G3: öğrencinin sözünü denetle (bayrak `moderation_v2` öğrencide açıksa; kapalıyken denetim çağrılmaz). */
    screen?: boolean;
  } = {},
): { deps: VoiceTurnDeps; flushUsage: () => Promise<void> } {
  const apiKey = process.env.OPENAI_API_KEY;
  let switched = false;
  const client = openaiClient({ apiKey, maxRetries: 0 });
  const rows: UsageRow[] = [];
  let prepared: ReturnType<typeof prepareSpeech>;
  const log = (event: string, data: Record<string, unknown>) => console.info(event, data);
  const deps: VoiceTurnDeps = {
    prepareVoice: signal => { prepared ??= prepareSpeech(signal); },
    verifiedOpenAI: /^https:\/\/api\.openai\.com\/v1\/?$/.test(client.baseURL),
    now: () => Date.now(),
    stt: (file, signal) => transcribeVoice(client, file, { signal, log }),
    usedBackup: () => switched,
    llm: (input) => {
      let backup = "";
      const answerClient = openaiClient({ apiKey, maxRetries: 0 }, model => {
        backup = model;
        switched = true;
      });
      prepared ??= prepareSpeech(input.signal);
      return streamVoiceAnswer(answerClient, { ...input, messages: input.messages as never,
        onEvent: event => input.onEvent(event.type === "usage" && backup ? { ...event, model:backup } : event),
      });
    },
    tts: (input) => synthesizeVoiceSentence(client, input, prepared),
    ...(options.screen === false
      ? {}
      : {
          screen: async (text: string) => {
            const result = await screenStudentInput(service, { userId, text, scope: "voice" });
            return result.blocked ? result.spoken : null;
          },
        }),
    filler: (input) => fillerAudio(client, input),
    searchDocuments: (query, signal, ids) => options.documents === false || signal.aborted
      ? Promise.resolve([])
      : searchVoiceDocuments(service, userId, query, ids),
    searchWeb: (query, signal) =>
      searchVoiceWeb(client, {
        query: options.topicOnlySearch ? topicOnlyQuery(query) : query,
        signal,
        onUsage: (usage) => rows.push({ kind: "search", ...usage }),
      }),
    ttsModel: ttsModel(),
    usage: (row) => rows.push(row),
    log,
  };
  const flushUsage = async () => {
    prepared?.close();
    for (const row of rows.splice(0)) {
      if (row.tokensIn <= 0 && row.tokensOut <= 0) continue;
      try {
        if (options.record) {
          await options.record(row);
          continue;
        }
        await recordUsage(service, {
          userId,
          actionCode: "REALTIME_VOICE",
          model: row.model,
          tokensIn: row.tokensIn,
          tokensOut: row.tokensOut,
          costUsdEstimate: row.kind === "search_call" ? WEB_SEARCH_CALL_USD * row.tokensIn : undefined,
        });
      } catch (error) {
        console.warn("voice_usage_record_failed", { model: row.model, cause: error instanceof Error ? error.name : "unknown" });
      }
    }
  };
  return { deps, flushUsage };
}
