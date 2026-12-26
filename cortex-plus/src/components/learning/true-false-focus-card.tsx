"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useCallback, useEffect, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CoachLine, StreakBadge } from "@/components/learning/coach-chrome";
import { TrueFalseTruthLine } from "@/components/learning/true-false-truth-line";
import type { Mood } from "@/lib/learning/session-signals";
import { feedback } from "@/lib/feedback/feedback";
import "@/styles/true-false-focus.css";

/**
 * Doğru/yanlış klavye akışı (28 Ekim 2026): ← ya da D "Doğru", → ya da Y "Yanlış"; cevaptan sonra
 * Enter, boşluk ya da → sonraki önerme. Yazı alanındayken (karalama defteri) tuşlar dinlenmez.
 */
export function useTrueFalseKeys(input: {
  active: boolean;
  revealed: boolean;
  onPick: (value: boolean) => void;
  onNext: () => void;
}) {
  const { active, revealed, onPick, onNext } = input;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const key = event.key.toLocaleLowerCase("tr");
      if (!revealed) {
        if (key === "arrowleft" || key === "d") {
          event.preventDefault();
          onPick(true);
        } else if (key === "arrowright" || key === "y") {
          event.preventDefault();
          onPick(false);
        }
        return;
      }
      if (key === "enter" || key === " " || key === "arrowright") {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, revealed, onPick, onNext]);
}

/** Hazırlık yolundaki doğru/yanlış: tek önerme, geniş kart, tek dokunuşla cevap. */
export function TrueFalseFocusCard({
  index,
  total,
  statement,
  picked,
  correct,
  revealed,
  explanation,
  nextLabel,
  onPick,
  onNext,
  streakBefore = 0,
  mood = null,
}: {
  index: number;
  total: number;
  statement: ReactNode;
  picked: boolean | null;
  correct: boolean;
  revealed: boolean;
  explanation: ReactNode;
  nextLabel: string;
  onPick: (value: boolean) => void;
  onNext: () => void;
  /** Bu önermeden önce art arda doğru sayısı (7 Kasım 2026, koç katmanı). */
  streakBefore?: number;
  mood?: Mood | null;
}) {
  // Ses ve titreşim (5 Aralık 2026): cevap anında bir kez; doğruda kısa ton, yanlışta tek alçak nota.
  const pick = useCallback(
    (value: boolean) => {
      if (!revealed) feedback(value === correct ? "correct" : "wrong");
      onPick(value);
    },
    [revealed, correct, onPick],
  );
  useTrueFalseKeys({ active: true, revealed, onPick: pick, onNext });
  const right = picked === correct;
  const streakNow = revealed && right ? streakBefore + 1 : 0;
  return (
    <section {...studioScreen(97)} className="tf-focus" aria-labelledby="tf-focus-statement">
      <p className="tf-focus-count">
        Önerme {index + 1} / {total}
        {revealed ? <StreakBadge streak={streakNow} className="tf-focus-streak" /> : null}
      </p>
      <span className="v2-gem v2-gem-1 st-claim" aria-hidden />
      <div className="tf-focus-card">
        <div id="tf-focus-statement" className="tf-focus-statement">
          {statement}
        </div>
      </div>
      <div className="tf-focus-choices" role="group" aria-label="Cevabın">
        {([true, false] as const).map((value) => (
          <button
            key={String(value)}
            type="button"
            disabled={revealed}
            aria-pressed={picked === value}
            className={cn(
              "tf-focus-choice",
              value ? "tf-focus-choice--yes" : "tf-focus-choice--no",
              picked === value && "is-picked",
              revealed && correct === value && "is-correct",
              revealed && picked === value && correct !== value && "is-wrong",
            )}
            onClick={() => pick(value)}
          >
            {value ? <Check className="h-7 w-7" aria-hidden /> : <X className="h-7 w-7" aria-hidden />}
            <span>{value ? "Doğru" : "Yanlış"}</span>
            <kbd aria-hidden>{value ? "←" : "→"}</kbd>
          </button>
        ))}
      </div>
      {revealed ? (
        <div className={cn("tf-focus-feedback", right ? "is-right" : "is-off")} role="status">
          {/* Simge SVG (29 Kasım 2026, canlı test): "✓/✕" karakteri bazı cihazların yazı tipinde yok, başlıkta kutu (▯) çıkıyordu. */}
          <p className="tf-focus-verdict">
            {right ? <Check className="tf-focus-verdict-icon" aria-hidden /> : <X className="tf-focus-verdict-icon" aria-hidden />}
            <span>{right ? "Doğru bildin" : "Bu sefer olmadı"}</span>
          </p>
          <CoachLine input={{ correct: right, streak: streakNow, mood }} className="tf-focus-coach" />
          {right ? null : <TrueFalseTruthLine truth={correct} />}
          <div className="tf-focus-explain">{explanation}</div>
          <button type="button" className="tf-focus-next" onClick={onNext}>
            {nextLabel}
            <kbd aria-hidden>Enter</kbd>
          </button>
        </div>
      ) : (
        <p className="tf-focus-hint">Dokun ya da klavyede ← Doğru · → Yanlış</p>
      )}
    </section>
  );
}
