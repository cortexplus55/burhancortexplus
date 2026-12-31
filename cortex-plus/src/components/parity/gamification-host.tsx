"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useRef, useState } from "react";
import { Share2, Sparkles, Target } from "lucide-react";
import { readFeedbackPrefs, useFeedbackPrefs } from "@/lib/feedback/prefs";
import { feedback } from "@/lib/feedback/feedback";
import { istanbulDay } from "@/lib/istanbul-day";
import {
  CELEBRATION_COPY,
  celebrationFor,
  parseCelebrationSeen,
  type Celebration,
  type CelebrationSeen,
} from "@/lib/stars/celebration";
import { STARS_CHANGED_EVENT, type StarsChangedDetail } from "@/lib/stars/events";
import { fetchMyStars } from "@/lib/stars/my-stars-client";
import { shareCardFor } from "@/lib/share/share-card";
import { useShareCard } from "@/components/share/share-card-button";
import "@/styles/celebration.css";

/**
 * Kutlama katmanı (5 Aralık 2026, oyunlaştırma). Öğrenci kabuğunun her görünümünde (ders ve test oturumu dahil) bağlı;
 * yıldız kazanıldı olayını dinler (`announceStarsEarned`).
 *
 * - Sıradan kazanç: yalnız kısa ses ve titreşim (sonuç ekranı "+N yıldız"ı zaten yazar).
 * - Günlük hedef ilk kez geçildi: üstte küçük bir kart, "Günlük hedef tamam · Bugün N yıldız · +25 bonus".
 * - Seviye atlandı: üstte küçük bir kart, "Seviye 5", çubuk dolar.
 *
 * Abartısız: konfeti, tam ekran perde ya da üst üste bildirim yok; kart 2,8 sn sonra kendiliğinden kalkar, dokunulunca
 * hemen; ekran okuyucuya tek cümle. Hareket azaltmada animasyonsuz. Ses ve titreşim Ayarlar'dan kapatılır.
 */

const SEEN_KEY = "cp:kutlama";
export const CELEBRATION_VISIBLE_MS = 2_800;

function readSeen(): CelebrationSeen {
  try {
    return parseCelebrationSeen(window.localStorage.getItem(SEEN_KEY));
  } catch {
    return parseCelebrationSeen(null);
  }
}

function writeSeen(seen: CelebrationSeen): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Depolama kapalı: aynı kutlama yeniden çıkabilir; zararsız.
  }
}

type Shown = Exclude<Celebration, { kind: "complete" }> & { id: number; stars: number | null };

export function GamificationHost() {
  const [prefs] = useFeedbackPrefs();
  const [shown, setShown] = useState<Shown | null>(null);
  const counter = useRef(0);
  // Seviye kartı paylaşımı (L-3): pencere kutlama kartından ayrı durur; kart 2,8 sn'de kalksa da açık kalır.
  const { openShare, dialog } = useShareCard();

  useEffect(() => {
    const onEarn = async (event: Event) => {
      const detail = (event as CustomEvent<StarsChangedDetail | undefined>).detail;
      const earned = Number(detail?.earned) || 0;
      if (earned <= 0) return;
      const todayEarned = typeof detail?.todayEarned === "number" ? detail.todayEarned : undefined;
      const me = await fetchMyStars();
      const { celebration, seen } = celebrationFor({ earned, todayEarned, me, day: istanbulDay(), seen: readSeen() });
      if (readFeedbackPrefs().celebrations === false) {
        if (celebration.kind !== "complete") writeSeen(seen);
        return;
      }
      if (celebration.kind === "complete") {
        feedback("complete");
        return;
      }
      writeSeen(seen);
      feedback(celebration.kind);
      counter.current += 1;
      setShown({ ...celebration, id: counter.current, stars: typeof me?.all === "number" ? me.all : null });
    };
    window.addEventListener(STARS_CHANGED_EVENT, onEarn);
    return () => window.removeEventListener(STARS_CHANGED_EVENT, onEarn);
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), CELEBRATION_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (!shown || prefs.celebrations === false) return dialog;
  const level = shown.kind === "levelUp";
  const title = level ? CELEBRATION_COPY.levelUpTitle(shown.level) : CELEBRATION_COPY.goalTitle;
  const body = level ? CELEBRATION_COPY.levelUpBody : CELEBRATION_COPY.goalBody(shown.today, shown.bonus);
  const levelCard = shown.kind === "levelUp" ? shareCardFor({ kind: "level", level: shown.level, stars: shown.stars }) : null;
  return (
    <>
    {dialog}
    <div className="cp-celebrate-layer" role="status" aria-live="polite" aria-atomic="true">
      <button
        key={shown.id}
        type="button"
        {...studioScreen(119)} className="cp-celebrate"
        data-kind={shown.kind}
        aria-label={`${title}. ${body} Kutlamayı kapat`}
        onClick={() => setShown(null)}
      >
        <span className="v2-gem v2-gem-6" aria-hidden />
        <span className="cp-celebrate-icon" aria-hidden>
          {level ? <Sparkles className="h-5 w-5" /> : <Target className="h-5 w-5" />}
        </span>
        <span className="cp-celebrate-text">
          <strong>{title}</strong>
          <span>{body}</span>
          {level ? (
            <span className="cp-celebrate-bar" aria-hidden>
              <span style={{ ["--to" as string]: `${Math.max(4, shown.pct)}%` }} />
            </span>
          ) : null}
        </span>
      </button>
      {levelCard ? (
        <button
          type="button"
          className="cx-share-btn cx-share-btn--plain cp-celebrate-share"
          data-share-kind="level"
          onClick={() => {
            openShare(levelCard, null);
            setShown(null);
          }}
        >
          <Share2 aria-hidden />
          Paylaş
        </button>
      ) : null}
    </div>
    </>
  );
}
