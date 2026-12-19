import "server-only";
import { createHash } from "node:crypto";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { hedgedModeration } from "@/lib/ai/moderation";
import { openaiClient } from "@/lib/ai/openai-client";
import { env } from "@/lib/env";
import { redisPipeline } from "@/lib/rate-limit";
import type { MeaningReader } from "./answer-meaning";

const LIMIT = 20;
const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex");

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
  if (!env.OPENAI_API_KEY?.trim() || !env.OPENAI_STANDARD_MODEL?.trim() || !userId.trim() || !digest.trim()) return false;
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

// Reserved calls only. No provider output is a grade until parseMeaning checks
// the quoted evidence against both the student and the stored source.
export const readMeaning: MeaningReader = async (system, user) => {
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.OPENAI_STANDARD_MODEL?.trim();
  if (!apiKey || !model || !system.trim() || user.length > 5000) return null;
  try {
    const { student } = JSON.parse(user);
    if (typeof student !== "string" || !student.trim() || student.length > 900) return null;
    const moderation = await hedgedModeration(student, undefined, { budgetMs: 1500 });
    if ("error" in moderation || !Array.isArray(moderation.flagged) || moderation.flagged.length) return null;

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
    const choice = response.choices[0];
    if (choice?.finish_reason !== "stop" || choice.message.refusal || !choice.message.content) return null;
    const data: unknown = JSON.parse(choice.message.content);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
};
