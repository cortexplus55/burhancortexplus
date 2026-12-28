import { EXPECTED_SUPABASE_PROJECT_REF } from "@/lib/supabase/config-check";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { logSecurityEvent } from "@/lib/security/security-event";
import crypto from "crypto";
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { appOrigin } from "@/lib/app-url";
import { sendPurchaseContract } from "@/lib/payments/purchase-contract";
import { sendPurchaseMail } from "@/lib/email/lifecycle";
import { isVerifiedPaytrPayment, parsePaytrTryToKurus, queryPaytrStatus, verifyPaytrCallbackHash } from "@/lib/payments/paytr";
import { auditLog } from "@/lib/audit";
import { awardInviteSubscribed } from "@/lib/stars/invite";
import { confirmParentLinkPayment } from "@/lib/payments/parent-link-confirm";
import { parseOrderId } from "@/lib/payments/activation";
import { isProductionRuntime, paytrHoldReason } from "@/lib/payments/payment-guard";
import { awardReferralPayment, resumeReferralOrder } from "@/lib/credits/referral-v2";

const OK = () => new Response("OK", { status: 200 });
const RETRY = () => new Response("RETRY", { status: 500 });
const INVALID = () => new Response("INVALID", { status: 400 });

type FinalizeResult = {
  result?: string;
  payment_id?: string;
  payer_id?: string;
  beneficiary_id?: string;
  credits?: number;
};

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return INVALID();
  }

  const merchantOid = String(form.get("merchant_oid") ?? "");
  const status = String(form.get("status") ?? "");
  const totalAmount = String(form.get("total_amount") ?? "");
  const hash = String(form.get("hash") ?? "");

  if (!merchantOid || !hash) return INVALID();
  if (!verifyPaytrCallbackHash({ merchantOid, status, totalAmount, hash })) {
    logSecurityEvent("invalid_signature", { request, scope: "paytr-callback", metadata: { status } });
    return INVALID();
  }

  if (!parseOrderId(merchantOid) || !["success", "failed"].includes(status)) return INVALID();
  const rawPayload: Record<string, string> = {};
  for (const key of ["merchant_oid", "status", "total_amount", "payment_amount", "currency", "test_mode", "payment_type", "failed_reason_code", "hash"]) {
    const values = form.getAll(key);
    if (values.length > 1 || (values.length && typeof values[0] !== "string")) return INVALID();
    if (key !== "hash" && typeof values[0] === "string") rawPayload[key] = values[0];
  }
  const payloadHash = crypto.createHash("sha256").update([merchantOid, status, totalAmount].join(":")).digest("hex");
  // Önizleme yanlışlıkla canlı projeye bağlıysa test bildirimi o cüzdana hiç dokunmasın.
  if (!isProductionRuntime(process.env.VERCEL_ENV) &&
      process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(EXPECTED_SUPABASE_PROJECT_REF)) return RETRY();

  const service = createServiceClient();
  const decision = await holdForReview(service, merchantOid, rawPayload);
  if (decision === "retry") return RETRY();
  if (decision === "stop") return OK();
  if (decision === "paid") {
    if (status === "success") await resumeReferralOrder(service, merchantOid);
    return OK();
  }

  const { data, error } = await service.rpc("finalize_paytr_payment", {
    p_merchant_oid: merchantOid,
    p_payload_hash: payloadHash,
    p_status: status,
    p_raw_payload: rawPayload,
  });

  // PayTR retries non-OK responses. The database function is transactional, so
  // a retry can safely resume after any database error.
  if (error) return RETRY();

  const result = (data ?? {}) as FinalizeResult;

  if (!result.result || !["completed", "already_processed", "already_paid", "failed"].includes(result.result)) return RETRY();

  if (status === "success" && (result.result === "already_processed" || result.result === "already_paid")) {
    await resumeReferralOrder(service, merchantOid);
  }
  if (result.result === "completed" && result.payer_id) {
    // Faz 2: ödeme onaylandı; plan ve kredi gösterimi bir sonraki açılışta taze (45 sn önbellek düşer).
    await Promise.all([
      invalidateSessionUserContext(result.payer_id),
      result.beneficiary_id && result.beneficiary_id !== result.payer_id
        ? invalidateSessionUserContext(result.beneficiary_id)
        : Promise.resolve(),
    ]);
    try {
      await auditLog(service, {
        actorId: result.payer_id,
        action: "payment.completed",
        entityType: "payment",
        entityId: merchantOid,
        metadata: {
          payment_id: result.payment_id ?? null,
          beneficiary: result.beneficiary_id ?? null,
          credits: result.credits ?? 0,
        },
      });
    } catch (err) {
      console.error("paytr_callback_audit_failed", { merchantOid, message: errorMessage(err) });
    }
    try {
      // Faz 5 §2: veli bağlantısıyla gelen ödeme — istek "paid", öğrenciye "Velin ödemeyi onayladı" bildirimi.
      await confirmParentLinkPayment(service, merchantOid);
    } catch (err) {
      console.error("paytr_callback_parent_link_failed", { merchantOid, message: errorMessage(err) });
    }
    try {
      // Yıldızlar: davet edilen abone olunca davet edene 300, bir kez (17 Ekim 2026).
      await awardInviteSubscribed(service, result.beneficiary_id ?? result.payer_id);
    } catch (err) {
      console.error("paytr_callback_stars_failed", { merchantOid, message: errorMessage(err) });
    }
    try {
      // K3 (bayrak referral_v2): davetli ilk kez paket aldı → davet edene ödül. Canlıda test ödemesi ödül vermez.
      const beneficiary = result.beneficiary_id ?? result.payer_id;
      if (beneficiary) {
        await awardReferralPayment(service, {
          inviteeId: beneficiary,
          orderId: merchantOid,
          payerId: result.payer_id ?? null,
          testPayment: isProductionRuntime(process.env.VERCEL_ENV) && String(form.get("test_mode") ?? "") === "1",
        });
      }
    } catch (err) {
      console.error("paytr_callback_referral_failed", { merchantOid, message: errorMessage(err) });
    }
    // Sözleşme örneği e-postayla (7 Kasım 2026, uyum paketi). "OK"u bekletmez; `completed` yalnız bir kez döner.
    // `after` yalnız istek içinde kurulur; rotayı doğrudan çağıran birim testinde iş atlanır.
    try {
      after(() => sendPurchaseContract(service, merchantOid, appOrigin()));
    } catch {
      /* istek dışı */
    }
    // Karşılama e-postası (8 Kasım 2026): pakete göre değişir (Plus, Sınav Haftası, Sigma, ek paket); sipariş başına bir
    // kez (PayTR aynı bildirimi yeniden gönderse de çift gitmez). Yararlanıcıya gider (veli ödemesinde öğrenciye).
    try {
      after(() => sendPurchaseMail(service, merchantOid, appOrigin()).then(() => undefined));
    } catch {
      /* istek dışı */
    }
  }

  return OK();
}

function kurus(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** PayTR imzası toplamı kapsar. Canlıda ayrıca sağlayıcıdan kip, ana tutar ve iadeyi doğrula. */
async function holdForReview(
  service: ReturnType<typeof createServiceClient>, merchantOid: string, fields: Record<string, string>,
): Promise<"continue" | "retry" | "stop" | "paid"> {
  try {
    const { data: row, error } = await service.from("payments").select("user_id, status, amount_try")
      .eq("merchant_oid", merchantOid).maybeSingle();
    if (error || !row) return "retry";
    const delivered = row.status === "paid";
    if (row.status === "refunded" || (delivered && fields.status !== "success")) return "stop";
    if (!delivered && row.status !== "pending" && row.status !== "failed") return "retry";
    if (fields.status === "failed") return "continue";
    const expected = row.amount_try;
    if (!Number.isSafeInteger(expected) || expected <= 0) return "retry";
    const paid = kurus(fields.total_amount);
    let reason = paytrHoldReason({
      status: fields.status, testModeField: fields.test_mode, paidKurus: paid, expectedKurus: expected,
    });
    if (!reason && (kurus(fields.payment_amount) !== expected || !["TL", "TRY"].includes(fields.currency))) {
      reason = "amount_mismatch";
    }
    // Önceden kesinleşmiş ve imzası geçerli tekrar yalnız bekleyen daveti sürdürür.
    // Uyuşmayan tekrar ana satışı, daveti veya inceleme durumunu değiştiremez.
    if (delivered) return reason ? "stop" : "paid";
    if (!reason && isProductionRuntime(process.env.VERCEL_ENV)) {
      const proof = await queryPaytrStatus(merchantOid);
      if (!proof.ok) return "retry";
      if (proof.testMode === "1") reason = "test_mode";
      else if (!isVerifiedPaytrPayment(proof, expected) || proof.returns.length ||
          parsePaytrTryToKurus(proof.paymentTotal) !== paid) reason = "provider_mismatch";
    }
    if (!reason) return "continue";
    await auditLog(service, {
      requireWrite: true, actorId: row.user_id, action: "payment.held_for_review",
      entityType: "payment", entityId: merchantOid,
      metadata: { reason, expected_kurus: expected, paid_kurus: paid },
    });
    return "stop";
  } catch {
    console.error("paytr_hold_check_failed");
    return "retry";
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
