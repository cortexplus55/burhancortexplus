import "server-only";
import { createHash, randomUUID } from "node:crypto";

/** SDK hatası requestID, bazı taşıyıcılar request_id döndürüyor. */
export function failedRequestId(error: unknown): string | undefined {
  const e = error as { requestID?: unknown; request_id?: unknown } | undefined;
  const request = e?.requestID ?? e?.request_id;
  return typeof request === "string" && request ? request : undefined;
}

export type UsageTrace = {
  /** Yalnız sunucu bağlamı. Ham anahtarlar veya öğrenci metni kaydedilmez. */
  operation?: string;
  turn?: string;
  /** Sağlayıcı yanıtı veya her gerçek çağrı için ayrı üretilmiş yerel kimlik. */
  response?: string;
  request?: string;
  scope?: "qa" | "application";
  /** Ödenecek dakika varsayılmaz. Yalnız doğrulanmış oturumun açılış durumu. */
  minuteAtStart?: number;
  /** Girdi toplamı içinde bir alt küme. Kullanıma tekrar eklenmez. */
  cachedInput?: number;
  localResponse?: string;
  attempt?: number;
  stage?: "tts" | "stt" | "llm" | "search" | "search_call" | "ocr" | "embedding" | "lesson";
  basis?: "gift" | "exempt" | "voice_meter" | "technical" | "included" | "preparation" | "reservation" | "unlinked" | "free";
  outcome?: "completed" | "failed" | "cancelled" | "unknown";
  measurement?: "reported" | "derived" | "unknown";
  unit?: "tokens" | "characters" | "audio_tokens" | "third_seconds" | "calls" | "images" | "kb_characters";
};

export function usageIdentity(input: {
  userId: string; model: string; actionCode: string; reservationId?: string | null; trace?: UsageTrace;
}, measured: boolean, priced: boolean) {
  const { userId, model, actionCode, reservationId, trace = {} } = input;
  const digest = (s: string) => createHash("sha256").update(userId + ":" + s).digest("hex");
  const provider = /^(gpt-|o[1-9](?:-|$)|text-embedding-|web_search_call$|tts-|whisper-)/.test(model) ? "openai" : "unknown";
  const unit = trace.unit ?? (actionCode === "STT_TRANSCRIBE" ? "kb_characters"
    : model.endsWith("-audio") ? "audio_tokens" : "tokens");
  const response = digest(provider + ":" + (trace.response || trace.request || trace.localResponse || randomUUID()));
  // Aynı yanıtın metin ve ses bileşenleri farklı fiyatlanır. Bir yeniden yazımda
  // işlem/deneme sırası değişse de aynı bileşen yalnız bir kez deftere girer.
  const key = digest(response + ":" + unit);
  const id = [key.slice(0, 8), key.slice(8, 12), "8" + key.slice(13, 16), "8" + key.slice(17, 20), key.slice(20, 32)].join("-");
  const basis = trace.basis ?? (reservationId ? "reservation"
    : /_PREFETCH$|^SHARED_CONTENT_|^PREP_SPINE$/.test(actionCode) ? "preparation"
    : /^(TTS_MIGRATION|DOCUMENT_CLEAN|CHAT_TITLE|TUTOR_MEMORY_NOTE|TOPIC_MAP_GROUP|TOPIC_UNITS|PREP_TITLE)$/.test(actionCode)
      ? "technical" : "unlinked");
  const operation = trace.operation || reservationId;
  return { id, metering: {
    v: 1, provider, unit, basis, response, identity: trace.response || trace.request ? "provider" : "local",
    request: trace.request ? digest(provider + ":" + trace.request) : null,
    scope: trace.scope ?? "application", minuteAtStart: trace.minuteAtStart ?? null,
    cachedInput: measured && Number.isSafeInteger(trace.cachedInput) && (trace.cachedInput ?? -1) >= 0 ? trace.cachedInput : null,
    operation: operation ? digest(operation) : null,
    turn: trace.turn ? digest(trace.turn) : null, attempt: trace.attempt ?? null,
    stage: trace.stage ?? "other", outcome: trace.outcome ?? "unknown",
    measurement: measured ? trace.measurement ?? (trace.stage ? "reported" : "unspecified") : "unknown",
    price: priced ? "estimated" : "unknown",
  } };
}
