"use client";

import { useEffect, useState } from "react";
import {
  DAILY_MOOD_COPY,
  DAILY_MOOD_EVENT,
  DAILY_MOOD_OPTIONS,
  parseDailyMood,
  readDailyMoodCache,
  writeDailyMoodCache,
  type DailyMood,
} from "@/lib/companion/daily-mood";
import "@/styles/daily-mood.css";

/**
 * Profil panelindeki sakin durum satırı (30 Kasım 2026): "Bugünkü ruh hali: 🙂 Normal · Değiştir". Gün içinde ruh
 * halini değiştirmenin tek yeri (baloncuk günde bir kez çıkar). Değer önce bu tarayıcının günlük kaydından, sonra
 * sunucudan okunur; seçim sunucuya yazılır ve açık sohbete olayla bildirilir. Hiçbir şey okunamazsa "Seç" yazar.
 */
export function DailyMoodPill() {
  const [mood, setMood] = useState<DailyMood | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const cache = readDailyMoodCache(typeof window === "undefined" ? null : window.localStorage);
    if (cache && cache.mood !== "skip") setMood(cache.mood);
    let alive = true;
    void fetch("/api/student/mood", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { mood?: unknown } | null) => {
        const server = parseDailyMood(body?.mood);
        if (alive && server) setMood(server);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  function choose(next: DailyMood) {
    setMood(next);
    setOpen(false);
    writeDailyMoodCache(typeof window === "undefined" ? null : window.localStorage, next);
    window.dispatchEvent(new CustomEvent<DailyMood>(DAILY_MOOD_EVENT, { detail: next }));
    void fetch("/api/student/mood", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mood: next }),
    }).catch(() => undefined);
  }

  const current = DAILY_MOOD_OPTIONS.find((option) => option.id === mood) ?? null;

  return (
    <div className="cx-mood-pill" data-open={open || undefined}>
      <button type="button" className="cx-mood-pill-row" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="cx-mood-pill-label">{DAILY_MOOD_COPY.pillLabel}</span>
        <span className="cx-mood-pill-value">
          {current ? (
            <>
              <span aria-hidden>{current.emoji}</span> {current.short}
            </>
          ) : (
            "Seçilmedi"
          )}
        </span>
        <span className="cx-mood-pill-change">{current ? DAILY_MOOD_COPY.change : "Seç"}</span>
      </button>
      {open ? (
        <div className="cx-mood-pill-options" role="group" aria-label="Bugünkü ruh halini seç">
          {DAILY_MOOD_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className="cx-mood-option"
              data-mood={option.id}
              aria-pressed={mood === option.id}
              onClick={() => choose(option.id)}
            >
              <span aria-hidden>{option.emoji}</span>
              <span>{option.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
