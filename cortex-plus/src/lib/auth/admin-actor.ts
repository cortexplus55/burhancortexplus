import { createClient } from "@/lib/supabase/server";
import { getAdminRole, type AdminRole } from "@/lib/auth/admin-role";
import { readAdminGate } from "@/lib/auth/admin-gate";
import { logSecurityEvent } from "@/lib/security/security-event";

/**
 * Sunucu eylemlerinin yetki denetimi (tek kaynak; 5 Kasım 2026'dan beri iki eylem dosyası kopya taşımıyor).
 *
 * - `requireAdminActor()`: çağıran yönetici ya da kurucuysa kullanıcı kimliği, değilse null.
 * - `requireFounderActor()`: yalnız kurucu; PIN tanımlıysa geçerli kapı çerezi de gerekir. Yönetici
 *   ekleme/çıkarma, paket fiyatı, kredi kuralı, harcama tavanı, kur, özellik anahtarı ve sistem ayarı
 *   değiştiren her eylem bunu ister (6 Kasım 2026).
 *
 * Rol `user_roles`'tan SQL `is_admin` / `is_founder` ile okunur; istemciden gelen hiçbir şey okunmaz.
 */

export const FOUNDER_ONLY_ERROR = "Bu işlem yalnız kurucuya açık.";
export const FOUNDER_GATE_ERROR = "Kurucu yönetim girişini PIN ile yeniden doğrula (/admin/kapi).";

/**
 * Rol denetimi, PIN kapısına bakmadan. Yalnız kapı sayfasının kendi eylemleri (PIN doğrula, kapıyı kilitle)
 * kullanır: kapıyı geçmek için kapı istenemez.
 */
export async function currentAdminActorForGate(): Promise<{ userId: string; role: AdminRole } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const role = await getAdminRole(supabase, user.id);
  if (!role) {
    logSecurityEvent("admin_denied", { scope: "admin-action", userId: user.id });
    return null;
  }
  return { userId: user.id, role };
}

/**
 * Yönetici ya da kurucu ve PIN kapısı geçilmiş oturum (güvenlik denetimi, 4 Aralık 2026). Sayfalar kapıyı
 * istiyordu (`requireAdminPage`), sunucu eylemleri istemiyordu: kapısız bir yönetici oturumu eylemi doğrudan
 * çağırabiliyordu. Kapı çerezi `SameSite=Strict`: başka siteden tetiklenen eylem de kapıdan geçemez.
 */
export async function currentAdminActor(): Promise<{ userId: string; role: AdminRole } | null> {
  const actor = await currentAdminActorForGate();
  if (!actor) return null;
  const gate = await readAdminGate(actor.userId);
  return gate.passed ? actor : null;
}

export async function requireAdminActor(): Promise<string | null> {
  return (await currentAdminActor())?.userId ?? null;
}

/** Kurucu denetimi ve nedeni: rol mü eksik, kapı mı. */
export async function checkFounderActor(): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const actor = await currentAdminActorForGate();
  if (!actor || actor.role !== "founder") return { ok: false, error: FOUNDER_ONLY_ERROR };
  const gate = await readAdminGate(actor.userId);
  if (!gate.passed) return { ok: false, error: FOUNDER_GATE_ERROR };
  return { ok: true, userId: actor.userId };
}

export async function requireFounderActor(): Promise<string | null> {
  const result = await checkFounderActor();
  return result.ok ? result.userId : null;
}
