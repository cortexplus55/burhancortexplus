"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Gift } from "lucide-react";
import { DAILY_QUEST_COPY, type DailyQuest } from "@/lib/gamification/daily-quest";
import { announceStarsEarned } from "@/lib/stars/events";
import { cn } from "@/lib/utils";
import "@/styles/daily-quest.css";

/**
 * Günlük görev kartı (5 Aralık 2026): Seri penceresinin başında üç görev. Biten görev yeşil işaretli; bitmeyenin yanında
 * gideceği yer. Üçü bitince tek düğme "Ödülü al · +20 yıldız"; alınınca kutlama katmanı tonu çalar. Kredi yok. Veri
 * pencere açılınca okunur; okunamazsa kart çizilmez (pencerenin geri kalanı çalışır).
 */
export function DailyQuestCard({ onNavigate }: { onNavigate?: () => void }) {
  const [quest, setQuest] = useState<DailyQuest | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/gunluk-gorev", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { quest?: DailyQuest };
      if (body.quest) setQuest(body.quest);
    } catch {
      // Kart yok; pencere çalışır.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function claim() {
    if (claiming) return;
    setClaiming(true);
    setFailed(false);
    try {
      const res = await fetch("/api/gunluk-gorev", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { quest?: DailyQuest; stars?: number };
      if (!res.ok || !body.quest) {
        setFailed(true);
        if (body.quest) setQuest(body.quest);
        return;
      }
      setQuest(body.quest);
      // Ödül bir bonus: "bugün" sayacına girmez (kutlama katmanı hedefi yeni geçilmiş sanmasın).
      if (typeof body.stars === "number" && body.stars > 0) announceStarsEarned(body.stars, { todayEarned: 0 });
    } catch {
      setFailed(true);
    } finally {
      setClaiming(false);
    }
  }

  if (!quest) return null;
  const left = quest.tasks.length - quest.doneCount;
  return (
    <section className="cp-quest" aria-labelledby="cp-quest-title" data-done={quest.allDone}>
      <header className="cp-quest-head">
        <h3 id="cp-quest-title">{DAILY_QUEST_COPY.title}</h3>
        <span className="cp-quest-count" aria-label={`${quest.tasks.length} görevden ${quest.doneCount} tamam`}>
          {quest.doneCount} / {quest.tasks.length}
        </span>
      </header>
      <ol className="cp-quest-list">
        {quest.tasks.map((task) => (
          <li key={task.id} className={cn("cp-quest-task", task.done && "is-done")}>
            <span className="cp-quest-mark" aria-hidden>
              {task.done ? <Check className="h-3.5 w-3.5" /> : null}
            </span>
            <span className="cp-quest-text">
              <strong>{task.title}</strong>
              <span>{task.progress ? `${task.progress} · ${task.hint}` : task.hint}</span>
              <span className="sr-only">{task.done ? "Tamam" : "Bekliyor"}</span>
            </span>
            {task.done ? null : (
              <Link href={task.href} className="cp-quest-go" onClick={onNavigate}>
                {task.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
      {quest.claimed ? (
        <p className="cp-quest-foot is-claimed" role="status">
          <Check className="h-4 w-4" aria-hidden />
          {DAILY_QUEST_COPY.claimed} · {DAILY_QUEST_COPY.claimedHint}
        </p>
      ) : quest.allDone ? (
        <button type="button" className="cp-quest-claim" onClick={() => void claim()} disabled={claiming}>
          <Gift className="h-4 w-4" aria-hidden />
          {DAILY_QUEST_COPY.claim(quest.reward)}
        </button>
      ) : (
        <p className="cp-quest-foot">{DAILY_QUEST_COPY.pending(left)} · bitince +{quest.reward} yıldız</p>
      )}
      {failed ? (
        <p className="cp-quest-error" role="alert">
          Ödül şu an alınamadı; birazdan yeniden dene.
        </p>
      ) : null}
    </section>
  );
}
