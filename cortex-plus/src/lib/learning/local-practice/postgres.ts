import "server-only";
import { createHash, createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { advanceWithMeaning, view, type Checkpoint, type Command, type Practice } from "./contract";
import type { MeaningReader } from "../answer-meaning";
import { localDatabase } from "./gate";

const timestamp = z.number().int().positive().safe();
const snapshot = z.object({
  turns: z.array(z.object({
    phase: z.enum(["example", "apply", "repair", "retry", "result", "report"]),
    revision: z.number().int().min(1).max(6),
    answer: z.enum(["apply", "retry", "transfer"]).optional(),
    correct: z.boolean().optional(),
    point: z.number().int().min(0).max(3).optional(),
    at: timestamp,
    dueAt: timestamp.optional(),
    available: z.boolean().optional(),
  }).strict()).max(6),
}).strict();

async function exchange(service: SupabaseClient, p: Practice, command?: Record<string, unknown>) {
  if (!localDatabase()) throw new Error("practice_closed");
  const { userId, prepId, nodeId, attemptId, generationId, topicId, documentId, page, file, conceptId, concept } = p;
  const { data, error } = await service.rpc("lesson_practice_turn", {
    p_identity: { userId, prepId, nodeId, attemptId, generationId, topicId, documentId, page, file, conceptId, concept,
      contractHash: createHash("sha256").update(JSON.stringify(p)).digest("hex") },
    p_command: command ?? null,
  });
  if (error) throw new Error("practice_unavailable");
  if (data?.error === "conflict" || data?.error === "not_found") return "conflict" as const;
  const state: Checkpoint = { phase: "intro", revision: 0, answers: {} };
  for (const row of snapshot.parse(data).turns) {
    if (row.revision !== state.revision + 1) throw new Error("invalid_sequence");
    state.revision = row.revision;
    state.phase = row.phase;
    if (row.answer) {
      if (row.correct == null || state.answers[row.answer]) throw new Error("invalid_answer");
      state.answers[row.answer] = { correct: row.correct, at: row.at, point: row.point };
    }
    if (row.phase === "result") {
      if (row.dueAt == null || row.available == null) throw new Error("invalid_deadline");
      state.completedAt = row.at;
      state.dueAt = row.dueAt;
      state.available = row.available;
    }
  }
  return state;
}

export async function readDatabase(service: SupabaseClient, p: Practice) {
  const state = await exchange(service, p);
  return state === "conflict" ? null : state;
}

export async function writeDatabase(service: SupabaseClient, p: Practice, state: Checkpoint, cmd: Command, reader?: MeaningReader) {
  const key = localDatabase();
  if (!key || cmd.revision > state.revision) return "conflict";
  // A per-run server key prevents offline guessing of short answers from a stored digest.
  // No raw text, client-selected outcome, future question or client clock goes to the RPC.
  const { action, requestId, revision } = cmd;
  const hash = createHmac("sha256", key).update(JSON.stringify([p.attemptId, requestId, action, revision, cmd.text ?? ""])).digest("hex");
  const command: Record<string, unknown> = { action, requestId, revision, hash };
  if (cmd.revision === state.revision) {
    // Reuse the protected grader. Only the database assigns timestamps and adjudicates races.
    const proposed = await advanceWithMeaning(p, state, cmd, 0, reader);
    if (typeof proposed === "string") return proposed;
    if (action === "submit") {
      const phase = view(p, state, 0).phase;
      if (phase !== "apply" && phase !== "retry" && phase !== "transfer") return "conflict";
      const outcome = proposed.answers[phase]!;
      command.correct = outcome.correct;
      if (!outcome.correct) command.point = outcome.point;
    }
  }
  // For older revisions only the matching stored request may replay. Never regrade a stale answer.
  const saved = await exchange(service, p, command);
  return saved === "conflict" ? saved : view(p, saved, 0);
}
