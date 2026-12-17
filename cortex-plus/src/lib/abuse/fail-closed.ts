import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { isPremiumUser } from "@/lib/billing/entitlements";
import { billingExempt } from "@/lib/billing/free-preview";
import { redisBreakerOpen, rateLimitBackend } from "@/lib/rate-limit";
import { TARIFF_V2_FLAG } from "@/lib/abuse/reward-gate";

/*
  Redis yoksa kapalı çalış (K0, 17 Aralık 2026). Saatlik harcama sınırı ve aylık maliyet tavanı (K1) paylaşımlı
  sayaca (Upstash Redis) dayanır; sayaç yokken ya da kesici açıkken sunucu belleği her örnekte ayrı sayar ve sınır
  fiilen kalkar. O durumda ücretsiz kullanıcının pahalı işi durur, ödeyenin işi sürer (ek kredi satın alan da ödeyen
  sayılır). Ucuz işler bellek yedeğiyle sürer. Yalnız K1'in bayrağı (`credit_tariff_v2`) bu kullanıcıda açıkken.
*/

/** Bu kadar ve daha pahalı işler "pahalı" sayılır (ders, tahta, podcast, video, deneme). */
export const FAIL_CLOSED_MIN_CREDITS = 5;

/**
 * Paylaşımlı sayaç şu an güvenilir mi: kesici kapalı ve Redis tanımlı. Redis hiç tanımlı değilse yalnız canlıda
 * (VERCEL_ENV=production) güvenilmez sayılır; yerel geliştirme ve testler bellek yedeğiyle çalışır.
 */
export function sharedCounterAvailable(now = Date.now(), vercelEnv = process.env.VERCEL_ENV): boolean {
  if (redisBreakerOpen(now)) return false;
  if (rateLimitBackend() === "redis") return true;
  return vercelEnv !== "production";
}

/** Hesap hiç ödeme yaptı mı (web ya da mağaza; ek kredi dahil). Okunamazsa `false`. */
async function hasPaid(service: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { count } = await service
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("beneficiary_user_id", userId)
      .eq("status", "paid");
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Ödeyen mi: abone, muaf (kurucu) ya da daha önce ödeme yapmış. */
export async function isPayingUser(service: SupabaseClient, userId: string): Promise<boolean> {
  const [premium, exempt] = await Promise.all([
    isPremiumUser(service, userId).catch(() => false),
    billingExempt(service, userId).catch(() => false),
  ]);
  return premium || exempt || (await hasPaid(service, userId));
}

/**
 * Bu iş durur mu. Sayaç sağlamsa hiçbir okuma yapılmaz (normal yol bedava). Sayaç yoksa: ucuz iş sürer; pahalı işte
 * bayrak bu kullanıcıda kapalıysa sürer (bugünkü davranış); açıksa ücretsiz kullanıcı durur. Asla atmaz.
 */
export async function failClosedBlocks(
  service: SupabaseClient,
  userId: string,
  amount: number,
  now = Date.now(),
): Promise<boolean> {
  if (amount < FAIL_CLOSED_MIN_CREDITS || sharedCounterAvailable(now)) return false;
  try {
    if (!(await isFeatureEnabled(service, TARIFF_V2_FLAG, userId))) return false;
    if (await isPayingUser(service, userId)) return false;
    console.warn("fail_closed_blocked", { amount });
    return true;
  } catch {
    return false;
  }
}
