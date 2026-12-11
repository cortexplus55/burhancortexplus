"use client";

import { useEffect, useState } from "react";
import {
  DAILY_MOOD_COPY,
  DAILY_MOOD_OPTIONS,
  dailyMoodAck,
  readDailyMoodCache,
  shouldAskDailyMood,
  writeDailyMoodCache,
  type DailyMood,
} from "@/lib/companion/daily-mood";
import { rememberDailyMood } from "@/lib/companion/daily-mood-store";
import "@/styles/daily-mood.css";
import { EmojiIcon } from "@/components/ui/emoji-label";
import { isAutoLayerSnoozed, snoozeAutoLayer } from "@/lib/ui/auto-layer";

/** "Şimdi değil" bu hapı 7 gün gizler (P1, 12 Aralık 2026). */
export const DAILY_MOOD_SNOOZE_ID = "daily_mood";

/** Onay cümlesinin ekranda kaldığı süre. */
export const DAILY_MOOD_ACK_MS = 1000;

/**
 * P1 (12 Aralık 2026): artık ana ekranın üstüne açılan bir baloncuk değil, sohbetin başında satır içi tek satırlık bir
 * hap (`position: static`, içeriği örtmez, ekranı kilitlemez). "Şimdi değil" 7 gün hatırlanır.
 *
 * Günlük ruh hali baloncuğu (30 Kasım 2026, ürün sahibinin kararı). Günde YALNIZ BİR KEZ, günün (İstanbul) ilk
 * girişinde ana ekranda çıkar; ekranı kilitlemez (arka plan karartılmaz, sayfa kullanılabilir). Dört tek dokunuşluk
 * seçenek ve "Şimdi değil". Seçimden sonra bir saniyelik sıcak onay, sonra kapanır. Gün içinde değiştirmek için profil
 * panelindeki "Bugünkü ruh hali" satırı.
 *
 * Gösterim kararı iki kaynaktan: sunucu bugün kayıt gördü mü (`askedToday`) ve bu tarayıcı bugün cevap ya da "Şimdi
 * değil" dedi mi (tarayıcı önbelleği). Önbellek hidrasyondan sonra okunur (sunucu çiziminde baloncuk yok).
 */
export function DailyMoodBubble({
  askedToday,
  firstName,
  onChoose,
}: {
  askedToday: boolean;
  firstName: string | null;
  /** Seçim ya da "Şimdi değil" (skip): sunucuya yazar. Asla fırlatmamalı. */
  onChoose: (mood: DailyMood | "skip") => void;
}) {
  const [open, setOpen] = useState(false);
  const [ack, setAck] = useState<string | null>(null);

  useEffect(() => {
    if (askedToday) return;
    const cache = readDailyMoodCache(typeof window === "undefined" ? null : window.localStorage);
    if (isAutoLayerSnoozed(DAILY_MOOD_SNOOZE_ID)) return;
    if (shouldAskDailyMood({ askedToday, cache })) setOpen(true);
  }, [askedToday]);

  useEffect(() => {
    if (!ack) return;
    const timer = window.setTimeout(() => setOpen(false), DAILY_MOOD_ACK_MS);
    return () => window.clearTimeout(timer);
  }, [ack]);

  if (!open) return null;

  function choose(mood: DailyMood | "skip") {
    writeDailyMoodCache(typeof window === "undefined" ? null : window.localStorage, mood);
    // Profil panelindeki satır bu sekmede hemen bilsin (panel açılınca istek beklemesin).
    rememberDailyMood(mood === "skip" ? "none" : mood);
    onChoose(mood);
    if (mood === "skip") {
      snoozeAutoLayer(DAILY_MOOD_SNOOZE_ID);
      setOpen(false);
    }
    else setAck(dailyMoodAck(mood));
  }

  return (
    <section className="cx-mood-bubble" role="region" aria-label="Günlük ruh hali" data-state={ack ? "ack" : "ask"}>
      {ack ? (
        <p className="cx-mood-ack" role="status">
          {ack}
        </p>
      ) : (
        <>
          <h2 className="cx-mood-title">
            <span className="sr-only">{DAILY_MOOD_COPY.title(firstName)}</span>
            <span aria-hidden="true">Bugün nasılsın?</span>
          </h2>
          <div className="cx-mood-options" role="group" aria-label="Ruh halini seç">
            {DAILY_MOOD_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="cx-mood-option"
                data-mood={option.id}
                aria-label={option.title}
                title={option.title}
                onClick={() => choose(option.id)}
              >
                <EmojiIcon emoji={option.emoji} />
              </button>
            ))}
          </div>
          <button type="button" className="cx-mood-skip" aria-label={DAILY_MOOD_COPY.skip} title={DAILY_MOOD_COPY.skip} onClick={() => choose("skip")}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </>
      )}
    </section>
  );
}
