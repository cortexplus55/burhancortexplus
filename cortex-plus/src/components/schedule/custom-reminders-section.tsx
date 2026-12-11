"use client";

import { useEffect, useState } from "react";
import { BellPlus, Trash2 } from "lucide-react";
import {
  CUSTOM_REMINDER_MAX,
  CUSTOM_REMINDER_TITLE_MAX,
  customReminderProblem,
  type CustomReminder,
} from "@/lib/notifications/custom-reminders";
import { readCustomReminders, saveCustomReminders } from "@/lib/platform/native-custom-reminders";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { WEEKDAYS, normalizeClock, type Weekday } from "@/lib/schedule/weekly-schedule";
import "@/styles/weekly-schedule.css";

export const CUSTOM_REMINDERS_COPY = {
  title: "Hatırlatıcılarım",
  lead: `Kendi hatırlatıcını kur: seçtiğin günlerde aynı saatte telefonuna bildirim gelir. En çok ${CUSTOM_REMINDER_MAX} hatırlatıcı; gece 22:00–08:00 arası kurulamaz.`,
  name: "Hatırlatıcı",
  namePlaceholder: "Örneğin: Kelime tekrarı",
  time: "Saat",
  days: "Günler",
  add: "Hatırlatıcı ekle",
  denied: "Bildirim izni olmadan hatırlatıcı kurulamaz. İzni telefonunun ayarlarından açabilirsin.",
  unavailable: "Hatırlatıcı şu an kurulamadı. Yeniden dene.",
  added: "Hatırlatıcı kuruldu.",
} as const;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Takvimim → "Hatırlatıcılarım" (11 Aralık 2026, L-5). Yalnız mobil uygulamada: yerel bildirim (62000–62099),
 * liste bu cihazda, izin ilk hatırlatıcı kurulurken istenir. Web'de çizilmez.
 */
export function CustomRemindersSection() {
  const native = useNativeApp();
  const [list, setList] = useState<CustomReminder[]>([]);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("19:00");
  const [days, setDays] = useState<Weekday[]>([1, 2, 3, 4, 5]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (native) setList(readCustomReminders());
  }, [native]);

  if (!native) return null;

  async function apply(next: CustomReminder[], success: string | null): Promise<boolean> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await saveCustomReminders(next);
      if (result === "permission_denied") {
        setError(CUSTOM_REMINDERS_COPY.denied);
        return false;
      }
      if (result !== "saved") {
        setError(CUSTOM_REMINDERS_COPY.unavailable);
        return false;
      }
      setList(readCustomReminders());
      if (success) setNotice(success);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const problem = customReminderProblem({ title, time, days }, list.length);
    if (problem) {
      setError(problem);
      return;
    }
    const reminder: CustomReminder = { id: newId(), title: title.trim(), time: normalizeClock(time)!, days: [...days].sort() };
    if (await apply([...list, reminder], CUSTOM_REMINDERS_COPY.added)) setTitle("");
  }

  return (
    <section className="cx-ws cx-cr" aria-labelledby="cx-cr-title" data-testid="custom-reminders" data-app-only>
      <h2 id="cx-cr-title" className="cp-cal-section-title">
        {CUSTOM_REMINDERS_COPY.title}
      </h2>
      <p className="cx-ws-lead">{CUSTOM_REMINDERS_COPY.lead}</p>
      {list.length ? (
        <ul className="cx-ws-list cx-cr-list">
          {list.map((reminder) => (
            <li key={reminder.id} className="cx-ws-item">
              <span className="cx-ws-time">{reminder.time}</span>
              <span className="cx-ws-subject">
                {reminder.title}
                <small>{reminder.days.map((day) => WEEKDAYS[day - 1]!.short).join(" · ")}</small>
              </span>
              <button
                type="button"
                className="cx-ws-row-remove"
                aria-label={`${reminder.title} hatırlatıcısını sil`}
                disabled={busy}
                onClick={() => void apply(list.filter((item) => item.id !== reminder.id), null)}
              >
                <Trash2 aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {list.length < CUSTOM_REMINDER_MAX ? (
        <div className="cx-cr-form">
          <label className="cx-cr-field">
            <span>{CUSTOM_REMINDERS_COPY.name}</span>
            <input
              type="text"
              value={title}
              maxLength={CUSTOM_REMINDER_TITLE_MAX}
              placeholder={CUSTOM_REMINDERS_COPY.namePlaceholder}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="cx-cr-field cx-cr-field--time">
            <span>{CUSTOM_REMINDERS_COPY.time}</span>
            <input type="time" value={time} min="08:00" max="21:59" onChange={(event) => setTime(event.target.value)} />
          </label>
          <fieldset className="cx-cr-days">
            <legend>{CUSTOM_REMINDERS_COPY.days}</legend>
            {WEEKDAYS.map((weekday) => {
              const on = days.includes(weekday.day);
              return (
                <button
                  key={weekday.day}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${weekday.short} (${weekday.label})`}
                  className="cx-cr-day"
                  onClick={() => setDays((current) => (on ? current.filter((day) => day !== weekday.day) : [...current, weekday.day]))}
                >
                  {weekday.short}
                </button>
              );
            })}
          </fieldset>
          <button type="button" className="cx-ws-btn cx-ws-btn--primary" disabled={busy} onClick={() => void add()}>
            <BellPlus aria-hidden />
            {busy ? "Kuruluyor…" : CUSTOM_REMINDERS_COPY.add}
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="cx-ws-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="cx-ws-status" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
