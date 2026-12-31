"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { settleReward } from "@/lib/learning/question-report/reward";

const review = z.object({
  id: z.string().uuid(), decision: z.enum(["void", "reject"]), reason: z.string().trim().min(12).max(420),
}).strict();

export async function reviewQuestion(input: unknown) {
  const actor = await requireAdminActor();
  if (!actor) return { ok: false, message: "Yetkisiz işlem." };
  const parsed = review.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Kararı ve inceleme gerekçeni kontrol et." };
  const { id, decision, reason } = parsed.data;
  const service = createServiceClient();
  // Hakem, soru ve tutar istemci gövdesinden alınmaz. Karar günlüğü aynı SQL işleminde yazılır.
  const { data, error } = await service.rpc("review_question_void", {
    p_report: id, p_reviewer: actor, p_decision: decision, p_reason: reason,
  });
  if (error || !["already", decision === "void" ? "void" : "rejected"].includes(data)) {
    return { ok: false, message: "Karar doğrulanamadı. Kaydı yenileyip tekrar kontrol et." };
  }
  let message = decision === "void" ? "İptal kaydedildi." : "Genel iptal uygulanmadı.";
  if (decision === "void") {
    const { data: row } = await service.from("question_reports").select("user_id,rewarded").eq("id", id).maybeSingle();
    if (!row || (!row.rewarded && await settleReward(service, row.user_id, id) === "unconfirmed")) {
      message += " Bildirim ödülü doğrulanamadı.";
    }
    const { count, error: readError } = await service.from("question_void_settlements")
      .select("target_id", { head: true, count: "exact" }).eq("report_id", id).eq("status", "review");
    if (readError) message += " İade kayıtlarını kontrol et.";
    else if (count) message += " Ücret mutabakatı bekleyen kayıt sayısı " + count + ".";
  }
  revalidatePath("/admin");
  return { ok: true, message };
}
