"use client";

import { studioScreen } from "@/lib/studio-screen";
import { readFeedbackPrefs, useFeedbackPrefs } from "@/lib/feedback/prefs";
import { useAutoLayer } from "@/lib/ui/use-auto-layer";
import { useEffect, useState } from "react";
import type { BadgeJourney, BadgeState } from "@/lib/gamification/badges";
import { BadgeArt } from "@/components/parity/badge-art";
import { fetchJourney } from "@/components/parity/journey-dialog";
import { useEscapeKey } from "@/lib/ui/use-escape-key";

const SEEN_KEY = "cortex-badges-seen";
const CHECKED_KEY = "cortex-badges-checked";

function readSeen(): string[] | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : null;
  } catch {
    return null;
  }
}

function writeSeen(ids: string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids));
  } catch {
    /* depolama kapalıysa bildirim her oturumda bir kez çıkabilir */
  }
}

/** Görülmemiş, açılmış rozetlerden en yenisi. İlk kontrolde hiçbiri — geçmiş rozetler duyurulmaz. */
export function newestUnseenBadge(journey: BadgeJourney, seen: string[] | null): BadgeState | null {
  if (!seen) return null;
  const fresh = journey.badges.filter((b) => b.unlocked && !seen.includes(b.id));
  if (!fresh.length) return null;
  return [...fresh].sort((a, b) => String(b.unlockedAt ?? "").localeCompare(String(a.unlockedAt ?? "")))[0];
}

/**
 * "Yeni rozet açıldı" duyurusu.
 *
 * Oturumda bir kez bakılıyor (her sayfa geçişinde on sorgu atmamak için).
 * İlk bakışta mevcut rozetler sessizce "görüldü" sayılıyor: sistem
 * geldiğinde eski öğrencinin önüne sekiz pencere birden çıkmasın.
 */
export function BadgeUnlockNotice({
  onOpenBadges,
  onJourney,
}: {
  onOpenBadges: () => void;
  onJourney?: (journey: BadgeJourney) => void;
}) {
  const [prefs] = useFeedbackPrefs();
  const [badge, setBadge] = useState<BadgeState | null>(null);
  const [unlockedIds, setUnlockedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CHECKED_KEY)) return;
      sessionStorage.setItem(CHECKED_KEY, "1");
    } catch {
      /* sessionStorage yoksa yine de bir kez bak */
    }
    let cancelled = false;
    void fetchJourney().then((journey) => {
      if (cancelled || !journey) return;
      onJourney?.(journey);
      const seen = readSeen();
      const unlocked = journey.badges.filter((b) => b.unlocked).map((b) => b.id);
      const next = newestUnseenBadge(journey, seen);
      // İlk bakış: geçmiş rozetler sessizce görüldü sayılır. Yeni rozet ancak gösterilince görüldü sayılır (P1: sıra
      // vermezse bir sonraki oturumda yeniden duyurulur).
      if (!next || readFeedbackPrefs().celebrations === false) {
        writeSeen([...new Set([...(seen ?? []), ...unlocked])]);
        return;
      }
      setUnlockedIds([...new Set([...(seen ?? []), ...unlocked])]);
      setBadge(next);
    });
    return () => {
      cancelled = true;
    };
  }, [onJourney]);

  function close() {
    setBadge(null);
    layer.release();
  }
  // Kendiliğinden açılan katmanların tek sırasından (P1): ilk ekranda açılmaz, oturumda tek katman.
  const allowed = Boolean(badge) && prefs.celebrations !== false;
  const layer = useAutoLayer("badge_unlock", allowed, () => close());
  useEffect(() => {
    if (layer.granted && unlockedIds.length) writeSeen(unlockedIds);
  }, [layer.granted, unlockedIds]);

  useEscapeKey(allowed && layer.granted, close);

  if (!allowed || !badge || !layer.granted) return null;

  return (
    <div
      className="cp-jr-unlock-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Yeni rozet"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div {...studioScreen(120)} className="cp-jr-unlock">
        <span className="cp-jr-unlock-art">
          <BadgeArt id={badge.id} locked={false} />
        </span>
        <span className="cp-jr-kicker">Yeni rozet açıldı</span>
        <h2>{badge.name}</h2>
        <p>{badge.task}</p>
        <div className="cp-jr-unlock-actions">
          <button
            type="button"
            className="cp-jr-cta"
            onClick={() => {
              close();
              onOpenBadges();
            }}
          >
            Rozetlerimi gör
          </button>
          <button type="button" className="cp-jr-unlock-dismiss" onClick={close}>
            Devam et
          </button>
        </div>
      </div>
    </div>
  );
}
