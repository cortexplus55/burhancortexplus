import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { WELCOME_CREDITS } from "@/lib/credits/config";
import { grantWelcomeCredits } from "@/lib/credits/service";
import { notifyInApp } from "@/lib/notifications/in-app";

/**
 * Hoş geldin hediyesi tetikleri (3 Aralık 2026, Merkezi Kredi): e-posta doğrulama ucu, Google girişi, kayıt tamamlama,
 * kurulum ve cüzdan ucunun tembel denemesi aynı işlevi çağırır. Kredi yalnız doğrulanmış hesaba ve bir kez yazılır
 * (SQL `grant_welcome_credits` doğrulamayı ve tekilliği kendisi sınar); bildirim de bir kez (`dedupeKey`). Asla atmaz.
 */

export const WELCOME_NOTICE_TITLE = `${WELCOME_CREDITS} Kredi Hediye hesabına eklendi`;
export const WELCOME_NOTICE_BODY =
  "Hesabın doğrulandı. Bu kredilerle ders, test, kartlar ve öbür bütün özellikleri deneyebilirsin; Ek Kredi süresizdir.";

export async function grantWelcomeWithNotice(
  service: SupabaseClient,
  userId: string | null | undefined,
): Promise<{ granted: number; verified: boolean }> {
  if (!userId) return { granted: 0, verified: false };
  const result = await grantWelcomeCredits(service, userId);
  if (result.granted > 0) {
    try {
      await notifyInApp(service, {
        userId,
        kind: "account",
        title: WELCOME_NOTICE_TITLE,
        body: WELCOME_NOTICE_BODY,
        actionUrl: "/krediler",
        dedupeKey: `welcome_credits:${userId}`,
      });
    } catch {
      // Bildirim düşerse kredi yine yazıldı; gösterge bakiyeyi zaten okur.
    }
  }
  return result;
}

/**
 * Cüzdan ucunun tembel denemesi: doğrulanmamış hesapta her gösterge yenilemesinde RPC'ye gitmesin diye süreç başına
 * kullanıcı başına en çok 10 dakikada bir.
 */
const RETRY_MS = 10 * 60_000;
const lastTry = new Map<string, number>();

export function shouldTryLazyWelcome(userId: string, now = Date.now()): boolean {
  const last = lastTry.get(userId) ?? 0;
  if (now - last < RETRY_MS) return false;
  lastTry.set(userId, now);
  if (lastTry.size > 5000) {
    for (const [key, at] of lastTry) if (now - at >= RETRY_MS) lastTry.delete(key);
  }
  return true;
}

/** Test yardımcısı. */
export function resetLazyWelcomeForTests() {
  lastTry.clear();
}
