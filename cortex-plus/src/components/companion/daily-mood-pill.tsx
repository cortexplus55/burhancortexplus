"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  DAILY_MOOD_COPY,
  DAILY_MOOD_EVENT,
  DAILY_MOOD_OPTIONS,
  writeDailyMoodCache,
  type DailyMood,
} from "@/lib/companion/daily-mood";
import {
  dailyMoodServerSnapshot,
  dailyMoodSnapshot,
  rememberDailyMood,
  settleDailyMoodFromServer,
  subscribeDailyMood,
} from "@/lib/companion/daily-mood-store";
import "@/styles/daily-mood.css";
import { EmojiIcon } from "@/components/ui/emoji-label";

/**
 * Profil panelindeki sakin durum satırı (30 Kasım 2026): "Bugünkü ruh hali: 🙂 Normal · Değiştir". Gün içinde ruh
 * halini değiştirmenin tek yeri (baloncuk günde bir kez çıkar). Değer ilk çizimde bilinir (sekme belleği ya da bu
 * tarayıcının günlük kaydı; `daily-mood-store`): panel açılınca "Seçilmedi · Seç" yanıp sönmez. Hiçbiri yoksa sessiz
 * bir yer tutucu çizilir; sunucu cevabı gelince yerleşir. Seçim sunucuya yazılır ve açık sohbete olayla bildirilir.
 */
export function DailyMoodPill() {
  const view = useSyncExternalStore(subscribeDailyMood, () => dailyMoodSnapshot(), dailyMoodServerSnapshot);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch("/api/student/mood", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { mood?: unknown } | null) => {
        if (alive && body) rememberDailyMood(settleDailyMoodFromServer(body.mood));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  function choose(next: DailyMood) {
    setOpen(false);
    writeDailyMoodCache(typeof window === "undefined" ? null : window.localStorage, next);
    rememberDailyMood(next);
    window.dispatchEvent(new CustomEvent<DailyMood>(DAILY_MOOD_EVENT, { detail: next }));
    void fetch("/api/student/mood", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mood: next }),
    }).catch(() => undefined);
  }

  const mood = view === "unknown" || view === "none" ? null : view;
  const current = DAILY_MOOD_OPTIONS.find((option) => option.id === mood) ?? null;
  const loading = view === "unknown";

  return (
    <div className="cx-mood-pill" data-open={open || undefined} aria-busy={loading || undefined}>
      <button type="button" className="cx-mood-pill-row" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="cx-mood-pill-label">{DAILY_MOOD_COPY.pillLabel}</span>
        <span className="cx-mood-pill-value">
          {current ? (
            <>
              <EmojiIcon emoji={current.emoji} /> {current.short}
            </>
          ) : loading ? (
            <span className="cx-mood-pill-wait" aria-hidden />
          ) : (
            "Seçilmedi"
          )}
        </span>
        <span className="cx-mood-pill-change">{current || loading ? DAILY_MOOD_COPY.change : "Seç"}</span>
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
              <EmojiIcon emoji={option.emoji} />
              <span>{option.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
