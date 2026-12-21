import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionCode } from "@/lib/env";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { FREE_DAILY_FLAG, freeDailyIpAllowed, rewardDecision } from "@/lib/abuse/reward-gate";
import { isPremiumUser } from "@/lib/billing/entitlements";
import { billingExempt } from "@/lib/billing/free-preview";
import { istanbulDay } from "@/lib/istanbul-day";
import { FREE_PLAN_LOCKED_ACTIONS } from "@/lib/entitlements/plan-locks";

/*
  K4 (17 Aralık 2026): yeni ücretsiz plan, bayrak `free_daily_credits` (kullanıcı bazında açılabilir). Kapalıyken
  bugünkü davranış.
  - Her gün 5 ücretsiz kredi: Paket Kredisi havuzuna İstanbul gece yarısı biten dönem olarak yazılır (birikmez; harcama
    önce bu havuzdan, sonra Ek Kredi'den). Aboneye ve dönemi süren pakete asla yazılmaz (SQL `grant_free_daily_credits`).
    Cihaz başına bir hesap ve IP başına günde 20 hesap (K0).
  - İlk hazırlığın ilk konusu (konu anlatımı, kartlar, doğru/yanlış, konu testi) kredisiz ve süresiz.
  - Podcast, çizimli ve resimli video, sözlü sınav, yazılı/ikiz deneme ve sınav sabahı kâğıdı ücretsizde kredisi olsa
    bile kapalı (ret kodu `plus_required`).
*/

export const FREE_DAILY_CREDITS = 5;
// Liste tek yerde (K2): arayüz kapısı da aynı işleri okur.
export { FREE_PLAN_LOCKED_ACTIONS } from "@/lib/entitlements/plan-locks";
export const FIRST_TOPIC_FREE_KINDS = ["lesson", "flashcards", "true_false", "quiz"] as const;

/** Abone ya da muaf değil (paketi olmayan hesap). */
export async function onFreePlan(service: SupabaseClient, userId: string): Promise<boolean> {
  const [premium, exempt] = await Promise.all([
    isPremiumUser(service, userId).catch(() => true),
    billingExempt(service, userId).catch(() => false),
  ]);
  return !premium && !exempt;
}

export async function freePlanActive(service: SupabaseClient, userId: string): Promise<boolean> {
  return isFeatureEnabled(service, FREE_DAILY_FLAG, userId).catch(() => false);
}

/** Bu iş ücretsiz planda kilitli mi (bayrak açık ve paket yok). */
export async function freePlanLocks(service: SupabaseClient, userId: string, action: ActionCode): Promise<boolean> {
  if (!FREE_PLAN_LOCKED_ACTIONS.includes(action)) return false;
  if (!(await freePlanActive(service, userId))) return false;
  return onFreePlan(service, userId);
}

/** İstanbul'da bir sonraki gece yarısı (günlük kredinin bitişi). */
export function nextIstanbulMidnight(now = new Date()): Date {
  const day = istanbulDay(now);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  // İstanbul UTC+3 (yaz saati yok): yerel 00:00 = önceki gün 21:00 UTC.
  return new Date(Date.UTC(y, m - 1, d + 1, -3, 0, 0));
}

export type DailyGrant = { granted: number; reason?: string };

/**
 * Bugünün 5 kredisi (cüzdan ucunun tembel çağrısı; asla atmaz). Kapılar: bayrak, paket yok, cihaz ve kayıt elemesi,
 * IP başına günlük sınır. Aynı gün ikinci çağrı yazmaz (SQL anahtarı `free_daily:<hesap>:<gün>`).
 */
export async function ensureFreeDailyCredits(
  service: SupabaseClient,
  input: { userId: string; deviceHash: string | null; ipHash: string | null; appMetadata?: Record<string, unknown> | null; now?: Date },
): Promise<DailyGrant> {
  try {
    if (!(await freePlanActive(service, input.userId))) return { granted: 0, reason: "flag_off" };
    if (!(await onFreePlan(service, input.userId))) return { granted: 0, reason: "paid" };
    const now = input.now ?? new Date();
    const day = istanbulDay(now);
    const appMetadata =
      input.appMetadata !== undefined
        ? input.appMetadata
        : ((await service.auth.admin.getUserById(input.userId)).data?.user?.app_metadata ?? null);
    const decision = await rewardDecision(service, {
      userId: input.userId,
      kind: "free_daily",
      deviceHash: input.deviceHash,
      appMetadata: appMetadata as Record<string, unknown> | null,
    });
    if (!decision.allowed) return { granted: 0, reason: decision.reason };
    if (!(await freeDailyIpAllowed(input.ipHash, input.userId, now))) return { granted: 0, reason: "ip_daily_cap" };
    const { data, error } = await service.rpc("grant_free_daily_credits", {
      p_user_id: input.userId,
      p_day: day,
      p_amount: FREE_DAILY_CREDITS,
      p_expires_at: nextIstanbulMidnight(now).toISOString(),
    });
    if (error) return { granted: 0, reason: "unavailable" };
    const row = (data ?? {}) as { granted?: number; reason?: string };
    return { granted: Number(row.granted ?? 0), reason: row.reason };
  } catch {
    return { granted: 0, reason: "error" };
  }
}

/** Cüzdan özetinin işareti: Paket Kredisi havuzu bugünkü ücretsiz kredi mi (son dönem kaydı `free_daily`). */
export async function freeDailySummaryFlag(service: SupabaseClient, userId: string): Promise<{ freeDaily?: true }> {
  try {
    const { data } = await service
      .from("credit_ledger")
      .select("metadata")
      .eq("user_id", userId)
      .eq("entry_type", "period_grant")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const source = (data as { metadata?: { source?: unknown } } | null)?.metadata?.source;
    return source === "free_daily" ? { freeDaily: true } : {};
  } catch {
    return {};
  }
}

/**
 * İlk hazırlığın ilk konusundaki adım ücretsiz mi (bayrak açık, paket yok, tür uygun). İlk hazırlık: hesabın en eski
 * hazırlığı (deneme ve hedef kaydı sayılmaz). İlk konu: o hazırlığın en küçük sıra numaralı konusu; düğüm konuya iki
 * kimlikten biriyle bağlanır. Okunamazsa `false` (bugünkü ücret).
 */
export async function firstTopicFree(
  service: SupabaseClient,
  input: { userId: string; prepId: string; kind: string; topicId: string | null | undefined },
): Promise<boolean> {
  if (!(FIRST_TOPIC_FREE_KINDS as readonly string[]).includes(input.kind) || !input.topicId) return false;
  try {
    if (!(await freePlanActive(service, input.userId))) return false;
    if (!(await onFreePlan(service, input.userId))) return false;
    const { data: firstPrep } = await service
      .from("exam_preps")
      .select("id")
      .eq("user_id", input.userId)
      .not("exam_type", "in", "(deneme,hedef)")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!firstPrep || (firstPrep as { id: string }).id !== input.prepId) return false;
    const { data: topic } = await service
      .from("exam_prep_topics")
      .select("id, document_topic_node_id")
      .eq("exam_prep_id", input.prepId)
      .order("sort_order", { ascending: true })
      .limit(1)
      .maybeSingle();
    const row = topic as { id: string; document_topic_node_id: string | null } | null;
    return Boolean(row && (row.id === input.topicId || row.document_topic_node_id === input.topicId));
  } catch {
    return false;
  }
}
