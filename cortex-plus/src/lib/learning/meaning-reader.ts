import "server-only";
import { createHash } from "node:crypto";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { hedgedModeration } from "@/lib/ai/moderation";
import { openaiClient } from "@/lib/ai/openai-client";
import { env } from "@/lib/env";
import { redisPipeline } from "@/lib/rate-limit";
import { MEANING_SYSTEM, meaningInput, type MeaningReader } from "./answer-meaning";

const LIMIT = 20;
const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex");

// Server-only opt-in for the meaning reader. Moderation always needs the OpenAI
// key. A broken explicit selection must not fall through to another model.
function readerTarget() {
  const openAIKey = env.OPENAI_API_KEY?.trim();
  if (!openAIKey) return null;
  const gatewayModel = process.env.CP_SEMANTIC_GATEWAY_MODEL?.trim();
  if (gatewayModel) {
    if (gatewayModel !== "openai/gpt-oss-120b" && gatewayModel !== "alibaba/qwen4-35b-a3b") return null;
    const apiKey = env.AI_GATEWAY_API_KEY?.trim();
    return apiKey ? { gateway: true, model: gatewayModel, apiKey } : null;
  }
  const model = env.OPENAI_STANDARD_MODEL?.trim();
  return model ? { gateway: false, model, apiKey: openAIKey } : null;
}

// One atomic operation. A duplicate does not spend a slot. The 24-hour window
// starts on first use and subsequent calls cannot move its expiry.
const reserve = `
  redis.call('SET', KEYS[1], '0', 'EX', 86400, 'NX')
  local ttl = redis.call('TTL', KEYS[1])
  local used = tonumber(redis.call('GET', KEYS[1]))
  if ttl < 0 or ttl > 86400 or not used or used < 0 or used >= tonumber(ARGV[1]) then return 0 end
  if not redis.call('SET', KEYS[2], '1', 'EX', 300, 'NX') then return 0 end
  return redis.call('INCR', KEYS[1])
`;

export async function reserveMeaning(userId: string, digest: string): Promise<boolean> {
  if (!readerTarget() || !userId.trim() || !digest.trim()) return false;
  try {
    const key = `cortex:meaning:{${fingerprint(userId)}}`;
    const rows = await redisPipeline([
      ["EVAL", reserve, "2", key + ":day", key + ":" + fingerprint(digest), String(LIMIT)],
    ]);
    const count = rows?.[0];
    return rows?.length === 1 && typeof count === "number" && Number.isInteger(count) && count > 0 && count <= LIMIT;
  } catch {
    return false;
  }
}

type CompletionChoice = {
  finish_reason?: unknown;
  message?: { refusal?: unknown; content?: unknown };
};

function readEvidence(choice?: CompletionChoice) {
  const content = choice?.message?.content;
  if (choice?.finish_reason !== "stop" || choice.message?.refusal || typeof content !== "string" || !content) return null;
  const data: unknown = JSON.parse(content);
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

// One HTTP request, no SDK retry, secondary model or user/account metadata.
// Rebuild the four permitted fields before crossing the provider boundary.
async function gatewayEvidence(apiKey: string, model: string, user: string) {
  const { question, criteria, source, student } = JSON.parse(user);
  if (!Array.isArray(criteria)) return null;
  const input = meaningInput({ type: "explain", prompt: question, expectedPoints: criteria, explanation: source }, student);
  if (!input) return null;
  const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST", redirect: "error", cache: "no-store", credentials: "omit",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model, stream: false, store: false, max_completion_tokens: 1536,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: MEANING_SYSTEM }, { role: "user", content: JSON.stringify(input) }],
    }),
  });
  if (!response.ok || response.redirected) {
    await response.body?.cancel();
    return null;
  }
  const packet: { model?: unknown; error?: unknown; choices?: CompletionChoice[] } = await response.json();
  if (packet?.error || packet?.model !== model || !Array.isArray(packet.choices) || packet.choices.length !== 1) return null;
  return readEvidence(packet.choices[0]);
}

// Reserved calls only. No provider output is a grade until parseMeaning checks
// the quoted evidence against both the student and the stored source.
export const readMeaning: MeaningReader = async (system, user) => {
  const target = readerTarget();
  if (!target || !system.trim() || user.length > 5000 || (target.gateway && system !== MEANING_SYSTEM)) return null;
  const { apiKey, model } = target;
  try {
    const { student } = JSON.parse(user);
    if (typeof student !== "string" || !student.trim() || student.length > 900) return null;
    const moderation = await hedgedModeration(student, undefined, { budgetMs: 1500 });
    if ("error" in moderation || !Array.isArray(moderation.flagged) || moderation.flagged.length) return null;
    if (target.gateway) return await gatewayEvidence(apiKey, model, user);

    // The shared client can otherwise send a second request to a fallback
    // model independently of the SDK retry count. Limit this invocation only.
    let sent = false;
    const client = openaiClient({
      apiKey, timeout: 5000, maxRetries: 0,
      fetch: async (input, init) => {
        if (sent) throw new Error("meaning_single_request");
        sent = true;
        return fetch(input, init);
      },
    });
    const response = await client.chat.completions.create({
      model, store: false, max_completion_tokens: 1536,
      ...reasoningEffortFor(model, "low"),
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    });
    return readEvidence(response.choices[0]);
  } catch {
    return null;
  }
};
