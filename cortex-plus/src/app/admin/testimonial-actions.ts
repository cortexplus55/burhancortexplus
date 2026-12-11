"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLog } from "@/lib/audit";
import { requireAdminActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { TESTIMONIAL_TABLE } from "@/lib/feedback/testimonials";

const inputSchema = z.object({ id: z.string().uuid(), decision: z.enum(["approved", "hidden"]) });

/**
 * Öğrenci yorumuna karar (11 Aralık 2026, L-4): "Onayla" ya da "Gizle". Metin DÜZENLENMEZ (yalnız durum değişir).
 * Onaylı yorum ancak izni sürüyorsa ve en az üç onaylı yorum varken ana sayfada görünür; karar ana sayfayı tazeler.
 * Satır silinmez; her karar denetim kaydına geçer.
 */
export async function decideTestimonial(id: string, decision: "approved" | "hidden"): Promise<{ ok: boolean; error?: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const parsed = inputSchema.safeParse({ id, decision });
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  const { data, error } = await service
    .from(TESTIMONIAL_TABLE)
    .update({ status: parsed.data.decision, reviewed_by: actorId, reviewed_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .neq("status", "dismissed")
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Kaydedilemedi." };

  await auditLog(service, {
    actorId,
    action: parsed.data.decision === "approved" ? "testimonial.approved" : "testimonial.hidden",
    entityType: "student_testimonial",
    entityId: parsed.data.id,
    metadata: {},
  }).catch(() => undefined);
  revalidatePath("/admin/yorumlar");
  revalidatePath("/");
  return { ok: true };
}
