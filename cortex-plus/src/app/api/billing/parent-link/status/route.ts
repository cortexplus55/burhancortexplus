import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { createServiceClient } from "@/lib/supabase/server";
import { parseOrderId } from "@/lib/payments/activation";
import { parentLinkIssuedAt, verifyParentPayToken } from "@/lib/payments/parent-link";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const token = z.string().min(20).max(600);
const requestSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("order"), token, siparis: z.string() }).strict(),
  z.object({ scope: z.literal("link"), token }).strict(),
]);

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/**
 * İmzalı belirteç URL ve erişim kayıtlarına girmesin diye gövdede taşınır. Veli, PayTR oturumunun
 * siparişini sorgular. Öğrenci henüz siparişi bilmediğinden paylaştığı tek bağlantıyı sorgular.
 * İki yolda da aynı öğrencinin aynı paketi için açılmış başka bir bağlantı kanıt sayılmaz.
 */
export async function POST(request: Request) {
  const limited = await guestLimit(request, { scope: "parent-pay-status", limit: 60 });
  if (limited) return limited;

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400, "invalid_input");
  const { data: input } = parsed;
  const verified = verifyParentPayToken(input.token);
  if (!verified.ok) return failure(verified.reason === "expired" ? 410 : 404, verified.reason);
  const orderId = input.scope === "order" ? parseOrderId(input.siparis) : null;
  if (input.scope === "order" && !orderId) return failure(400, "invalid_order");

  const { studentId, planId, nonce, expiresAt } = verified.claims;
  const service = createServiceClient();
  let payments = service
    .from("payments")
    .select("status, merchant_oid")
    .eq("user_id", studentId)
    .eq("beneficiary_user_id", studentId)
    .eq("plan_id", planId)
    .gte("created_at", new Date(parentLinkIssuedAt(verified.claims)).toISOString())
    .in("status", orderId ? ["paid", "pending", "failed"] : ["paid", "pending"]);
  if (orderId) payments = payments.eq("merchant_oid", orderId);
  const { data, error } = await payments;
  if (error) return failure(503, "unavailable");

  let paid = false;
  let pending = false;
  let failed = false;
  if (data?.length) {
    // Yalnız eşleşen sipariş numaralarını oku. Sözleşme ve IP bilgisi yanıta taşınmaz.
    let proof = service
      .from("audit_logs")
      .select("entity_id")
      .eq("actor_id", studentId)
      .eq("action", "payment.token.created")
      .eq("entity_type", "payment")
      .eq("metadata->>via", "parent_link")
      .eq("metadata->>parent_link_nonce", nonce);
    if (orderId) proof = proof.eq("entity_id", orderId);
    const { data: records, error: proofError } = await proof;
    if (proofError) return failure(503, "unavailable");
    const orders = new Set(records?.map((row) => row.entity_id));
    const own = data.filter((row) => row.merchant_oid && orders.has(row.merchant_oid));
    paid = own.some((row) => row.status === "paid");
    pending = !paid && own.some((row) => row.status === "pending");
    failed = !!orderId && own.length === 1 && own[0]?.status === "failed";
  }
  if (Date.now() >= expiresAt) return failure(410, "expired");
  return NextResponse.json({ paid, pending, ...(failed ? { failed: true } : {}) }, { headers: NO_STORE });
}
