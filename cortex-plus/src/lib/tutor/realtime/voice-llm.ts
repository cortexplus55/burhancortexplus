import "server-only";
import type OpenAI from "openai";
import { contentModel } from "@/lib/ai/model-router";
import { isReasoningModel, samplingParams } from "@/lib/ai/model-params";

/*
  Sesli öğretmenin cevabını yazan model (4 Aralık 2026, yazı tabanlı ses motoru): /ogretmen yazılı sohbetindeki amiral
  gemisi metin modeli (`contentModel()`, OPENAI_CONTENT_MODEL). Aktif sesli öğretmen yolunda realtime ya da
  mini-realtime cevap üretici YOK.

  Hız için düşünme en düşük uygun kademede: önce VOICE_REASONING_EFFORT ("minimal"); model bu değeri kabul etmezse (400)
  bir kez "low" ile denenir ve süreç boyunca "low" hatırlanır. Akıl yürütmeyen modelde alan gönderilmez.

  Akış olayları: metin parçası, araç çağrısı (yalnız `arastir`: öğretmen tanımadığı ya da doğrulaması gereken bir bilgi
  için web araması ister) ve kullanım.
*/

export const VOICE_REASONING_EFFORT = "minimal";
export const VOICE_REASONING_FALLBACK = "low";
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

let effortOverride: string | null = null;

/** Testler için: süreç boyunca hatırlanan düşünme kademesini sıfırlar. */
export function resetVoiceEffortForTests(): void {
  effortOverride = null;
}

function effortRejected(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  const message = String((error as { message?: unknown })?.message ?? "");
  return status === 400 && /reasoning_effort|reasoning\.effort|unsupported value|minimal/i.test(message);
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
    model?: string;
  },
): Promise<void> {
  const model = input.model ?? contentModel();
  const reasoning = isReasoningModel(model);
  const run = async (effort: string | null) => {
    const stream = await client.chat.completions.create(
      {
        model,
        messages: input.messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(reasoning && effort ? { reasoning_effort: effort as "low" } : {}),
        ...samplingParams(model, { temperature: 0.5, maxTokens: VOICE_MAX_OUTPUT_TOKENS }),
        ...(input.tools ? { tools: [RESEARCH_TOOL], tool_choice: "auto" as const } : {}),
      },
      { signal: input.signal, timeout: VOICE_LLM_TIMEOUT_MS, maxRetries: 0 },
    );
    const calls = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      const choice = chunk.choices[0];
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
  };
  const effort = reasoning ? (effortOverride ?? VOICE_REASONING_EFFORT) : null;
  try {
    await run(effort);
  } catch (error) {
    if (!reasoning || effort === VOICE_REASONING_FALLBACK || input.signal.aborted || !effortRejected(error)) throw error;
    // Model en düşük kademeyi kabul etmedi: bir üst kademe, süreç boyunca hatırlanır.
    effortOverride = VOICE_REASONING_FALLBACK;
    console.warn("voice_reasoning_effort_fallback", { model, from: effort, to: VOICE_REASONING_FALLBACK });
    await run(VOICE_REASONING_FALLBACK);
  }
}
