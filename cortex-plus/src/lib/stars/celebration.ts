import { DAILY_GOAL_BONUS, DAILY_STAR_GOAL } from "@/lib/stars/rules";
import { levelInfo } from "@/lib/stars/level";

/**
 * Kazançtan sonra hangi kutlama (5 Aralık 2026, oyunlaştırma). Saf: girdi bu kazancın toplamı ve kazançtan sonraki
 * yıldızlar; çıktı en önemli tek kutlama. Öncelik: seviye atlama > günlük hedef > sıradan kazanç. Aynı seviye ve aynı
 * günün hedefi bir kez kutlanır (`seen`, cihazda saklanır).
 *
 * Günlük hedef: "bugün" sayacı bonusları saymaz ama kazanç toplamı (`earned`) hedef bonusunu içerebilir; bu yüzden
 * "önce" değeri `today - earned` ile alttan tahmin edilir. Kazanç hedefi geçirdiyse bonus da yazılmıştır ve tahmin
 * hedefin altında kalır; hedef zaten geçilmişse bonus yoktur ve tahmin hedefin üstünde kalır. Kazancın "bugün" sayacına
 * girmeyen bir bonus olduğu biliniyorsa (`todayEarned`, günlük görev ödülünde 0) "önce" değeri onunla alınır.
 */

export type CelebrationSeen = { level: number; goalDay: string | null };

export type Celebration =
  | { kind: "levelUp"; level: number; pct: number }
  | { kind: "goal"; today: number; bonus: number }
  | { kind: "complete" };

export function celebrationFor(input: {
  earned: number;
  /** Kazancın "bugün" sayacına giren kısmı; verilmezse `earned`. */
  todayEarned?: number;
  me: { all: number; today: number } | null;
  day: string;
  seen: CelebrationSeen;
}): { celebration: Celebration; seen: CelebrationSeen } {
  const { earned, me, day, seen } = input;
  if (!me || !(earned > 0)) return { celebration: { kind: "complete" }, seen };
  const after = levelInfo(me.all);
  const before = levelInfo(Math.max(0, me.all - earned));
  if (after.level > before.level && after.level > seen.level) {
    return { celebration: { kind: "levelUp", level: after.level, pct: after.pct }, seen: { ...seen, level: after.level } };
  }
  const todayEarned = typeof input.todayEarned === "number" ? Math.max(0, input.todayEarned) : earned;
  const crossed = me.today >= DAILY_STAR_GOAL && me.today - todayEarned < DAILY_STAR_GOAL;
  if (crossed && seen.goalDay !== day) {
    return { celebration: { kind: "goal", today: me.today, bonus: DAILY_GOAL_BONUS }, seen: { ...seen, goalDay: day } };
  }
  return { celebration: { kind: "complete" }, seen };
}

/** Cihazdaki kutlama kaydı. Bozuk ya da yoksa: hiçbir şey kutlanmamış. */
export function parseCelebrationSeen(raw: string | null): CelebrationSeen {
  if (!raw) return { level: 0, goalDay: null };
  try {
    const value = JSON.parse(raw) as Partial<CelebrationSeen>;
    return {
      level: Number.isFinite(Number(value.level)) ? Math.max(0, Math.floor(Number(value.level))) : 0,
      goalDay: typeof value.goalDay === "string" ? value.goalDay : null,
    };
  } catch {
    return { level: 0, goalDay: null };
  }
}

export const CELEBRATION_COPY = {
  levelUpTitle: (level: number) => `Seviye ${level}`,
  levelUpBody: "Yeni seviyeye ulaştın. Böyle devam.",
  goalTitle: "Günlük hedef tamam",
  goalBody: (today: number, bonus: number) => `Bugün ${today} yıldız · +${bonus} bonus`,
} as const;
