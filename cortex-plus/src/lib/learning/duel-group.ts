import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { changeStudy, type StudyMode, type StudySnapshot } from "./duel-study";

type Duel = { id: string; creator_id: string; exam_prep_id: string };
const eventType = "duel_study";
const ms = z.number().int().nonnegative();
const payload = z.object({
  revision: ms, mode: z.enum(["study", "break", "stopped"]), since: ms, studyMs: ms, breakMs: ms,
  partner: z.string().length(64).nullable(),
});
type State = z.infer<typeof payload>;
type Entry = { id: string; state: State };
export type StudyCommand = { action: "invite" } | { action: "join"; invite: string }
  | { action: StudyMode; revision: number };

// Kurucunun olay kaydına arkadaşının hesap kimliği, adı ve yanıtları yazılmaz.
function tag(duel: Duel, userId: string) {
  return createHash("sha256").update(duel.id + ":" + userId).digest("hex");
}

export function inPair(duel: Duel, entry: Entry, userId: string | null) {
  return !!userId && (userId === duel.creator_id || tag(duel, userId) === entry.state.partner);
}

export async function readStudy(service: SupabaseClient, duel: Duel): Promise<Entry | null> {
  const { data, error } = await service.from("adaptive_learning_events").select("id,payload")
    .eq("user_id", duel.creator_id).eq("exam_prep_id", duel.exam_prep_id)
    .eq("event_type", eventType).eq("topic_key", duel.id)
    .order("idempotency_key", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("study_read_failed");
  return data ? { id: data.id, state: payload.parse(data.payload) } : null;
}

export async function allowed(service: SupabaseClient, duel: Duel, userId: string) {
  if (userId === duel.creator_id) return true;
  const { data, error } = await service.from("duel_blocks").select("blocker_id")
    .in("blocker_id", [duel.creator_id, userId]).in("blocked_user_id", [duel.creator_id, userId]).limit(1);
  if (error) throw new Error("study_check_failed");
  return data?.length === 0;
}

/** Bağlantıyı görmek yetmez. Eski açık düellolarda da yalnız tamamlanmış bir tur katılım sayılır. */
export async function duelAudience(service: SupabaseClient, duel: Duel, userId: string | null, length: number) {
  if (!userId) return null;
  const entry = await readStudy(service, duel);
  if (entry && !inPair(duel, entry, userId)) return null;
  if (!(await allowed(service, duel, userId))) return null;
  if (!entry && userId !== duel.creator_id) {
    const { data, error } = await service.from("prep_duel_runs").select("answers")
      .eq("duel_id", duel.id).eq("player_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error || !length || !Array.isArray(data?.answers) || data.answers.length !== length) return null;
  }
  return audienceFor(duel, entry);
}

function audienceFor(duel: Duel, entry: Entry | null) {
  return { entry, includes: (id: string | null) => !entry || inPair(duel, entry, id) };
}

export async function pairedResults(service: SupabaseClient, duel: Duel, userId: string) {
  const entry = await readStudy(service, duel);
  if (!entry || !inPair(duel, entry, userId) || !(await allowed(service, duel, userId))) return null;
  return { clock: snapshot(entry, false), audience: audienceFor(duel, entry) };
}

function snapshot(entry: Entry, invite: boolean): StudySnapshot & { invite?: string } {
  const { partner, ...clock } = entry.state;
  return { ...clock, serverNow: Date.now(), paired: !!partner, ...(invite && !partner ? { invite: entry.id } : {}) };
}

export async function studyRequest(service: SupabaseClient, duel: Duel, userId: string, cmd?: StudyCommand) {
  const owner = userId === duel.creator_id;
  let entry = await readStudy(service, duel);
  const inviting = cmd?.action === "invite" && owner;
  if (!entry && !inviting) return null;
  if (entry && !inPair(duel, entry, userId)
    && !(cmd?.action === "join" && !entry.state.partner && cmd.invite === entry.id)) return null;
  if (!(await allowed(service, duel, userId))) return null;
  let next: State;
  if (!entry) {
    next = { revision: 0, mode: "stopped", since: Date.now(), studyMs: 0, breakMs: 0, partner: null };
  } else if (!cmd || cmd.action === "invite") {
    return snapshot(entry, inviting);
  } else if (cmd.action === "join") {
    if (owner || entry.state.partner) return snapshot(entry, false);
    next = { ...entry.state, revision: 1, partner: tag(duel, userId) };
  } else {
    const current = entry.state;
    if (!current.partner || cmd.revision !== current.revision || cmd.action === current.mode) return snapshot(entry, false);
    next = { ...changeStudy(current, cmd.action, Date.now()), partner: current.partner };
  }

  // Aynı sürümden yalnız bir sonraki olay eklenebilir. Çakışmada yeni sürüm üzerinden komutu tekrarlama.
  const { error } = await service.from("adaptive_learning_events").insert({
    user_id: duel.creator_id, exam_prep_id: duel.exam_prep_id, event_type: eventType, topic_key: duel.id,
    idempotency_key: "duel:" + duel.id + ":" + String(next.revision).padStart(12, "0"), payload: next,
  });
  if (error && error.code !== "23505") throw new Error("study_write_failed");
  entry = await readStudy(service, duel);
  return entry && inPair(duel, entry, userId) ? snapshot(entry, inviting) : null;
}
