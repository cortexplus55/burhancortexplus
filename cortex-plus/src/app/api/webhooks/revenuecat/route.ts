import { NextResponse } from "next/server";
import { logSecurityEvent } from "@/lib/security/security-event";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { applyRevenueCatEvent } from "@/lib/billing/revenuecat-apply";
import { parseRevenueCatBody, planRevenueCatEvent, revenueCatAuthorized } from "@/lib/billing/revenuecat-webhook";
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
  const outcome = await applyRevenueCatEvent(createServiceClient(), event, plan);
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
