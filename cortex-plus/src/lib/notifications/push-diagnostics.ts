import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { missingRelation } from "@/lib/learning/missing-column";
import { apnsConfig, sendApns, type DeliveryResult } from "@/lib/notifications/push-apns";
import { fcmConfig, sendFcm } from "@/lib/notifications/push-fcm";
import { pushPayload } from "@/lib/notifications/push";
import type { PushTestPlatform } from "@/lib/notifications/push-test-copy";

export { PUSH_TEST_REASON_MESSAGE, pushTestLine, type PushTestPlatform } from "@/lib/notifications/push-test-copy";

/**
 * Telefon bildirimi sınama kartı (10 Aralık 2026, L-1). Yalnız kurucu (Kurucu Kokpiti).
 *
 * - Kayıtlı cihaz anahtarı sayısı (iOS / Android, bütün hesaplar) ve APNs / FCM kimlik bilgisinin TANIMLI olup olmadığı;
 *   değerler hiçbir yerde gösterilmez.
 * - "Kendime deneme bildirimi gönder": yalnız kurucunun kendi cihazlarına, sessiz saat ve tercih kapısı olmadan
 *   (hesap bildirimi gibi), sağlayıcının gerçek cevabıyla. Geçersizleşen anahtar normal gönderimdeki gibi silinir.
 */

export type PushPlatformCount = { ios: number; android: number };

export type PushOverview = {
  configured: { ios: boolean; android: boolean };
  /** null: okunamadı (tablo yok ya da hata). */
  tokens: PushPlatformCount | null;
  tableMissing: boolean;
};



export type PushTestOutcome =
  | { ok: true; platforms: PushTestPlatform[] }
  | { ok: false; reason: "not_configured" | "no_devices" | "no_table" | "error"; platforms: PushTestPlatform[] };

export const PUSH_TEST_MESSAGE = {
  title: "Cortex Plus deneme bildirimi",
  body: "Bu bildirim yönetim panelinden gönderildi. Telefonuna ulaştıysa bildirim hattı çalışıyor.",
  actionUrl: "/ogretmen",
} as const;

async function countPlatform(service: SupabaseClient, platform: "ios" | "android") {
  return service.from("user_push_tokens").select("token", { count: "exact", head: true }).eq("platform", platform);
}

export async function loadPushOverview(
  service: SupabaseClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PushOverview> {
  const configured = { ios: apnsConfig(env) !== null, android: fcmConfig(env) !== null };
  try {
    const [ios, android] = await Promise.all([countPlatform(service, "ios"), countPlatform(service, "android")]);
    const error = ios.error ?? android.error;
    if (error) return { configured, tokens: null, tableMissing: missingRelation(error) };
    return { configured, tokens: { ios: ios.count ?? 0, android: android.count ?? 0 }, tableMissing: false };
  } catch {
    return { configured, tokens: null, tableMissing: false };
  }
}

function platformResult(
  platform: "ios" | "android",
  configured: boolean,
  devices: number,
  result: DeliveryResult | null,
): PushTestPlatform {
  return {
    platform,
    configured,
    devices,
    delivered: result?.delivered ?? 0,
    failed: result?.failed ?? 0,
    removed: result?.invalidTokens.length ?? 0,
    reasons: (result?.reasons ?? []).slice(0, 5),
  };
}

export async function sendTestPushToSelf(
  service: SupabaseClient,
  userId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PushTestOutcome> {
  const apns = apnsConfig(env);
  const fcm = fcmConfig(env);
  const empty = (reason: "not_configured" | "no_devices" | "no_table" | "error", ios = 0, android = 0): PushTestOutcome => ({
    ok: false,
    reason,
    platforms: [
      platformResult("ios", apns !== null, ios, null),
      platformResult("android", fcm !== null, android, null),
    ],
  });
  if (!apns && !fcm) return empty("not_configured");
  try {
    const { data, error } = await service.from("user_push_tokens").select("token, platform").eq("user_id", userId).limit(20);
    if (error) return empty(missingRelation(error) ? "no_table" : "error");
    const rows = (data ?? []) as { token: string; platform: string }[];
    const ios = rows.filter((row) => row.platform === "ios").map((row) => row.token);
    const android = rows.filter((row) => row.platform === "android").map((row) => row.token);
    if (!ios.length && !android.length) return empty("no_devices");

    const payload = pushPayload({ ...PUSH_TEST_MESSAGE, essential: true });
    const failAll = (count: number, why: unknown): DeliveryResult => ({
      delivered: 0,
      invalidTokens: [],
      failed: count,
      reasons: [`gönderim hatası: ${why instanceof Error ? why.message.slice(0, 80) : "bilinmeyen"}`],
    });
    const [iosResult, androidResult] = await Promise.all([
      apns && ios.length ? sendApns(apns, ios, payload).catch((why) => failAll(ios.length, why)) : null,
      fcm && android.length ? sendFcm(fcm, android, payload).catch((why) => failAll(android.length, why)) : null,
    ]);
    const invalid = [...(iosResult?.invalidTokens ?? []), ...(androidResult?.invalidTokens ?? [])];
    if (invalid.length) await service.from("user_push_tokens").delete().eq("user_id", userId).in("token", invalid);
    const platforms = [
      platformResult("ios", apns !== null, ios.length, iosResult),
      platformResult("android", fcm !== null, android.length, androidResult),
    ];
    return { ok: true, platforms };
  } catch (error) {
    console.error("push_test_failed", { error: String(error) });
    return empty("error");
  }
}
