import "server-only";
import { randomUUID } from "node:crypto";
import { failedRequestId, type UsageTrace } from "@/lib/billing/usage-meter";
import type { SpeechAttempt } from "@/lib/ai/speech";
import type { RealtimeSessionState } from "./store";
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
  VOICE_SEARCH_MODEL,
} from "@/lib/tutor/realtime/voice-speech";
import { LIVE_STT, type LiveSttUsage } from "./live-transcription";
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
    session?: Pick<RealtimeSessionState, "id" | "access"> & Partial<Pick<RealtimeSessionState, "minutes">>;
    /** Yerel deneme fikstürü: öğrenci belgesi yok, gider satırı veritabanına değil fikstür kaydına. */
    documents?: boolean;
    record?: (row: UsageRow) => Promise<void>;
    /** A4 eki (bayrak `prep_station_context`): web aramasına yalnız konu gider, belge metni gitmez. */
    topicOnlySearch?: boolean;
    /** G3: öğrencinin sözünü denetle (bayrak `moderation_v2` öğrencide açıksa; kapalıyken denetim çağrılmaz). */
    screen?: boolean;
  } = {},
): { deps: VoiceTurnDeps; flushUsage: () => Promise<void>; meterLive: (usage: LiveSttUsage) => void } {
  const apiKey = process.env.OPENAI_API_KEY;
  let switched = false;
  const client = openaiClient({ apiKey, maxRetries: 0 });
  const rows: (UsageRow & { trace?: UsageTrace })[] = [];
  const turn = randomUUID();
  const session = options.session;
  const minuteAtStart = session?.minutes?.at(-1)?.minute;
  const basis = session?.access === "gift" ? "gift" : session?.access === "founder" ? "exempt"
    : session?.access === "paid" ? "voice_meter" : "unlinked";
  // İptal veya bir kardeş isteğin reddi, başlamış çağrıların kullanımını düşürmesin.
  const pending = new Set<Promise<unknown>>();
  const track = <T>(promise: Promise<T>) => {
    pending.add(promise);
    return promise.finally(() => { pending.delete(promise); });
  };
  let sttStarted = false;
  let llmAttempt = 0;
  const speech = (entry: SpeechAttempt, attempt: number) => {
    const localResponse = randomUUID();
    for (const row of entry.usage) rows.push({ kind: "tts", ...row,
      trace: { localResponse, response: entry.response, outcome: entry.outcome, attempt,
        cachedInput: row.model.endsWith("-audio") ? undefined : entry.cachedInput,
        ...(entry.characters ? { measurement: "derived", unit: "characters" } : {}) } });
  };
  let prepared: ReturnType<typeof prepareSpeech>;
  const log = (event: string, data: Record<string, unknown>) => console.info(event, data);
  const deps: VoiceTurnDeps = {
    prepareVoice: signal => { prepared ??= prepareSpeech(signal); },
    verifiedOpenAI: /^https:\/\/api\.openai\.com\/v1\/?$/.test(client.baseURL),
    now: () => Date.now(),
    stt: (file, signal) => {
      sttStarted = true;
      let attempt = 1;
      return track(transcribeVoice(client, file, { signal, log, onFailure: (model, request) => {
        rows.push({ kind: "stt", model, tokensIn: 0, tokensOut: 0,
          trace: { request, attempt: attempt++, unit: "third_seconds", outcome: signal.aborted ? "cancelled" : "failed" } });
      } }).then(result => {
        rows.push({ kind: "stt", model: result.model, tokensIn: Math.max(1, Math.round((result.reportedSeconds ?? result.seconds) * 3)), tokensOut: 0,
          trace: { request: result.requestId, attempt, unit: "third_seconds",
            measurement: result.reportedSeconds ? "reported" : "derived", outcome: "completed" } });
        return result;
      }));
    },
    usedBackup: () => switched,
    llm: (input) => {
      let backup = "";
      const answerClient = openaiClient({ apiKey, maxRetries: 0 }, () => { switched = true; }, (from, to, request) => {
        rows.push({ kind: "llm", model: from, tokensIn: 0, tokensOut: 0,
          trace: { request, outcome: "failed", attempt: ++llmAttempt } });
        backup = to;
      });
      prepared ??= prepareSpeech(input.signal);
      return track(streamVoiceAnswer(answerClient, { ...input, messages: input.messages as never,
        onEvent: event => { if (event.type !== "usage") input.onEvent(event); },
        onAttempt: ({ response, request, outcome, cachedInput, ...usage }) => {
          rows.push({ kind: "llm", ...usage, model: backup || usage.model,
            trace: { response, request, outcome, cachedInput, attempt: ++llmAttempt } });
          backup = "";
        },
      }));
    },
    tts: input => {
      let attempt = 0;
      return track(synthesizeVoiceSentence(client, input, prepared, entry => speech(entry, ++attempt))
        .then(result => attempt ? { ...result, usage: [] } : result));
    },
    ...(options.screen === false
      ? {}
      : {
          screen: async (text: string) => {
            const result = await screenStudentInput(service, { userId, text, scope: "voice" });
            return result.blocked ? result.spoken : null;
          },
        }),
    filler: input => track(fillerAudio(client, input, entry => speech(entry, 1))),
    searchDocuments: (query, signal, ids) => options.documents === false || signal.aborted
      ? Promise.resolve([])
      : track(searchVoiceDocuments(service, userId, query, ids, session ? { operation: session.id, turn, basis } : undefined)),
    searchWeb: (query, signal) => {
      const localResponse = randomUUID();
      const tool = (calls: number | null, trace: UsageTrace) => {
        if (calls === 0) return;
        rows.push({ kind: "search_call", model: "web_search_call", tokensIn: calls ?? 0, tokensOut: 0,
          trace: { ...trace, unit: "calls", measurement: calls === null ? "unknown" : "reported" } });
      };
      let served = VOICE_SEARCH_MODEL;
      const searchClient = openaiClient({ apiKey, maxRetries: 0 }, undefined, (from, to, request) => {
        const trace: UsageTrace = { localResponse: randomUUID(), request, outcome: "failed" };
        rows.push({ kind: "search", model: from, tokensIn: 0, tokensOut: 0, trace });
        tool(null, trace);
        served = to;
      });
      return track(searchVoiceWeb(searchClient, {
        query: options.topicOnlySearch ? topicOnlyQuery(query) : query,
        signal,
        onUsage: ({ response, request, outcome, calls, ...usage }) => {
          const trace = { response, request, localResponse, outcome };
          rows.push({ kind: "search", ...usage, trace });
          tool(calls, trace);
        },
      }).catch(error => {
        const trace: UsageTrace = { localResponse, request: failedRequestId(error), outcome: signal.aborted ? "cancelled" : "failed" };
        rows.push({ kind: "search", model: served, tokensIn: 0, tokensOut: 0, trace });
        tool(null, trace);
        throw error;
      }));
    },
    ttsModel: ttsModel(),
    usage: row => {
      if (row.kind === "stt" && sttStarted) return;
      rows.push({ ...row, trace: row.kind === "stt" ? { unit: "third_seconds", measurement: "derived" }
        : row.kind === "search_call" ? { unit: "calls", measurement: "derived" } : {} });
    },
    log,
  };
  const flushUsage = async () => {
    prepared?.close();
    await Promise.allSettled([...pending]);
    for (const row of rows.splice(0)) {
      try {
        if (options.record) {
          await options.record({ kind: row.kind, model: row.model, tokensIn: row.tokensIn, tokensOut: row.tokensOut });
          continue;
        }
        await recordUsage(service, {
          userId,
          actionCode: "REALTIME_VOICE",
          trace: { operation: session?.id, minuteAtStart, turn, stage: row.kind, basis, ...row.trace },
          model: row.model,
          tokensIn: row.tokensIn,
          tokensOut: row.tokensOut,
          costUsdEstimate: row.kind === "search_call" && row.tokensIn > 0 ? WEB_SEARCH_CALL_USD * row.tokensIn : undefined,
        });
      } catch (error) {
        console.warn("voice_usage_record_failed", { model: row.model, cause: error instanceof Error ? error.name : "unknown" });
      }
    }
  };
  const meterLive = ({ response, outcome, seconds, reported }: LiveSttUsage) => {
    // Tek bağlantı tek söz. runVoiceTurn başarıyı yeniden bildirse de çift sayma.
    if (sttStarted) return;
    sttStarted = true;
    rows.push({ kind: "stt", model: LIVE_STT, tokensIn: seconds ? Math.max(1, Math.round(seconds * 3)) : 0, tokensOut: 0,
      trace: { response, attempt: 1, unit: "third_seconds", outcome, measurement: reported ? "reported" : "derived" } });
  };
  return { deps, flushUsage, meterLive };
}
