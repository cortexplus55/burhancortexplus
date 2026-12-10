import { addDays } from "@/lib/istanbul-day";

/**
 * Uygulamadaki profilin "Günlük hedef" ve "Bu hafta" blokları (10 Aralık 2026, mobil kalite paketi PR-5). Yalnız
 * mevcut kayıtlardan, yeni tablo yok: günlük dakika öğrencinin son hazırlığının kurulumda seçtiği süre
 * (`exam_preps.daily_minutes`), çalışılan günler `user_activity_days` (profil panelinin haftası), tamamlanan
 * etkinlikler `exam_prep_node_attempts`. Bu dosya saftır; okuma `profile-week-load.ts`'te.
 */

export type ProfileWeekDay = { iso: string; label: string; count: number; isToday: boolean };

export type ProfileWeekStats = {
  /** Öğrencinin seçtiği günlük dakika; hiçbir hazırlıkta yoksa null (blok çizilmez). */
  goalMinutes: number | null;
  /** Son 7 günde biten konu anlatımı sayısı (aynı ders bir kez sayılır). */
  lessonsDone: number;
  /** Son 7 gün, bugün en sağda; günde biten farklı etkinlik sayısı. */
  days: ProfileWeekDay[];
};

const WEEKDAY_SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

/** "YYYY-MM-DD" gününün kısa adı. */
export function weekdayShort(day: string): string {
  return WEEKDAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";
}

export type CompletedAttempt = { nodeId: string; day: string; kind: string | null };

/**
 * Bitmiş etkinliklerden son 7 günün çubukları ve biten ders sayısı. Aynı adım aynı gün bir kez sayılır; ders sayısı
 * farklı ders adımlarıdır (tekrar incelenen ders ikinci kez sayılmaz).
 */
export function summarizeWeek(attempts: readonly CompletedAttempt[], today: string): Pick<ProfileWeekStats, "lessonsDone" | "days"> {
  const days = Array.from({ length: 7 }, (_, index) => {
    const iso = addDays(today, index - 6);
    return { iso, label: weekdayShort(iso), count: 0, isToday: index === 6 };
  });
  const byDay = new Map(days.map((day) => [day.iso, new Set<string>()]));
  const lessons = new Set<string>();
  for (const attempt of attempts) {
    const seen = byDay.get(attempt.day);
    if (!seen) continue;
    seen.add(attempt.nodeId);
    if (attempt.kind === "lesson") lessons.add(attempt.nodeId);
  }
  return {
    lessonsDone: lessons.size,
    days: days.map((day) => ({ ...day, count: byDay.get(day.iso)?.size ?? 0 })),
  };
}

/** Geçerli bir günlük dakika mı (kurulumun kabul ettiği aralık, 5–600). */
export function goalMinutesOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 5 && value <= 600 ? Math.round(value) : null;
}

/** "Bu hafta" başlığının altındaki söz. */
export function weekLessonsLine(lessonsDone: number): string {
  return lessonsDone > 0 ? `Son 7 günde ${lessonsDone} ders tamamladın` : "Son 7 günde henüz bir ders tamamlamadın";
}
