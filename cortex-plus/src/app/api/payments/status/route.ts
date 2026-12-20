import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withUser } from "@/lib/api/guards";
import { getUserEntitlements } from "@/lib/billing/entitlements";
import {
  matchedPayment,
  parseOrderId,
  type PaymentRow,
  type ActivationStatus,
  type PurchaseInfo,
} from "@/lib/payments/activation";
import { purchasableKind } from "@/lib/payments/purchasable";
import { parentLinkPlanName } from "@/lib/payments/parent-link-plan";
import { planCredits } from "@/lib/credits/config";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Mağaza geri yüklemesi yalnız üyeliği sorar. Ödeme dönüşü ayrıca tek bir siparişi doğrular. */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "payment-status", limit: 60, dailyLimit: 600 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const ids = new URL(request.url).searchParams.getAll("siparis");
  const orderId = ids.length === 1 ? parseOrderId(ids[0]) : null;
  if (ids.length && !orderId) {
    return NextResponse.json({ error: "Geçersiz sipariş." }, { status: 400, headers: NO_STORE });
  }

  try {
    const [entitlements, { data: row, error }] = await Promise.all([
      getUserEntitlements(service, userId),
      orderId
        ? service
            .from("payments")
            .select("status, created_at, plan_id, merchant_oid, beneficiary_user_id")
            .eq("user_id", userId)
            .eq("merchant_oid", orderId)
            .maybeSingle()
        : { data: null, error: null },
    ]);
    if (error) {
      return NextResponse.json({ error: "Durum şu an okunamadı." }, { status: 503, headers: NO_STORE });
    }

    const payment = matchedPayment(row, orderId, userId, Date.now());
    const body: ActivationStatus = {
      plus: entitlements.isPremium,
      plan: entitlements.planName,
      badge: entitlements.badge,
      payment,
      purchase: payment ? await purchaseOf(service, row) : null,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch {
    // Ekran bu cevapta sessizce yeniden sorar; öğrenciye hata gösterilmez.
    return NextResponse.json({ error: "Durum şu an okunamadı." }, { status: 503, headers: NO_STORE });
  }
}

async function purchaseOf(service: SupabaseClient, row: PaymentRow | null): Promise<PurchaseInfo | null> {
  if (!row?.plan_id) return null;
  try {
    const { data: plan, error } = await service
      .from("plans")
      .select("slug, name, is_premium, billing_period, tier, credit_amount")
      .eq("id", row.plan_id)
      .maybeSingle();
    if (error || !plan) return null;
    const kind = purchasableKind(plan);
    if (!kind) return null;
    if (kind === "topup") return { kind, credits: Number(plan.credit_amount ?? 0) || null };
    return { kind, credits: planCredits(plan.slug), label: parentLinkPlanName(plan) };
  } catch {
    return null;
  }
}
