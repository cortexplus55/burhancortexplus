import { planIdentity } from "@/lib/student/plan-identity";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { PAID_PLANS, PLUS_QUOTA_WARN_PERCENT, actionCost } from "@/lib/entitlements/config";
import type { Action, EntitlementSnapshot, Gate, GateContext, ResolvedPlan } from "@/lib/entitlements/types";
import { freePlanLockedAction } from "@/lib/entitlements/plan-locks";

/*
  Kapı kararı (Faz 3A). Sunucu gerçektir: arayüz bu kararı yalnız GÖSTERİR; işi açıp kapatan sunucudur, reddederse ret
  yanıtının gövdesindeki `gate` (`gateFromRefusal`) kazanır. Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): her
  planda tek koşul kredinin yetmesi (`reserveCredits` → `credit_reserve_amount`); paket bazlı kilit yok.
*/

/** Profilden plan: kimlik kapsülüyle aynı çözücü (`planIdentity`); `is_admin` = Kurucu görünümü (OTONOM §9 karar 4). */
export function resolvePlan(account: StudentAccountContext | undefined, now: Date = new Date()): ResolvedPlan {
  const identity = planIdentity(account, now);
  return identity.kind === "week" && identity.daysLeft !== null
    ? { plan: "week", weekDaysLeft: identity.daysLeft }
    : { plan: identity.kind };
}

/** Kabuk hesabından kapı girdisi. Sunucuya özel bilgiler (`spendCap`, `photoAbuse`, `firstLesson`) dışarıdan gelir. */
export function snapshotFromAccount(
  account: StudentAccountContext,
  extra: Pick<EntitlementSnapshot, "firstLesson" | "spendCap" | "photoAbuse" | "prices" | "planLocks"> = {},
  now: Date = new Date(),
): EntitlementSnapshot {
  const { plan, weekDaysLeft } = resolvePlan(account, now);
  const paid = plan === "plus" || plan === "week" || plan === "sigma";
  /*
    Merkezi Kredi (4 Aralık 2026): kapı iki havuzdan okur (Paket Kredisi + Ek Kredi, `account.credits`). Önce eski
    sütunlardan (`balance`, eski dönem kotası) okuyordu; #767'den beri onlar sıfır olduğu için 25 Kredi Hediye'si olan
    ücretsiz öğrenci her işi kilitli görüyordu. Özet yoksa (göçten önceki önbellek) eski alanlar yedek.
  */
  const credits = account.credits;
  const allowance =
    (credits && credits.periodCreditsTotal > 0 ? credits.periodCreditsTotal : null) ??
    account.quotaAllowance ??
    account.subscriptionAllowance ??
    (paid ? PAID_PLANS[plan].allowance : 0);
  const periodRemaining = credits ? credits.periodCredits : (account.quotaRemaining ?? account.freeAllowanceRemaining);
  const usedPercent =
    credits && credits.periodCreditsTotal > 0
      ? Math.round(((credits.periodCreditsTotal - Math.min(credits.periodCredits, credits.periodCreditsTotal)) / credits.periodCreditsTotal) * 100)
      : account.usedPercent;
  return {
    plan,
    ...(weekDaysLeft !== undefined ? { weekDaysLeft } : {}),
    ...(account.freePreview ? { freePreview: true } : {}),
    ...(paid
      ? {
          quota: {
            remaining: periodRemaining,
            allowance: Math.max(1, allowance),
            usedPercent,
            ...(account.resetsAtIso ? { resetsAt: account.resetsAtIso } : {}),
          },
        }
      : {}),
    // Ek Kredi (süresiz) ve ücretsiz hesabın hediyesi; paketsiz hesapta Paket Kredisi de buraya eklenir (dönem kalmışsa).
    // "Ücretsiz gibi gör" açıkken kurucu kendi cüzdanından öder (SQL `deduct_user_credits`).
    balance: Math.max(0, credits ? credits.bonusTopupCredits + (paid ? 0 : credits.periodCredits) : account.balance),
    ...extra,
  };
}

const OPEN: Gate = { state: "open", reason: "open" };

function cost(snapshot: EntitlementSnapshot, action: Action): number {
  return snapshot.prices?.[action] ?? actionCost(action);
}

/**
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): her planda tek koşul kredinin yetmesi (Paket Kredisi + Ek Kredi).
 * Paket bazlı kilit (paket kilitli iş, ücretsiz sayaç, ilk ders, konu kilidi) yok. Harcama sigortası ve okunamayan
 * fotoğraf koruması maliyet sigortası olarak kalır (yalnız sunucu bilir; ücretsiz hesapta). Sunucu son sözdür.
 */
function creditGate(snapshot: EntitlementSnapshot, action: Action): Gate {
  const price = cost(snapshot, action);
  if (price === 0) return OPEN;
  if (snapshot.plan === "free" && snapshot.spendCap) return { state: "locked", reason: "spend_cap" };
  if (snapshot.plan === "free" && action === "photo.solve" && snapshot.photoAbuse) {
    return { state: "locked", reason: "free_photo_abuse_limit", period: "day" };
  }
  const quota = snapshot.quota;
  const period = snapshot.plan === "free" || snapshot.plan === "founder" ? "lifetime" : PAID_PLANS[snapshot.plan].period;
  const available = Math.max(0, quota?.remaining ?? 0) + Math.max(0, snapshot.balance);
  if (available < price) return { state: "locked", reason: "insufficient_credits", period, remaining: 0, required: price, credits: available };
  const warn = snapshot.plan === "plus" && quota && quota.usedPercent >= PLUS_QUOTA_WARN_PERCENT;
  return {
    state: "limited",
    reason: warn ? "plus_quota_90" : "quota_ok",
    period,
    ...(quota ? { limit: quota.allowance, usedPercent: quota.usedPercent } : {}),
    remaining: Math.floor(available / price),
    credits: available,
    ...(quota?.resetsAt ? { resetAt: quota.resetsAt } : {}),
  };
}

/** Bu hesap bu eylemi şu an yapabilir mi; yapamıyorsa neden. Saf fonksiyon (istemci ve sunucu). */
export function getGate(snapshot: EntitlementSnapshot, action: Action, _context: GateContext = {}, _now: Date = new Date()): Gate {
  if (snapshot.plan === "founder") return OPEN;
  // K2: ücretsiz planın kilidi (K4) baştan görünür; sunucu da aynı işi `plus_required` ile reddeder.
  if (snapshot.planLocks && snapshot.plan === "free" && freePlanLockedAction(action)) {
    return { state: "locked", reason: "feature_requires_plus", requiredPlan: "plus" };
  }
  return creditGate(snapshot, action);
}

/**
 * Sunucunun ret kodundan kapı (402 gövdesindeki `gate`). Kod `refusalCode` / `errorResponse` adlarıdır; tanınmayan
 * kodda null (gövdeye `gate` yazılmaz). Sayaçlı retlerde yenilenme anı İstanbul gece yarısıdır (SQL ile aynı).
 */
export function gateFromRefusal(code: string, _now: Date = new Date()): Gate | null {
  switch (code) {
    // Merkezi Kredi (3 Aralık 2026): kredi işi karşılamıyor. Ücretsiz sayaç ve Plus kilidi kodları artık üretilmiyor.
    case "INSUFFICIENT_CREDITS":
    case "insufficient_credits":
      return { state: "locked", reason: "insufficient_credits", remaining: 0 };
    case "free_photo_abuse_limit":
      return { state: "locked", reason: "free_photo_abuse_limit", period: "day" };
    case "spend_cap_free":
      return { state: "locked", reason: "spend_cap" };
    default:
      return null;
  }
}
