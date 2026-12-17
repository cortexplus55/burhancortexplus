import { NextResponse } from "next/server";
import { logSecurityEvent } from "@/lib/security/security-event";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { applyRevenueCatEvent } from "@/lib/billing/revenuecat-apply";
import { parseRevenueCatBody, planRevenueCatEvent, revenueCatAuthorized, storeUserId } from "@/lib/billing/revenuecat-webhook";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { auditLog } from "@/lib/audit";
import { PAYMENT_GUARD_FLAG, REVENUECAT_ALLOW_SANDBOX_ENV, revenueCatSandboxBlocked } from "@/lib/payments/payment-guard";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * RevenueCat mağaza bildirimi (4 Aralık 2026). Kimlik: RevenueCat panelinde girilen "Authorization header" değeri
 * `REVENUECAT_WEBHOOK_SECRET` ile birebir aynı olmalı. Sır tanımlı değilse uç kapalıdır (503): sırsız bir uç
 * herkesin kredi yazdırmasına yol açardı. 500 dönen bildirimi RevenueCat yeniden gönderir; her adım tekrar güvenli.
 */
export async function POST(request: Request) {
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret?.trim()) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!revenueCatAuthorized(request.headers.get("authorization"), secret)) {
    logSecurityEvent("invalid_signature", { request, scope: "revenuecat-webhook" });
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const event = parseRevenueCatBody(body);
  if (!event) return NextResponse.json({ error: "invalid_event" }, { status: 400 });

  const plan = planRevenueCatEvent(event);
  const service = createServiceClient();

  // G2 (17 Aralık 2026, bayrak `payment_guard_v2`): canlıda SANDBOX olayı kredi, abonelik ve davet ödülü vermez; yalnız
  // kaydedilir. Bilinçli test için REVENUECAT_ALLOW_SANDBOX=1.
  if (String(event.environment ?? "").toUpperCase() === "SANDBOX") {
    const userId = storeUserId(event);
    const guard = await isFeatureEnabled(service, PAYMENT_GUARD_FLAG, userId).catch(() => false);
    if (
      revenueCatSandboxBlocked({
        guard,
        vercelEnv: process.env.VERCEL_ENV,
        environment: event.environment,
        allowSandbox: process.env[REVENUECAT_ALLOW_SANDBOX_ENV],
      })
    ) {
      try {
        await auditLog(service, {
          actorId: userId,
          action: "payment.store_sandbox_ignored",
          entityType: "store_event",
          entityId: event.id,
          metadata: { type: event.type, product: event.product_id ?? null },
        });
      } catch {
        /* kayıt düşse de uygulanmaz */
      }
      return NextResponse.json({ ok: true, status: "ignored", detail: "sandbox_in_production" });
    }
  }

  const outcome = await applyRevenueCatEvent(service, event, plan);
  if (outcome.status === "retry") {
    console.error("revenuecat_webhook_retry", { event: event.id, type: event.type, detail: outcome.detail });
    return NextResponse.json({ error: "retry", detail: outcome.detail }, { status: 500 });
  }
  if (outcome.status === "ignored") {
    console.warn("revenuecat_webhook_ignored", { event: event.id, type: event.type, detail: outcome.detail });
  }
  if (outcome.userId) {
    // Plan ve kredi göstergesi bir sonraki açılışta taze.
    try {
      await invalidateSessionUserContext(outcome.userId);
    } catch {
      /* önbellek kendiliğinden düşer */
    }
  }
  return NextResponse.json({ ok: true, status: outcome.status, detail: outcome.detail });
}
