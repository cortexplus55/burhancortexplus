"use client";

import { useMemo, useState, type ReactNode } from "react";
import { TeacherV3FollowUps, TeacherV3Reply } from "@/components/chat/teacher-v3/teacher-v3-reply";
import { TeacherV3Status } from "@/components/chat/teacher-v3/teacher-v3-thinking";
import { cleanV3Reply } from "@/lib/teacher/v3-reply";
import { ASKING_ACTION_CHIPS, v3ChipMode } from "@/lib/teacher/reply-chips";
import type { QuickCheckOption } from "@/lib/teacher/quick-check";

/**
 * Öğretmenin bir sırası (öğretmen v3): üstte durum satırı (yalnız beklerken parıltılı aşama), çerçevesiz yanıt, yanıt
 * tamamen açılınca "Sesli oku" + "Kopyala" (öbürleri "···" menüsünde) ve (son yanıtta) sağa yaslı takip soruları.
 */
export function TeacherV3Turn({
  content,
  streaming,
  animate,
  waitStartedAt,
  thoughtMs,
  isLast,
  disabled,
  answeredWith,
  onCheckAnswer,
  onFollowUp,
  actions,
  pendingCardLabel,
  face = null,
  oneCard = false,
}: {
  /** P5 (bayrak teacher_face): yanıtın başındaki küçük öğretmen yüzü. */
  face?: ReactNode;
  /** P5 (bayrak teacher_face): bir yanıtta en çok bir zengin kart. */
  oneCard?: boolean;
  /** Sunucunun bu turun sonuna soru kartı ekleyeceği bekleniyor (yanlışlar defteri): kart gelene kadar durum satırı. */
  pendingCardLabel?: string | null;
  content: string;
  /** Bu yanıt şu an akıyor mu. */
  streaming: boolean;
  /** Bu oturumda akan yanıt: kelime kelime açılır, durum satırı görünür. */
  animate: boolean;
  waitStartedAt: number | null;
  thoughtMs?: number;
  isLast: boolean;
  disabled: boolean;
  answeredWith?: string | null;
  onCheckAnswer: (option: QuickCheckOption) => void;
  onFollowUp: (question: string) => void;
  /** Yanıtın altındaki dört simge (beğen, beğenme, sesli dinle, kopyala). */
  actions: ReactNode;
}) {
  const [revealed, setRevealed] = useState(!animate);
  const questions = useMemo(() => cleanV3Reply(content).questions, [content]);
  // Soruyla biten yanıtta takip soruları öğretmenin sorusuyla yarışmasın: yerine üç doğrudan eylem (30 Kasım 2026).
  const chipMode = useMemo(() => v3ChipMode(content), [content]);
  const waiting = streaming && !content.trim();
  const settled = revealed && !streaming;
  // "💡 N sn düşündü" etiketi kalktı (30 Kasım 2026, sadeleştirme): durum satırı yalnız beklerken ve yanıt açılırken
  // görünür, yanıt bitince yerini boşaltır. `thoughtMs` ölçümü kayıt için tutuluyor, ekranda gösterilmiyor.
  void thoughtMs;
  const showStatus = animate && (streaming || !revealed);
  if (!streaming && !content.trim()) return null;
  return (
    <article className="cx-v3-turn cx-v3-turn--teacher" data-face={face ? "true" : undefined}>
      {face}
      {showStatus ? <TeacherV3Status startedAt={waitStartedAt} writing={!waiting} finishedMs={null} /> : null}
      {content.trim() ? (
        <TeacherV3Reply
          content={content}
          streaming={streaming}
          animate={animate}
          disabled={disabled}
          interactiveCheck={isLast && settled}
          answeredWith={answeredWith}
          onCheckAnswer={onCheckAnswer}
          onRevealed={() => setRevealed(true)}
          pendingCardLabel={pendingCardLabel}
          oneCard={oneCard}
        />
      ) : null}
      {settled ? actions : null}
      {settled && isLast && chipMode === "questions" ? (
        <TeacherV3FollowUps questions={questions} onPick={onFollowUp} disabled={disabled} />
      ) : null}
      {settled && isLast && chipMode === "actions" ? (
        <div className="cx-v3-step-chips" role="group" aria-label="Bu adım için">
          {ASKING_ACTION_CHIPS.map((chip) => (
            <button key={chip.id} type="button" className="cx-v3-chip" disabled={disabled} onClick={() => onFollowUp(chip.prompt)}>
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
