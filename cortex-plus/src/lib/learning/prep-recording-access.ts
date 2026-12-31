import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { slotKey } from "@/lib/credits/slot-key";
import { prepTopicMatch } from "./prep-topic-lookup";
import { podcastCacheKey } from "./podcast-episode";
import { recordingDigest, type PrepRecording } from "./prep-podcast-position";
import { normalizeChapters } from "./podcast-script";

// A cache row is written BEFORE commitCredits. Its existence alone is not proof
// of delivery. Shared lessons and old recordings without this slot remain local.
export async function prepRecordingAccess(db:SupabaseClient, user:string, identity:PrepRecording) {
  const {prepId,topicId,length,script} = identity;
  const own = await db.from("exam_preps").select("id").eq("id",prepId).eq("user_id",user).maybeSingle();
  if (own.error || !own.data) return null;
  const filter = prepTopicMatch(topicId);
  if (!filter) return null;
  const {data:topic,error} = await db.from("exam_prep_topics").select("id,label")
    .eq("exam_prep_id",prepId).or(filter).maybeSingle();
  if (error) return null;
  if (!topic) return {local:true} as const;
  const keys = [podcastCacheKey(topic.label),podcastCacheKey(topic.label,"plain")];
  const rows = await db.from("exam_prep_podcasts").select("id,topic_key,topic_label,chapters,study_position")
    .eq("user_id",user).eq("exam_prep_id",prepId).eq("length",length).in("topic_key",keys).limit(2);
  if (rows.error || !rows.data) return null;
  const matches = [];
  for (const row of rows.data) {
    const chapters = normalizeChapters(row.chapters);
    if (row.topic_label===topic.label.trim() && chapters.length && await recordingDigest(chapters)===script) {
      matches.push({row,chapters});
    }
  }
  if (!matches.length) return {local:true} as const;
  if (matches.length!==1) return null;
  const {row,chapters} = matches[0];
  const variant = row.topic_key===keys[0] ? "check" : "plain";
  const slot = slotKey(`podcast:${user}:${prepId}:${topic.id}:${length}:${variant}`,0);
  const access = await prepSlotAccess(db, user, slot, !!row.study_position);
  if (!access) return null;
  if (access === "local") return {local:true} as const;
  return {local:false, row, chapters} as const;
}

// The player and bookmarks must agree about the same immutable slot.
// A local recording without a paid slot never proves a debit was delivered.
export async function prepSlotAccess(db: SupabaseClient, user: string, slot: string, hasPosition: boolean) {
  const paid = await db.from("credit_reservations").select("id,amount,ledger_key,status")
    .eq("user_id",user).eq("action_code","PODCAST_GENERATE").eq("idempotency_key",slot).maybeSingle();
  if (paid.error) return null;
  if (!paid.data) {
    // Refunded reservations are renamed. Do not mistake them for a free recording.
    const old = await db.from("credit_reservations").select("id").eq("user_id",user)
      .eq("action_code","PODCAST_GENERATE").like("idempotency_key",slot+":refunded:%").limit(1);
    if (old.error || !old.data || old.data.length || hasPosition) return null;
    return "local";
  }
  if (paid.data.status!=="committed" || !paid.data.ledger_key) return null;
  const debit = await db.from("credit_ledger").select("amount,delta")
    .eq("user_id",user).eq("action_code","PODCAST_GENERATE").eq("entry_type","debit")
    .eq("reference_id",paid.data.id).eq("idempotency_key",paid.data.ledger_key).maybeSingle();
  if (debit.error || !debit.data || paid.data.amount!==debit.data.amount || debit.data.delta!==-paid.data.amount) return null;
  return "committed";
}
