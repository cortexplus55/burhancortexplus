import "server-only";
import type OpenAI from "openai";
import { recordUsage, type UsageCode } from "@/lib/credits/service";
import { billedModel } from "./teacher-tier";

/** Aynı hazırlığın üretim, denetim ve tekrarlarını bağlar. Gider bir hak veya teslim kararı değildir. */
export async function teacherCompletion(
  service: Parameters<typeof recordUsage>[0],
  input: { userId: string; actionCode: UsageCode; model: string; reservationId?: string | null; operation: string; attempt: number },
  request: Promise<OpenAI.Chat.Completions.ChatCompletion>,
) {
  let response: OpenAI.Chat.Completions.ChatCompletion | undefined;
  try {
    response = await request;
    return response;
  } finally {
    const { userId, actionCode, model, reservationId, operation, attempt } = input;
    const served = response?.model;
    const actual = !served || served.startsWith(model + "-") ? model : served;
    await recordUsage(service, {
      userId, actionCode, reservationId, model: billedModel(actual, response?.service_tier),
      tokensIn: response?.usage?.prompt_tokens ?? 0,
      tokensOut: response?.usage?.completion_tokens ?? 0,
      trace: { operation: reservationId || operation, stage: "llm", response: response?.id, attempt,
        outcome: response?.choices[0]?.finish_reason === "stop" ? "completed" : response ? "unknown" : "failed" },
    }).catch(() => undefined);
  }
}
