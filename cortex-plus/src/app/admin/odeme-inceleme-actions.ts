"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkFounderActor, requireAdminActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { auditLog } from "@/lib/audit";
import { queryPaytrStatus } from "@/lib/payments/paytr";

/*
  İncelemedeki ödemeler (G2, 17 Aralık 2026). `payment_guard_v2` açıkken canlıda test ödemesi ya da fiyattan az ödenen
  tutar kredi vermeden beklemede kalır (`payment.held_for_review`). Burada:
  - PayTR'deki gerçek durumu yeniden sorgula (yönetici; hiçbir şey yazmaz, denetim kaydı düşer),
  - onayla (yalnız kurucu): saklanan bildirimle `finalize_paytr_payment` çağrılır, kredi bugünkü yoldan yazılır.
*/

type Result = { ok: true; message: string } | { ok: false; error: string };

const oidSchema = z.object({ merchantOid: z.string().trim().min(6).max(64).regex(/^[A-Za-z0-9]+$/) });

export async function recheckPaytrPayment(input: { merchantOid: string }): Promise<Result> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const parsed = oidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz sipariş numarası." };
  const result = await queryPaytrStatus(parsed.data.merchantOid);
  const service = createServiceClient();
  await auditLog(service, {
    actorId,
    action: "payment.paytr_status_checked",
    entityType: "payment",
    entityId: parsed.data.merchantOid,
    metadata: { status: result.status, payment_amount: result.paymentAmount ?? null },
  }).catch(() => undefined);
  if (result.status === "error") return { ok: false, error: result.errMsg ?? "PayTR sorgusu başarısız." };
  return {
    ok: true,
    message: result.ok
      ? `PayTR: ödeme alınmış (${result.paymentTotal ?? result.paymentAmount ?? "?"} TL).`
      : `PayTR: ödeme alınmamış (${result.status}${result.errMsg ? `: ${result.errMsg}` : ""}).`,
  };
}

export async function approveHeldPayment(input: { merchantOid: string }): Promise<Result> {
  const founder = await checkFounderActor();
  if (!founder.ok) return { ok: false, error: founder.error };
  const parsed = oidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz sipariş numarası." };
  const service = createServiceClient();

  const { data: held } = await service
    .from("audit_logs")
    .select("metadata")
    .eq("action", "payment.held_for_review")
    .eq("entity_id", parsed.data.merchantOid)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const meta = (held?.metadata ?? null) as { payload_hash?: unknown; raw_payload?: unknown } | null;
  if (!meta || typeof meta.payload_hash !== "string" || !meta.raw_payload || typeof meta.raw_payload !== "object") {
    return { ok: false, error: "Bu sipariş için saklanmış bildirim yok." };
  }
  const { data, error } = await service.rpc("finalize_paytr_payment", {
    p_merchant_oid: parsed.data.merchantOid,
    p_payload_hash: meta.payload_hash,
    p_status: "success",
    p_raw_payload: meta.raw_payload,
  });
  if (error) return { ok: false, error: "Ödeme onaylanamadı." };
  const result = (data ?? {}) as { result?: string; credits?: number };
  await auditLog(service, {
    actorId: founder.userId,
    action: "payment.review_approved",
    entityType: "payment",
    entityId: parsed.data.merchantOid,
    metadata: { result: result.result ?? null, credits: result.credits ?? 0 },
  }).catch(() => undefined);
  revalidatePath("/admin/odemeler");
  return { ok: true, message: result.result === "completed" ? "Ödeme onaylandı; hak tanımlandı." : `Sonuç: ${result.result ?? "bilinmiyor"}.` };
}
