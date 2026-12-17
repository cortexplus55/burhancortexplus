"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLog } from "@/lib/audit";
import { requireAdminActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { COPYRIGHT_SUBJECT_PREFIX, shareCodeFromUrl } from "@/lib/legal/copyright-report";

/**
 * Destek talebini "cevaplandı" yapar (19 Ekim 2026). Cevap e-postayla gider; burada yalnız an
 * yazılır: destek sözü (24 saat) ve beta çıkış ölçütü bu süreyle ölçülür, günlük özetin
 * "24 saati geçti" sayısı da bu talepten düşer. İkinci tıklama ilk anı değiştirmez.
 */
export async function markSupportAnswered(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const user = { id: actorId };
  const parsed = z.string().uuid().safeParse(requestId);
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  const { data, error } = await service
    .from("support_requests")
    .update({ status: "answered", answered_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .is("answered_at", null)
    .select("id, created_at, answered_at")
    .maybeSingle();
  if (error) return { ok: false, error: "Kaydedilemedi." };
  if (data) {
    const hours =
      (new Date(data.answered_at as string).getTime() - new Date(data.created_at as string).getTime()) / 3_600_000;
    await auditLog(service, {
      actorId: user.id,
      action: "support.answered",
      entityType: "support_request",
      entityId: parsed.data,
      metadata: { hours: Math.round(hours * 10) / 10 },
    }).catch(() => undefined);
  }
  revalidatePath("/admin/destek");
  return { ok: true };
}

/**
 * Telif bildirimindeki paylaşımı kapatır (G7, 17 Aralık 2026). Bildirimin "İçerik:" satırındaki `/davet/<kod>`
 * bağlantısının hazırlığında kod silinir ve klonlama kapanır; denetim kaydı (`prep.share_hidden`) sahibinin yeniden
 * paylaşmasını da durdurur (`ensurePrepShareCode`). Hazırlık ve sahibinin kendi çalışması silinmez.
 */
export async function hideReportedShare(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const parsed = z.string().uuid().safeParse(requestId);
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt." };
  const service = createServiceClient();
  const { data: request } = await service.from("support_requests").select("subject, message").eq("id", parsed.data).maybeSingle();
  if (!request || !String(request.subject ?? "").startsWith(COPYRIGHT_SUBJECT_PREFIX)) return { ok: false, error: "Telif bildirimi bulunamadı." };
  const code = shareCodeFromUrl(String(request.message ?? ""));
  if (!code) return { ok: false, error: "Bildirimde paylaşım bağlantısı yok." };
  const { data: prep } = await service.from("exam_preps").select("id, user_id").eq("share_code", code).maybeSingle();
  if (!prep) return { ok: false, error: "Bu bağlantının paylaşımı zaten kapalı." };
  const { error } = await service.from("exam_preps").update({ share_code: null, is_public_cloneable: false }).eq("id", prep.id as string);
  if (error) return { ok: false, error: "Kaydedilemedi." };
  await auditLog(service, {
    actorId,
    action: "prep.share_hidden",
    entityType: "exam_prep",
    entityId: prep.id as string,
    metadata: { reason: "copyright_report", supportRequestId: parsed.data },
  }).catch(() => undefined);
  revalidatePath("/admin/destek");
  return { ok: true };
}
