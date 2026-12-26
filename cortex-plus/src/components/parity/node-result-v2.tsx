import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { MessageCircle, RotateCcw, Sparkles, X } from "lucide-react";
import { LessonRatingCard } from "@/components/parity/lesson-rating-card";
import { LevelSuggestCard } from "@/components/parity/level-suggest-card";
import { InstallAppCard } from "@/components/pwa/install-app-card";
import { BACK_TO_PATH_LABEL, WeakAreaDeck } from "@/components/parity/weak-area-deck";
import type { ResultHeadline, WeakAreaCard } from "@/lib/learning/result-deck";
import type { LevelHint } from "@/lib/learning/prep-level";
import "@/styles/node-result-v2.css";

export const NEXT_STEP_LABEL = "Sıradaki adıma geç";
export const PRACTICE_AGAIN_LABEL = "Tekrar çalış";

/*
  Düğüm sonucu, yön veren ekran (P7, 17 Aralık 2026; bayrak `ui.v2.sonuc`). İlk görünen şey eksik sayısı; altında
  zayıf alan destesi; ekranda tek marka düğmesi. Puan, doğruluk ve süre küçük mono satırda. Bütün veri sunucuda
  hazırlanır (sayfa iskelet göstermez). Puanlama mantığı değişmedi: sayılar kayıttan.
*/
export function NodeResultV2({
  headline,
  kicker,
  mono,
  cards,
  prepId,
  backHref,
  replayHref,
  replayText,
  rewriteHref,
  attemptId,
  nodeKind,
  levelHint,
}: {
  headline: ResultHeadline;
  kicker: string;
  mono: string;
  cards: WeakAreaCard[];
  prepId: string;
  backHref: string;
  replayHref: string;
  replayText: string;
  rewriteHref: string | null;
  attemptId: string;
  nodeKind: string;
  levelHint: LevelHint | null;
}) {
  const withDeck = headline.tone === "gaps" && cards.length > 0;
  return (
    <div {...studioScreen(withDeck ? 53 : nodeKind === "lesson" ? 50 : nodeKind === "podcast" ? 52 : 51)} className="cx-result" data-tone={headline.tone}>
      <Link href={backHref} className="cx-result-close" aria-label="Kapat">
        <X aria-hidden />
      </Link>
      {nodeKind === "podcast" && !withDeck ? (
        <span aria-hidden className="v2-gem v2-gem-4 exam-orbit" />
      ) : headline.tone === "done" && nodeKind !== "lesson" ? (
        <span aria-hidden className="v2-gem v2-gem-6 exam-orbit" />
      ) : null}
      <p className="cx-result-kicker">{kicker}</p>
      <h1 className="cx-result-title">{headline.text}</h1>
      {mono ? (
        <p className="cx-result-mono">
          {/* Parçalar satır sonunda bölünmez ("+10 yıldız" ikiye ayrılmasın). */}
          {mono.split(" · ").map((part, index) => (
            <span key={part}>
              {index > 0 ? <span aria-hidden> · </span> : null}
              <span className="cx-result-mono-part">{part}</span>
            </span>
          ))}
        </p>
      ) : null}

      {withDeck ? (
        <WeakAreaDeck cards={cards} prepId={prepId} backHref={backHref} />
      ) : (
        <div className="cx-result-actions">
          {headline.tone === "gaps" ? (
            <>
              <Link href={replayHref} className="cx-result-btn is-brand">
                {PRACTICE_AGAIN_LABEL}
              </Link>
              <Link href={backHref} className="cx-result-btn is-weak">
                {BACK_TO_PATH_LABEL}
              </Link>
            </>
          ) : (
            <>
              <Link href={backHref} className="cx-result-btn is-brand">
                {NEXT_STEP_LABEL}
              </Link>
              <Link href={replayHref} className="cx-result-btn is-weak">
                {replayText}
              </Link>
            </>
          )}
        </div>
      )}

      <nav className="cx-result-more" aria-label="Diğer seçenekler">
        {withDeck || headline.tone === "gaps" ? (
          <Link href={replayHref} className="cx-result-link">
            <RotateCcw aria-hidden />
            {replayText}
          </Link>
        ) : null}
        {rewriteHref ? (
          <Link href={rewriteHref} className="cx-result-link">
            <Sparkles aria-hidden />
            Farklı anlat
          </Link>
        ) : null}
        <Link href={`/deneme-sinavlari/${prepId}/sohbet`} className="cx-result-link">
          <MessageCircle aria-hidden />
          Öğretmenine sor
        </Link>
      </nav>

      <div className="cp-node-result-rating cx-result-rating">
        {levelHint ? <LevelSuggestCard prepId={prepId} hint={levelHint} /> : null}
        <LessonRatingCard attemptId={attemptId} kind={nodeKind} />
        {nodeKind === "lesson" ? <InstallAppCard milestone="lesson_completed" placement="inline" /> : null}
      </div>
    </div>
  );
}
