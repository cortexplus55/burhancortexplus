import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { REPORT_DAILY_REWARD_CAP, REPORT_GIFT_CREDITS, REPORT_STARS } from "./copy";

/** Karar ve düzeltme korunur. Kredi ile yıldız ancak aynı işlemde yazıldıysa ödül sözü verilir. */
export async function settleReward(service: SupabaseClient, userId: string, reportId: string) {
  try {
    const { data, error } = await service.rpc("settle_question_report_reward", {
      p_user_id: userId,
      p_report: reportId,
      p_credits: REPORT_GIFT_CREDITS,
      p_stars: REPORT_STARS,
      p_cap: REPORT_DAILY_REWARD_CAP,
    });
    if (!error && data === "awarded") {
      await invalidateSessionUserContext(userId);
      return "awarded";
    }
    if (!error && (data === "capped" || data === "already")) return data;
    console.warn("question_report_reward_unconfirmed", error?.code);
  } catch {
    console.warn("question_report_reward_unconfirmed");
  }
  return "unconfirmed";
}
