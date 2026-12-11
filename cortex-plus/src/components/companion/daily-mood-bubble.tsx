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

/** Onay cümlesinin ekranda kaldığı süre. */
export const DAILY_MOOD_ACK_MS = 1000;

/**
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
    if (mood === "skip") setOpen(false);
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
          <h2 className="cx-mood-title">{DAILY_MOOD_COPY.title(firstName)}</h2>
          <div className="cx-mood-options" role="group" aria-label="Ruh halini seç">
            {DAILY_MOOD_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="cx-mood-option"
                data-mood={option.id}
                onClick={() => choose(option.id)}
              >
                <EmojiIcon emoji={option.emoji} />
                <span>{option.title}</span>
              </button>
            ))}
          </div>
          <button type="button" className="cx-mood-skip" onClick={() => choose("skip")}>
            {DAILY_MOOD_COPY.skip}
          </button>
        </>
      )}
    </section>
  );
}
