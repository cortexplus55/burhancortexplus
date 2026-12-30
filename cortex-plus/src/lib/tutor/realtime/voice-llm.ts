import "server-only";
import { failedRequestId } from "@/lib/billing/usage-meter";
import type OpenAI from "openai";
import { contentModel } from "@/lib/ai/model-router";
import { isReasoningModel, samplingParams } from "@/lib/ai/model-params";

/*
  Sesli öğretmenin cevabını yazan model (4 Aralık 2026, yazı tabanlı ses motoru): /ogretmen yazılı sohbetindeki amiral
  gemisi metin modeli (`contentModel()`, OPENAI_CONTENT_MODEL). Aktif sesli öğretmen yolunda realtime ya da
  mini-realtime cevap üretici YOK.

  Hız için düşünme en düşük kademede: VOICE_REASONING_EFFORT ("none"). Canlı ölçüm (4 Aralık 2026): gpt-6-luna
  "minimal" değerini tanımıyor (none / low / medium / high / xhigh) ve sohbet ucunda araç tanımıyla birlikte yalnız
  "none" kabul ediyor; "none" ile ilk jeton ~0,9 sn. Başka bir model en düşük kademeyi reddederse (400) merdivendeki
  sonraki kademe denenir ve süreç boyunca hatırlanır; araçla hiçbir kademe kabul edilmezse cevap araçsız yazılır (tur
  düşmez; belirsiz kelime için web araması zaten turdan önce yapılır). Akıl yürütmeyen modelde alan gönderilmez.

  Akış olayları: metin parçası, araç çağrısı (yalnız `arastir`: öğretmen tanımadığı ya da doğrulaması gereken bir bilgi
  için web araması ister) ve kullanım.
*/

export const VOICE_REASONING_EFFORT = "none";
/** En düşükten yukarı: model bir kademeyi reddederse sonraki denenir. */
export const VOICE_REASONING_LADDER = ["none", "minimal", "low"] as const;
/** Sesli cevap kısa (2-4 cümle; detay istenirse uzar): akıl yürüten modelde bütçe `samplingParams` ile genişler. */
export const VOICE_MAX_OUTPUT_TOKENS = 500;
export const VOICE_LLM_TIMEOUT_MS = 30_000;

export const RESEARCH_TOOL_NAME = "arastir";

export const RESEARCH_TOOL: OpenAI.Chat.Completions.ChatCompletionTool = {
  type: "function",
  function: {
    name: RESEARCH_TOOL_NAME,
    description:
      "Tanımadığın, emin olmadığın ya da güncel / resmî doğrulama gerektiren bir terim veya bilgi için kısa bir web " +
      "araması yapar. Basit açıklama, sohbet ve hesapta ÇAĞIRMA.",
    parameters: {
      type: "object",
      properties: { sorgu: { type: "string", description: "Aranacak terim ya da kısa soru (Türkçe)." } },
      required: ["sorgu"],
      additionalProperties: false,
    },
  },
};

export type LlmEvent =
  | { type: "text"; text: string }
  | { type: "tool"; id: string; name: string; args: string }
  | { type: "usage"; model: string; tokensIn: number; tokensOut: number };

/** Süreç boyunca hatırlanan kademe (merdivendeki sıra), araçlı ve araçsız çağrı için ayrı. */
const acceptedStep = { tools: 0, plain: 0 };
/** Araçla hiçbir kademe kabul edilmediyse süreç boyunca araçsız yazılır. */
let toolsUnsupported = false;

/** Testler için: süreç boyunca hatırlanan düşünme kademesini sıfırlar. */
export function resetVoiceEffortForTests(): void {
  acceptedStep.tools = 0;
  acceptedStep.plain = 0;
  toolsUnsupported = false;
}

/** 400 ve ileti düşünme kademesinden söz ediyor (desteklenmeyen değer ya da araçla birlikte reddedilen kademe). */
export function effortRejected(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  const message = String((error as { message?: unknown })?.message ?? "");
  return status === 400 && /reasoning_effort|reasoning\.effort/i.test(message);
}

/**
 * Akışlı cevap. `onEvent` her parçada çağrılır; araç çağrısı akış bitince tek olay olarak gelir. Hata çağırana fırlar
 * (yeniden deneme `voice-turn.ts`'te).
 */
export async function streamVoiceAnswer(
  client: OpenAI,
  input: {
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
    tools?: boolean;
    signal: AbortSignal;
    onEvent: (event: LlmEvent) => void;
    onAttempt?: (usage: { cachedInput?: number; model: string; response?: string; request?: string; tokensIn: number; tokensOut: number;
      outcome: "completed" | "failed" | "cancelled" | "unknown" }) => void;
    model?: string;
  },
): Promise<void> {
  const model = input.model ?? contentModel();
  const reasoning = isReasoningModel(model);
  const run = async (effort: string | null, withTools: boolean) => {
    let response: string | undefined, request: string | undefined;
    let served = model;
    let finished = false;
    let tokensIn = 0, tokensOut = 0;
    let cachedInput: number | undefined;
    let completed = false;
    try {
      const call = client.chat.completions.create(
        {
          model,
          messages: input.messages,
          stream: true,
          stream_options: { include_usage: true },
          ...(reasoning && effort ? { reasoning_effort: effort as "low" } : {}),
          ...samplingParams(model, { temperature: 0.5, maxTokens: VOICE_MAX_OUTPUT_TOKENS }),
          ...(withTools ? { tools: [RESEARCH_TOOL], tool_choice: "auto" as const } : {}),
        },
        { signal: input.signal, timeout: VOICE_LLM_TIMEOUT_MS, maxRetries: 0 },
      );
      const result = typeof call.withResponse === "function" ? await call.withResponse() : { data: await call, request_id: null };
      request = result.request_id ?? undefined;
      const stream = result.data;
      const calls = new Map<number, { id: string; name: string; args: string }>();
      for await (const chunk of stream) {
        response ||= chunk.id;
        const choice = chunk.choices[0];
        if (chunk.model && !chunk.model.startsWith(model + "-")) served = chunk.model;
        if (choice?.finish_reason === "stop" || choice?.finish_reason === "tool_calls") finished = true;
        const text = choice?.delta?.content ?? "";
        if (text) input.onEvent({ type: "text", text });
        for (const call of choice?.delta?.tool_calls ?? []) {
          const entry = calls.get(call.index) ?? { id: "", name: "", args: "" };
          if (call.id) entry.id = call.id;
          if (call.function?.name) entry.name += call.function.name;
          if (call.function?.arguments) entry.args += call.function.arguments;
          calls.set(call.index, entry);
        }
        if (chunk.usage) {
          tokensIn = chunk.usage.prompt_tokens ?? 0;
          cachedInput = chunk.usage.prompt_tokens_details?.cached_tokens;
          tokensOut = chunk.usage.completion_tokens ?? 0;
          input.onEvent({
            type: "usage",
            model,
            tokensIn: chunk.usage.prompt_tokens ?? 0,
            tokensOut: chunk.usage.completion_tokens ?? 0,
          });
        }
      }
      for (const call of calls.values()) {
        if (call.name) input.onEvent({ type: "tool", id: call.id || `call_${calls.size}`, name: call.name, args: call.args });
      }
      completed = true;
    } catch (error) {
      request ??= failedRequestId(error);
      throw error;
    } finally {
      input.onAttempt?.({ model: served, cachedInput, response, request, tokensIn, tokensOut,
        outcome: input.signal.aborted ? "cancelled" : !completed ? "failed" : finished ? "completed" : "unknown" });
    }
  };
  if (!reasoning) {
    await run(null, Boolean(input.tools));
    return;
  }
  let withTools = Boolean(input.tools) && !toolsUnsupported;
  const key = () => (withTools ? "tools" : "plain");
  for (;;) {
    const step = acceptedStep[key()];
    const effort = VOICE_REASONING_LADDER[step]!;
    try {
      await run(effort, withTools);
      return;
    } catch (error) {
      if (input.signal.aborted || !effortRejected(error)) throw error;
      if (step + 1 < VOICE_REASONING_LADDER.length) {
        // Model bu kademeyi kabul etmedi: bir üst kademe, süreç boyunca hatırlanır.
        acceptedStep[key()] = step + 1;
        console.warn("voice_reasoning_effort_fallback", { model, from: effort, to: VOICE_REASONING_LADDER[step + 1], tools: withTools });
        continue;
      }
      if (!withTools) throw error;
      // Araçla hiçbir kademe kabul edilmedi: cevap araçsız yazılır (tur düşmez), süreç boyunca hatırlanır.
      toolsUnsupported = true;
      withTools = false;
      console.warn("voice_reasoning_tools_disabled", { model });
    }
  }
}
