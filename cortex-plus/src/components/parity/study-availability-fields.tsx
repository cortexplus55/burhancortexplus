"use client";

import { istanbulDay } from "@/lib/istanbul-day";
import { studyAvailabilitySchema, type StudyAvailability } from "@/lib/learning/study-availability";

const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export function StudyAvailabilityFields({
  dailyMinutes, value, onChange, studyDays, onStudyDays,
}: {
  dailyMinutes: number;
  value: StudyAvailability | null;
  onChange: (next: StudyAvailability | null) => void;
  studyDays: number[];
  onStudyDays?: (days: number[]) => void;
}) {
  const today = istanbulDay();
  const light = value?.lightDay?.date === today ? value.lightDay.minutes : null;

  return (
    <fieldset className="cp-field">
      <legend>Haftalık program</legend>
      <button
        className="cp-back-pill min-h-11"
        type="button"
        aria-pressed={Boolean(value)}
        onClick={() => onChange(value ? null : {
          weekendMinutes: dailyMinutes,
          windows: DAYS.map((_, i) => ({ start: i < 5 ? "17:00" : "09:00", end: "21:00" })),
        })}
      >
        {value ? "Tek süreye dön" : "Hafta sonunu ve boş saatlerimi ayarla"}
      </button>
      {value && (
        <>
          <label className="cp-field">
            <span>Hafta içi {dailyMinutes} dk · Hafta sonu (dakika)</span>
            <input type="number" min={5} max={480} value={value.weekendMinutes || ""}
              onChange={e => onChange({ ...value, weekendMinutes: Number(e.target.value) })} />
          </label>
          <p>Okul ve iş dışında çalışabileceğin saatleri seç. Kapalı günlerde dinlenirsin. Saatler Türkiye saatidir.</p>
          {DAYS.map((label, i) => {
            const day = i + 1;
            const enabled = studyDays.includes(day);
            const window = value.windows[i]!;
            return (
              <div key={day} className="flex flex-wrap items-center gap-2">
                {onStudyDays ? (
                  <button type="button" className="cp-back-pill min-h-11" aria-pressed={enabled}
                    disabled={enabled && studyDays.length === 1}
                    onClick={() => onStudyDays(enabled ? studyDays.filter(d => d !== day) : [...studyDays, day].sort())}>
                    {label}
                  </button>
                ) : <span>{label}</span>}
                {enabled ? (["start", "end"] as const).map(key => (
                  <input type="time" key={key} className="min-h-11 min-w-0 flex-1"
                    aria-label={label + (key === "start" ? " başlangıç" : " bitiş")}
                    value={window[key]}
                    onChange={event => onChange({
                      ...value,
                      windows: value.windows.map((w, index) => index === i ? { ...w, [key]: event.target.value } : w),
                    })} />
                )) : <span>Dinlenme</span>}
              </div>
            );
          })}
          <label className="cp-field">
            <span>Bugün yorgunum</span>
            <select value={light ?? ""} onChange={e => onChange({
              ...value,
              lightDay: e.target.value === "" ? undefined : {
                date: istanbulDay(),
                minutes: Number(e.target.value) as 0 | 5 | 15,
              },
            })}>
              <option value="">Normal programa devam et</option>
              <option value="15">En fazla 15 dakika</option>
              <option value="5">En fazla 5 dakika</option>
              <option value="0">Bugün dinlen</option>
            </select>
          </label>
          {!studyAvailabilitySchema.safeParse(value).success && (
            <p role="alert">Hafta sonu için 5–480 dakika seç. Her gün başlangıç saati bitişten önce olmalı.</p>
          )}
        </>
      )}
    </fieldset>
  );
}
