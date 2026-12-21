"use server";

import { requireAdminActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { auditLog } from "@/lib/audit";
import { formatTry } from "@/lib/format";
import { parseOrderId } from "@/lib/payments/activation";
import { isVerifiedPaytrPayment, queryPaytrStatus } from "@/lib/payments/paytr";

type Result = { ok: true; message: string } | { ok: false; error: string };

// Denetim kaydı imzalı bildirim yerine geçmez. Hakları yalnız PayTR bildirim yolu tanımlar.
export async function recheckPaytrPayment(input: { merchantOid: string }): Promise<Result> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const merchantOid = parseOrderId(input?.merchantOid);
  if (!merchantOid) return { ok: false, error: "Geçersiz sipariş numarası." };

  const service = createServiceClient();
  const { data: payment, error } = await service
    .from("payments")
    .select("amount_try")
    .eq("merchant_oid", merchantOid)
    .eq("status", "pending")
    .maybeSingle();
  if (error || !payment || !Number.isSafeInteger(payment.amount_try) || payment.amount_try <= 0) {
    return { ok: false, error: "Bekleyen sipariş ve tutarı doğrulanamadı. Sayfayı yenileyin." };
  }

  const result = await queryPaytrStatus(merchantOid);
  const verified = isVerifiedPaytrPayment(result, payment.amount_try) && result.returns.length === 0;
  await auditLog(service, {
    actorId,
    action: "payment.paytr_status_checked",
    entityType: "payment",
    entityId: merchantOid,
    metadata: { status: result.status, payment_amount: result.paymentAmount ?? null, verified },
  }).catch(() => undefined);

  if (!verified) {
    if (result.testMode === "1") return { ok: false, error: "Bu bir test ödemesi. Kredi verilmez." };
    if (result.returns.length) return { ok: false, error: "PayTR’de bu sipariş için iade var. İade kaydını inceleyin." };
    if (!result.ok) return { ok: false, error: "PayTR ödemeyi doğrulayamadı. Kredi verilmedi." };
    return { ok: false, error: `PayTR’de ${formatTry(payment.amount_try)} tutarındaki sipariş için gerçek ödeme doğrulanamadı. Kredi verilmedi.` };
  }

  return {
    ok: true,
    message: `${formatTry(payment.amount_try)} tutarındaki sipariş doğrulandı. PayTR’den bildirimi yeniden göndermesini isteyin. İmzalı bildirim doğrulanınca haklar otomatik tanımlanır.`,
  };
}
