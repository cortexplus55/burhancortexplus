import { NextResponse } from "next/server";
import { auditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { founderApiGuard, jsonError, NO_STORE } from "@/lib/founder-cockpit/api-guard";
import { PUSH_TEST_REASON_MESSAGE, sendTestPushToSelf } from "@/lib/notifications/push-diagnostics";

/**
 * "Kendime deneme bildirimi gönder" (10 Aralık 2026, L-1). Yalnız kurucu, yalnız kendi cihazlarına, 30 saniyede bir.
 * Cevap sağlayıcının gerçek cevabını taşır (ulaştı / başarısız ve nedeni); anahtar ya da kimlik bilgisi dönmez.
 */
export async function POST() {
  const guard = await founderApiGuard();
  if (!guard.ok) return guard.response;
  const limit = await rateLimit(`founder-cockpit:test-push:${guard.userId}`, 1, 30);
  if (!limit.allowed) return jsonError(429, "rate_limited", "Deneme bildirimi 30 saniyede bir gönderilebilir.");

  const outcome = await sendTestPushToSelf(guard.service, guard.userId);
  await auditLog(guard.service, {
    actorId: guard.userId,
    action: "founder_cockpit.push.test",
    entityType: "user_push_tokens",
    metadata: {
      ok: outcome.ok,
      reason: outcome.ok ? null : outcome.reason,
      platforms: outcome.platforms.map((row) => ({
        platform: row.platform,
        devices: row.devices,
        delivered: row.delivered,
        failed: row.failed,
        removed: row.removed,
      })),
    },
  });
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.reason, message: PUSH_TEST_REASON_MESSAGE[outcome.reason], platforms: outcome.platforms },
      { status: outcome.reason === "no_devices" || outcome.reason === "not_configured" ? 409 : 502, headers: NO_STORE },
    );
  }
  return NextResponse.json({ ok: true, platforms: outcome.platforms }, { headers: NO_STORE });
}
