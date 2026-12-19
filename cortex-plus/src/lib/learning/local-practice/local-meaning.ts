import "server-only";
import { createHash } from "node:crypto";
import { assessMeaning, meaningInput, type MeaningDecision, type MeaningReader } from "../answer-meaning";
import type { Command, Practice } from "./contract";
import { practiceRoot } from "./gate";

const timeoutMs = 3000;
const maxBytes = 16 * 1024;

// Opt in on an isolated development runner with the model already installed.
// Neither the address, model nor transport options come from the lesson or request.
const loopback: MeaningReader = async (system, user) => {
  const response = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST", redirect: "error", cache: "no-store", credentials: "omit",
    headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: "qwen3:4b", stream: false, think: false, format: "json",
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      options: { temperature: 0, num_predict: 512 },
    }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const stream = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0, body = "";
  try {
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) return null;
      body += decoder.decode(value, { stream: true });
    }
    const packet = JSON.parse(body + decoder.decode());
    if (packet?.done !== true || packet.error || typeof packet.message?.content !== "string") return null;
    return JSON.parse(packet.message.content) as unknown;
  } finally {
    await stream.cancel();
  }
};

const pending = new Map<string, Promise<MeaningDecision | null>>();
const enabled = () => process.env.NODE_ENV !== "production" && practiceRoot();

export async function resolveLocalMeaning(p: Practice, phase: "apply" | "retry" | "transfer", cmd: Command, reader?: MeaningReader) {
  const root = enabled();
  if (!root || (!reader && process.env.CORTEX_LOCAL_PRACTICE_MEANING !== "ollama")) return null;
  const input = meaningInput(p[phase].check, cmd.text);
  if (!input) return null;

  // Coalesce only simultaneous requests for the identical run, question and answer.
  // Published checkpoints / RPC replay remain the authority. Never cache a grade.
  const id = createHash("sha256").update(JSON.stringify([root, p.userId, p.attemptId, p.generationId,
    phase, cmd.revision, cmd.requestId, input])).digest("hex");
  const running = pending.get(id);
  if (running) return running;
  if (pending.size >= 8) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
  const decision = Promise.race([assessMeaning(input, reader ?? loopback), deadline])
    .then(result => enabled() === root ? result : null)
    .finally(() => {
      clearTimeout(timer);
      pending.delete(id);
    });
  pending.set(id, decision);
  return decision;
}
