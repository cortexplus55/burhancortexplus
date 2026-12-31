// Only for the disposable cluster from practice-postgres.mjs or memory PGlite.
// Old wallet first. Never seed the candidate reservation function on the old path.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const sql = name => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
function section(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return text.slice(a,b);
}
const init = sql("20250825120000_init");
const wallet = sql("20261203120000_merkezi_kredi_sistemi");
export const fixture = [
  section(init, "CREATE TABLE public.credit_wallets", "CREATE TABLE public.payments"),
  section(sql("20260923120001_uat_credit_atomicity"), "ALTER TABLE public.credit_ledger", "-- UAT hardening"),
  "ALTER TABLE credit_reservations ADD COLUMN free_spent integer NOT NULL DEFAULT 0;",
  "CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;",
  "CREATE TABLE admin_free_preview(user_id uuid PRIMARY KEY);",
  section(wallet, "ALTER TABLE public.credit_wallets", "CREATE OR REPLACE FUNCTION public.grant_welcome_credits"),
  section(wallet, "CREATE OR REPLACE FUNCTION public.credit_reserve_amount", "REVOKE ALL ON FUNCTION public.welcome_credit_amount"),
  sql("20261230021500_board_retry_guard"),
  section(init, "CREATE TABLE public.practice_exams", "CREATE TABLE public.weak_topics"),
  section(sql("20260830160000_exam_item_reviews"), "CREATE TABLE IF NOT EXISTS public.practice_exam_item_reviews", "CREATE INDEX"),
  section(sql("20260924070000_generation_sources"), "CREATE TABLE IF NOT EXISTS public.podcasts", "CREATE INDEX IF NOT EXISTS podcasts_user_idx"),
  "ALTER TABLE practice_exams ADD COLUMN exam_prep_id uuid, ADD COLUMN started_at timestamptz, ADD COLUMN deadline_at timestamptz, ADD COLUMN blueprint jsonb;",
  "ALTER TABLE practice_exam_questions ADD COLUMN correct_answers jsonb;",
  "ALTER TABLE practice_exam_attempts ADD COLUMN answers jsonb, ADD COLUMN flagged_ids uuid[], ADD COLUMN topic_report jsonb, ADD COLUMN duration_seconds integer;",
  "ALTER TABLE practice_exam_item_reviews ADD COLUMN points_earned numeric, ADD COLUMN points_max numeric, ADD COLUMN verdict text, ADD COLUMN feedback jsonb;",
].join("\n");

export const forward = [
  "20261228183000_exam_handoff", "20261228200000_credit_reservation_scope",
  "20261230073000_podcast_closed_request", "20261230121000_podcast_legacy_writer",
  "20261231021000_exam_first_start",
].map(sql).join("\n");

export const snapshot = readFileSync("scripts/writer-snapshot.sql", "utf8");
