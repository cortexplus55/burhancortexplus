import { LOCAL_REMINDER_ID_BASE, LOCAL_REMINDER_ID_SPAN } from "@/lib/notifications/local-reminders";
import { QUIET_END_HOUR, QUIET_START_HOUR } from "@/lib/notifications/schedule";
import { isWeekday, normalizeClock, type Weekday } from "@/lib/schedule/weekly-schedule";

/*
  Özel hatırlatıcılar (11 Aralık 2026, L-5): saf kurallar. Öğrencinin kendi kurduğu, haftanın seçili günlerinde aynı
  saatte gelen yerel bildirim (uygulamada). En çok 10 hatırlatıcı. Telefonun kendisinden çıkar; sunucuya gitmez.

  - Kimlikler 62000–62099: çalışma hatırlatmasının 61000–61099 aralığına DOKUNULMAZ (bekçi çakışmayı tutar).
    Hatırlatıcı `i`, gün `d` (1 Pazartesi … 7 Pazar) → 62000 + i·7 + (d − 1); 10 × 7 = 70 kimlik.
  - Gece 22:00–08:00 arasına kurulamaz (sessiz saat, e-postayla aynı kural).
*/

export const CUSTOM_REMINDER_MAX = 10;
export const CUSTOM_REMINDER_ID_BASE = 62_000;
export const CUSTOM_REMINDER_ID_SPAN = 100;
export const CUSTOM_REMINDER_TITLE_MAX = 60;
export const CUSTOM_REMINDERS_STORAGE_KEY = "cp.native.custom-reminders.v1";

export type CustomReminder = { id: string; title: string; time: string; days: Weekday[] };

export const CUSTOM_REMINDER_COPY = {
  quiet: `Gece ${String(QUIET_START_HOUR).padStart(2, "0")}:00–${String(QUIET_END_HOUR).padStart(2, "0")}:00 arasına hatırlatıcı kurulamaz.`,
  limit: `En çok ${CUSTOM_REMINDER_MAX} hatırlatıcı kurabilirsin.`,
  noTitle: "Hatırlatıcıya kısa bir ad ver.",
  noDays: "En az bir gün seç.",
  badTime: "Saati kontrol et.",
} as const;

/** Kimlik aralıkları çakışmaz (bekçi de tutar). */
export function reminderRangesDisjoint(): boolean {
  const a = [LOCAL_REMINDER_ID_BASE, LOCAL_REMINDER_ID_BASE + LOCAL_REMINDER_ID_SPAN] as const;
  const b = [CUSTOM_REMINDER_ID_BASE, CUSTOM_REMINDER_ID_BASE + CUSTOM_REMINDER_ID_SPAN] as const;
  return a[1] <= b[0] || b[1] <= a[0];
}

export function isCustomReminderId(id: unknown): id is number {
  return typeof id === "number" && id >= CUSTOM_REMINDER_ID_BASE && id < CUSTOM_REMINDER_ID_BASE + CUSTOM_REMINDER_ID_SPAN;
}

/** Saat sessiz aralıkta mı (22:00 dahil, 08:00 hariç). */
export function inQuietHours(time: string): boolean {
  const hour = Number(time.slice(0, 2));
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

export function customReminderProblem(input: { title: string; time: string; days: readonly number[] }, count: number): string | null {
  if (count >= CUSTOM_REMINDER_MAX) return CUSTOM_REMINDER_COPY.limit;
  if (!input.title.trim()) return CUSTOM_REMINDER_COPY.noTitle;
  const time = normalizeClock(input.time);
  if (!time) return CUSTOM_REMINDER_COPY.badTime;
  if (inQuietHours(time)) return CUSTOM_REMINDER_COPY.quiet;
  if (!input.days.some(isWeekday)) return CUSTOM_REMINDER_COPY.noDays;
  return null;
}

/** Saklanan listeyi doğrular: bozuk, sessiz saatte ya da gün seçilmemiş olan atılır; en çok 10. */
export function normalizeCustomReminders(raw: unknown): CustomReminder[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomReminder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === "string" && /^[A-Za-z0-9-]{4,64}$/.test(row.id) ? row.id : null;
    const title = typeof row.title === "string" ? row.title.replace(/\s+/g, " ").trim().slice(0, CUSTOM_REMINDER_TITLE_MAX) : "";
    const time = normalizeClock(row.time);
    const days = Array.isArray(row.days) ? [...new Set(row.days.filter(isWeekday))].sort() : [];
    if (!id || !title || !time || inQuietHours(time) || !days.length) continue;
    out.push({ id, title, time, days });
    if (out.length >= CUSTOM_REMINDER_MAX) break;
  }
  return out;
}

/** Capacitor'ın gün numarası: 1 Pazar … 7 Cumartesi. Bizimki 1 Pazartesi … 7 Pazar. */
export function capacitorWeekday(day: Weekday): number {
  return day === 7 ? 1 : day + 1;
}

export type CustomNotification = { id: number; title: string; body: string; weekday: number; hour: number; minute: number };

/** Kurulacak bildirimler: hatırlatıcı başına seçilen her gün için bir haftalık tekrar. */
export function customReminderNotifications(reminders: readonly CustomReminder[]): CustomNotification[] {
  return normalizeCustomReminders(reminders).flatMap((reminder, index) =>
    reminder.days.map((day) => ({
      id: CUSTOM_REMINDER_ID_BASE + index * 7 + (day - 1),
      title: reminder.title,
      body: "Hatırlatıcın · Cortex Plus",
      weekday: capacitorWeekday(day),
      hour: Number(reminder.time.slice(0, 2)),
      minute: Number(reminder.time.slice(3, 5)),
    })),
  );
}
