import { NextResponse } from "next/server";
import { guestLimit } from "@/lib/api/guards";
import { auditLog } from "@/lib/audit";
import { APPLE_TOKEN_TABLE } from "@/lib/auth/apple-server";
import { verifyAppleNotification, type AppleEvent } from "@/lib/auth/apple-notifications";
import { dispatchFounderAlerts } from "@/lib/founder-cockpit/alert-dispatch";
import { loadCockpitSettings } from "@/lib/founder-cockpit/settings";
import { logSecurityEvent } from "@/lib/security/security-event";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Apple'ın sunucudan sunucuya bildirimleri (10 Aralık 2026, G-3). Adres Apple Developer'da "Sign in with Apple" →
 * sunucudan sunucuya bildirim adresi olarak girilir (ürün sahibinin işi). Oturum çerezi yok; köken denetiminden muaf
 * (`/api/webhooks/` öneki, `csrf.ts`): kimlik Apple'ın imzasından gelir.
 *
 * - `consent-revoked` (öğrenci Apple ayarlarından uygulamayı kaldırdı): saklı Apple belirteci silinir, hesabın bütün
 *   oturumları kapanır, denetim kaydı.
 * - `account-deleted` (öğrenci Apple hesabını sildi): YALNIZ denetim kaydı ve kurucuya bildirim. Cortex Plus hesabı
 *   kendiliğinden silinmez; karar ürün sahibinde.
 * - `email-disabled` / `email-enabled`: denetim kaydı.
 * Geçersiz imza 400 ve güvenlik kaydı; tanınmayan hesap 200 (Apple yeniden göndermesin).
 */
export async function POST(request: Request) {
  const limited = await guestLimit(request, { scope: "apple-signin-webhook", limit: 120, windowSeconds: 60 });
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { payload?: unknown } | null;
  const verified = await verifyAppleNotification(body?.payload, { servicesId: process.env.APPLE_SERVICES_ID?.trim() || null });
  if (!verified.ok) {
    logSecurityEvent("invalid_signature", {
      request,
      scope: "apple-signin-webhook",
      metadata: { reason: verified.reason },
    });
    return NextResponse.json({ error: "invalid_notification" }, { status: 400 });
  }
  const service = createServiceClient();
  const userId = await userForAppleSub(service, verified.event.sub);
  if (!userId) {
    console.info("apple_notification_unknown_user", { type: verified.event.type });
    return NextResponse.json({ ok: true });
  }
  await handleEvent(service, userId, verified.event);
  return NextResponse.json({ ok: true });
}

type Service = ReturnType<typeof createServiceClient>;

async function userForAppleSub(service: Service, sub: string): Promise<string | null> {
  const { data } = await service.from(APPLE_TOKEN_TABLE).select("user_id").eq("apple_sub", sub).limit(1).maybeSingle();
  if (data?.user_id) return data.user_id as string;
  const { data: fromIdentity, error } = await service.rpc("user_id_for_apple_sub", { p_sub: sub });
  if (error) {
    console.warn("apple_notification_lookup_failed", { code: error.code ?? null });
    return null;
  }
  return typeof fromIdentity === "string" ? fromIdentity : null;
}

const AUDIT_ACTION: Record<AppleEvent["type"], string> = {
  "consent-revoked": "auth.apple_consent_revoked",
  "account-deleted": "auth.apple_account_deleted",
  "email-disabled": "auth.apple_email_disabled",
  "email-enabled": "auth.apple_email_enabled",
};

async function handleEvent(service: Service, userId: string, event: AppleEvent): Promise<void> {
  if (event.type === "consent-revoked") {
    await service.from(APPLE_TOKEN_TABLE).delete().eq("user_id", userId);
    const { error } = await service.rpc("admin_reset_device_sessions", { p_user: userId });
    if (error) console.warn("apple_consent_sessions_failed", { userId, code: error.code ?? null });
  }
  await auditLog(service, {
    action: AUDIT_ACTION[event.type],
    entityType: "user",
    entityId: userId,
    metadata: { eventTime: event.eventTime },
  }).catch(() => undefined);

  if (event.type === "account-deleted") {
    const { settings } = await loadCockpitSettings(service);
    await dispatchFounderAlerts(
      service,
      [
        {
          key: `apple-account-deleted:${userId}`,
          kind: "account",
          severity: "info",
          title: "Bir öğrenci Apple hesabını sildi",
          summary: `Apple ile açılmış bir Cortex Plus hesabının Apple hesabı silindi (kullanıcı ${userId}). Öğrenci artık Apple ile giremez; gizli e-postası da çalışmaz.`,
          impact: "Hesap ve verileri yerinde duruyor; öğrenci başka bir yöntemle giremezse hesaba ulaşamaz.",
          action: "Hesap kendiliğinden silinmedi. Yönetim Paneli'nde kullanıcıya bak; gerekiyorsa destekle ulaş ya da hesabı sil.",
        },
      ],
      settings.alertEmail,
    ).catch(() => undefined);
  }
}
