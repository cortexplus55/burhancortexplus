import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditLog } from "@/lib/audit";
import { parseUndoToken, type SecurityEvent } from "@/lib/auth/account-security";
import { accountSecuritySecret, SECURITY_EVENTS_TABLE } from "@/lib/auth/account-security-server";
import { revokeStoredAppleToken } from "@/lib/auth/apple-server";
import { SOCIAL_PROVIDER_NAME, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { istanbulDateTime } from "@/lib/auth/account-security-copy";

/**
 * "Bu ben değilim" (11 Aralık 2026, G-4). E-postadaki ve bildirimdeki imzalı bağlantı (7 gün) bu sayfayı açar; sayfa
 * yalnız okur, işlem düğmeyle olur (posta önizlemeleri bağlantıyı açar). İşlem:
 * 1. Olay bir kez sahiplenilir (`undone_at`); ikinci basış "zaten yapıldı" der.
 * 2. Bağlama olayında yeni kimlik silinir (`undo_identity_link`; hesabın başka bir yöntemi kalıyorsa).
 * 3. Hesap bütün cihazlardan çıkar (`admin_reset_device_sessions`).
 * 4. Destek ekibine talep açılır, denetim kaydı yazılır.
 * Kimlik silinemezse olay geri açılır (öğrenci yeniden deneyebilir) ve hiçbir şey yarım kalmaz.
 */

type EventRow = SecurityEvent & { id: string; user_id: string; identity_id: string | null };

export type UndoView = {
  kind: SecurityEvent["kind"];
  provider: SocialProvider;
  createdAt: string;
  undone: boolean;
};

async function loadEvent(service: SupabaseClient, token: string | null | undefined, nowMs: number): Promise<EventRow | null> {
  const parsed = parseUndoToken(token, Math.floor(nowMs / 1000), accountSecuritySecret());
  if (!parsed) return null;
  const { data, error } = await service
    .from(SECURITY_EVENTS_TABLE)
    .select("id, user_id, kind, provider, identity_id, created_at, undone_at")
    .eq("id", parsed.eventId)
    .maybeSingle();
  if (error || !data) return null;
  return data as EventRow;
}

/** Sayfanın göstereceği bilgi; bağlantı geçersizse `null`. Hiçbir şey değiştirmez. */
export async function loadUndoView(service: SupabaseClient, token: string | null | undefined, nowMs = Date.now()): Promise<UndoView | null> {
  const event = await loadEvent(service, token, nowMs);
  if (!event) return null;
  return { kind: event.kind, provider: event.provider, createdAt: event.created_at, undone: Boolean(event.undone_at) };
}

export type UndoResult =
  | { status: "done"; kind: SecurityEvent["kind"]; provider: SocialProvider; removed: boolean }
  | { status: "already" }
  | { status: "invalid" }
  | { status: "failed" };

export async function applyUndo(service: SupabaseClient, token: string | null | undefined, nowMs = Date.now()): Promise<UndoResult> {
  const event = await loadEvent(service, token, nowMs);
  if (!event) return { status: "invalid" };
  if (event.undone_at) return { status: "already" };

  const { data: claimed, error: claimError } = await service
    .from(SECURITY_EVENTS_TABLE)
    .update({ undone_at: new Date(nowMs).toISOString() })
    .eq("id", event.id)
    .is("undone_at", null)
    .select("id");
  if (claimError) {
    console.error("account_security_undo_claim_failed", { code: claimError.code ?? null });
    return { status: "failed" };
  }
  if (!claimed?.length) return { status: "already" };

  let removed = false;
  if (event.kind === "identity_linked" && event.identity_id) {
    const { data, error } = await service.rpc("undo_identity_link", { p_user: event.user_id, p_identity: event.identity_id });
    if (error) {
      console.error("account_security_undo_remove_failed", { code: error.code ?? null });
      await service.from(SECURITY_EVENTS_TABLE).update({ undone_at: null }).eq("id", event.id);
      return { status: "failed" };
    }
    removed = Boolean((data as { removed?: boolean } | null)?.removed);
    if (removed && event.provider === "apple") {
      await revokeStoredAppleToken(service, event.user_id).catch(() => "none");
    }
  }

  const { error: resetError } = await service.rpc("admin_reset_device_sessions", { p_user: event.user_id });
  if (resetError) console.error("account_security_undo_signout_failed", { code: resetError.code ?? null });

  const providerName = SOCIAL_PROVIDER_NAME[event.provider];
  const what = event.kind === "identity_linked" ? `${providerName} ile giriş bağlandı` : `${providerName} ile giriş kaldırıldı`;
  try {
    await service.from("support_requests").insert({
      user_id: event.user_id,
      subject: "[Hesap güvenliği] Öğrenci bir değişikliği tanımadı",
      message: [
        `Öğrenci "Bu ben değilim" bağlantısını kullandı.`,
        `Olay: ${what} · ${istanbulDateTime(event.created_at)} (Türkiye saati).`,
        event.kind === "identity_linked"
          ? removed
            ? "Bağlanan yöntem hesaptan kaldırıldı."
            : "Bağlanan yöntem kaldırılamadı (hesapta başka yöntem kalmıyordu ya da zaten kaldırılmıştı)."
          : "Kaldırılan yöntem geri eklenmedi; öğrenci şifresini yenilemeli.",
        resetError ? "Cihazlardan çıkış YAPILAMADI: elle kontrol edin." : "Hesap bütün cihazlardan çıkarıldı.",
      ].join("\n"),
    });
  } catch {
    /* destek talebi düşerse denetim kaydı yine yazılır */
  }
  await auditLog(service, {
    actorId: event.user_id,
    action: "auth.identity_change_reported",
    entityType: "auth_identity",
    metadata: { provider: event.provider, kind: event.kind, removed, signedOut: !resetError },
  }).catch(() => undefined);

  return { status: "done", kind: event.kind, provider: event.provider, removed };
}
