import { z } from "zod";
import { isoWeekday } from "@/lib/istanbul-day";
import { istanbulClock } from "@/lib/notifications/schedule";
import type { ScheduleSession } from "./exam-schedule-v2";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const studyAvailabilitySchema = z.object({
  weekendMinutes: z.number().int().min(5).max(480),
  // Pzt → Paz. Çalışılmayan günleri studyDays belirler.
  windows: z.array(z.object({ start: clock, end: clock }).refine(w => w.start < w.end)).length(7),
  lightDay: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    minutes: z.union([z.literal(0), z.literal(5), z.literal(15)]),
  }).optional(),
});
export type StudyAvailability = z.infer<typeof studyAvailabilitySchema>;
export type StudySlot = { date: string; start: number; minutes: number };

function minutesOf(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export function displayMinute(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, "0")).join(":");
}

/** Her günün üst sınırı, tatil indirimi, boş saat ve yalnız o güne özgü yorgunluk birlikte uygulanır. */
export function studySlots(
  dates: readonly string[],
  studyDays: readonly number[],
  daily: number,
  availability: StudyAvailability,
  now: Date,
  holidayBudget: (date: string, minutes: number) => number,
): StudySlot[] {
  const today = istanbulClock(now);
  const current = today.hour * 60 + today.minute + Number(Boolean(now.getSeconds() || now.getMilliseconds()));
  return dates.map(date => {
    const weekday = isoWeekday(date);
    const window = availability.windows[weekday - 1]!;
    const start = Math.max(minutesOf(window.start), date === today.day ? current : 0);
    const dailyLimit = weekday >= 6 ? availability.weekendMinutes : daily;
    const fatigueLimit = availability.lightDay?.date === date ? availability.lightDay.minutes : dailyLimit;
    const minutes = studyDays.includes(weekday) && date >= today.day
      ? Math.max(0, Math.min(holidayBudget(date, dailyLimit), dailyLimit, fatigueLimit, minutesOf(window.end) - start))
      : 0;
    return { date, start, minutes };
  });
}

/**
 * Takvimin önerdiği tarihten başlayarak bölünemeyen işleri sonraki boşluğa taşı.
 * Tarihli tekrarlar önce kendi gününü alır. Sığmayan iş kimliğiyle yolda kalır,
 * günlük programa ve devamsızlık hesabına katılmaz.
 */
export function fitStudySlots(sessions: ScheduleSession[], slots: StudySlot[]) {
  const used = slots.map(() => 0);
  const fixed = (s: ScheduleSession) => s.longReview != null || Boolean(s.checkpoint);
  const byDate = [...sessions].sort((a, b) =>
    Number(fixed(b)) - Number(fixed(a)) || a.dayIndex - b.dayIndex || a.sortOrder - b.sortOrder);
  const topicDay = new Map<string, number>();
  let overflow = 0;
  for (const session of byDate) {
    const pinned = fixed(session);
    const original = session.dayIndex - 1;
    const first = pinned ? original : Math.max(original, topicDay.get(session.topicId) ?? 0);
    const last = pinned ? original : slots.length - 1;
    let index = first;
    for (; index <= last; index++) {
      const slot = slots[index];
      if (slot && used[index]! + session.durationMinutes <= slot.minutes) {
        session.calendarDate = slot.date;
        session.dayIndex = index + 1;
        session.startTime = displayMinute(slot.start + used[index]!);
        used[index]! += session.durationMinutes;
        if (!pinned) topicDay.set(session.topicId, index);
        break;
      }
    }
    if (index > last) {
      session.outsideWindow = true;
      if (session.role === "learn") topicDay.set(session.topicId, slots.length);
      overflow++;
    }
  }
  return overflow;
}

/** Hatırlatma, öğrencinin ders/iş saatine ya da dinlenme gününe düşmesin. */
export function studyReminderAllowed(date: string, time: string, days?: number[] | null, raw?: unknown) {
  const day = isoWeekday(date);
  if (days?.length && !days.includes(day)) return false;
  if (raw == null) return true;
  const result = studyAvailabilitySchema.safeParse(raw);
  if (!result.success) return false;
  const { lightDay, windows } = result.data;
  if (lightDay?.date === date && lightDay.minutes === 0) return false;
  return windows[day - 1]!.start <= time && time < windows[day - 1]!.end;
}
