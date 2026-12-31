import "server-only";
import { failedRequestId } from "@/lib/billing/usage-meter";
import type OpenAI from "openai";
import { openaiClient } from "@/lib/ai/openai-client";
import { billedModel } from "@/lib/learning/teacher-tier";
import { recordUsage, type UsageCode } from "@/lib/credits/service";

type Part = OpenAI.Chat.Completions.ChatCompletion | OpenAI.Chat.Completions.ChatCompletionChunk;
type Context = {
  apiKey?: string; userId: string; actionCode: UsageCode;
  reservationId: string | null; operation: string; technical?: boolean;
};

/**
 * Yalnız sohbetin await create ve for await yolları. Taslak, denetçi ve yeniden
 * yazım ayrı yanıtlardır. İstemciye giden metni veya istemi kayda alma.
 */
export function meteredChatClient(service: Parameters<typeof recordUsage>[0], input: Context): OpenAI {
  const { userId, actionCode, reservationId, operation } = input;
  let attempt = 0;
  const record = async (model: string, outcome: "completed" | "failed" | "cancelled" | "unknown",
    response?: string, request?: string, usage?: Part["usage"]) => {
    try {
      await recordUsage(service, {
        userId, actionCode, reservationId, model,
        tokensIn: usage?.prompt_tokens ?? 0, tokensOut: usage?.completion_tokens ?? 0,
        trace: { operation, stage: "llm", response, request, outcome, attempt: ++attempt,
          cachedInput: usage?.prompt_tokens_details?.cached_tokens,
          basis: input.technical ? "technical" : reservationId ? "reservation" : "unlinked",
          measurement: usage?.prompt_tokens == null || usage.completion_tokens == null ? "unknown" : "reported" },
      });
    } catch { /* Ölçüm hatası yeni üretime ya da kredi iadesine yol açmaz. */ }
  };
  const switches: Promise<void>[] = [];
  const client = openaiClient({ apiKey: input.apiKey }, undefined, (from, _to, request) => {
    switches.push(record(from, "failed", undefined, request));
  });
  const create = async (body: OpenAI.Chat.Completions.ChatCompletionCreateParams, options?: { signal?: AbortSignal | null }) => {
    let model = body.model as string;
    let response: string | undefined, request: string | undefined, tier: string | null | undefined;
    let usage: Part["usage"];
    let finish: string | null | undefined;
    const read = (part: Part) => {
      response ||= part.id;
      usage = part.usage ?? usage;
      tier = part.service_tier ?? tier;
      if (part.model && !part.model.startsWith(body.model + "-")) model = part.model;
      finish = part.choices?.[0]?.finish_reason ?? finish;
    };
    const save = async (ended: boolean) => {
      const outcome = options?.signal?.aborted ? "cancelled" : !ended ? "failed"
        : finish === "stop" || finish === "tool_calls" ? "completed" : "unknown";
      await Promise.all([...switches.splice(0), record(billedModel(model, tier), outcome, response, request, usage)]);
    };
    async function* observe(stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>) {
      let ended = false;
      try {
        for await (const chunk of stream) {
          read(chunk);
          yield chunk;
        }
        ended = true;
      } finally { await save(ended); }
    }
    try {
      const call = client.chat.completions.create(body, options);
      const result = typeof call.withResponse === "function" ? await call.withResponse() : { data: await call, request_id: null };
      request = result.request_id ?? undefined;
      if (Symbol.asyncIterator in result.data) return observe(result.data);
      read(result.data);
      await save(true);
      return result.data;
    } catch (error) {
      request ??= failedRequestId(error);
      await save(false);
      throw error;
    }
  };
  // Paylaşılan SDK nesnesini değiştirme. Mevcut sohbet yalnız bu yöntemi ve baseURL'i kullanır.
  return Object.create(client, { chat: { value: { completions: { create } } } });
}
