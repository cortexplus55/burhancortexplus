import type { ActionCode } from "@/lib/env";
import { FREE_LIMITS } from "@/lib/billing/free-meters";
import { FREE_PREP_LIMIT } from "@/lib/billing/free-tier-copy";
import { PLAN_ALLOWANCES } from "@/lib/credits/price-table";
import { actionCreditCost } from "@/lib/credits/config";
import type { Action, Plan } from "@/lib/entitlements/types";

/*
  Hak sisteminin yapılandırması (Faz 3A, 14 Kasım 2026). Bu dosya sayı UYDURMAZ: her değer tek kaynaktan okunur.

  Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): paket bazlı özellik kilidi ve ücretsiz sayaç YOK. Her eylemin tek
  koşulu kredinin yetmesi; bedel `src/lib/credits/config.ts` (`actionCreditCost`). Ücretsiz sayaç sabitleri
  (`FREE_DAILY_LIMITS`, `FREE_PREPS`) yalnız eski pencere metinleri derlensin diye duruyor; karar onlara bakmaz.
*/

/** @deprecated Merkezi Kredi: ücretsiz sayaç yok; eski pencere metinleri için. */
export const FREE_DAILY_LIMITS = {
  messages: FREE_LIMITS.chat,
  photos: FREE_LIMITS.photo,
  included: FREE_LIMITS.included,
  lessons: FREE_LIMITS.lesson,
} as const;

/** @deprecated Merkezi Kredi: hazırlık sayısı sınırı yok. */
export const FREE_PREPS = FREE_PREP_LIMIT;

/** Ücretli planlar: veritabanı `plans` satırının kodu, Paket Kredisi, dönem uzunluğu (gün). */
export const PAID_PLANS = {
  plus: { slug: "plus-aylik", allowance: PLAN_ALLOWANCES.plusMonthly, periodDays: 30, period: "month" },
  week: { slug: "plus-haftalik", allowance: PLAN_ALLOWANCES.plusWeekly, periodDays: 7, period: "week" },
  sigma: { slug: "sigma-aylik", allowance: PLAN_ALLOWANCES.sigmaMonthly, periodDays: 30, period: "month" },
} as const satisfies Record<Exclude<Plan, "free" | "founder">, { slug: string; allowance: number; periodDays: number; period: "week" | "month" }>;

/** Eylemin sunucudaki kredi kodu (Merkezi Kredi: düello `DUEL_GENERATE`, sınav sabahı kâğıdı `CRAM_SHEET_GENERATE`). */
export const ACTION_CODE: Record<Action, ActionCode | null> = {
  "lesson.create": "STUDY_PLAN_GENERATE",
  "teacher.message": "AI_CHAT_STANDARD",
  "photo.solve": "IMAGE_SOLUTION",
  "podcast.create": "PODCAST_GENERATE",
  "video.create": "SKETCH_VIDEO_GENERATE",
  "oral.start": "ORAL_EXAM_GENERATE",
  "written.start": "PRACTICE_EXAM_GENERATE",
  "cram.export": "CRAM_SHEET_GENERATE",
  "duel.start": "DUEL_GENERATE",
};

/** Eylemin bedeli (kredi), tek kaynaktan (`config.ts`). Kredi işi olmayan eylemde 0. */
export function actionCost(action: Action): number {
  const code = ACTION_CODE[action];
  return code ? (actionCreditCost(code) ?? 0) : 0;
}

/**
 * Düello: kurmak her pakette `DUEL_GENERATE` (4 Kredi); oynamak, bot ve rövanş herkese açık ve 0 Kredi (misafir
 * dahil). Günlük kurma sınırı yok, yalnız hız sınırı.
 */
export const DUEL_ACCESS = {
  create: "credits",
  play: "everyone",
  bot: "everyone",
  dailyLimit: null,
  createPerMinute: 6,
} as const;

/**
 * Düello 9B (15 Kasım 2026) `duel.v2` bayrağı: yalnız set istemini (`DUEL_SET_RULE`) ve kurucunun paylaşım uyarısını
 * açar. Merkezi Kredi'de bedel ve günlük sınır bayraktan bağımsız (bedel hep `DUEL_GENERATE`, sınır yok).
 */
export const DUEL_V2_FLAG = "duel.v2";
export const DUEL_V2_ACTION_CODE = "DUEL_GENERATE" as const;

/** Sınav Haftası ikinci seçeneği yalnız sınav bu kadar gün içindeyse (ANA-PROMPT §3.11). */
export const EXAM_WEEK_OFFER_THRESHOLD_DAYS = 14;

/** Paket Kredisi'nde uyarı eşiği (ANA-PROMPT 3A: ≥ %90). */
export const PLUS_QUOTA_WARN_PERCENT = 90;
