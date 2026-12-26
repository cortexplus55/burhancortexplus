"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RichBody } from "@/components/parity/lesson-rich-text";
import type { WeakAreaCard } from "@/lib/learning/result-deck";

/** Öğretmen sohbeti açılırken yazma alanına konan istek (gönderilmez; `chat-panel.tsx` okur ve siler). */
export const ENTRY_PROMPT_KEY = "cortex-entry-prompt";
export const STUDY_THIS_LABEL = "Bunu çalış";
export const BACK_TO_PATH_LABEL = "Yola dön";

/*
  Düğüm sonucunun zayıf alan destesi (P7, 17 Aralık 2026; bayrak `ui.v2.sonuc`). Kartlar yatay kayar (parmak, tekerlek,
  klavye); her kartta "EN ZAYIF ALAN i/n" ve tek cümle teşhis. Altta tek marka düğmesi "Bunu çalış" görünen kartın
  isteğini öğretmen sohbetinin yazma alanına koyar (öğrenci gönderir); yanında zayıf "Yola dön". Veri sunucudan gelir.
*/
export function WeakAreaDeck({ cards, prepId, backHref }: { cards: WeakAreaCard[]; prepId: string; backHref: string }) {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);

  function onScroll() {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const index = Math.round(track.scrollLeft / track.clientWidth);
    setActive(Math.max(0, Math.min(cards.length - 1, index)));
  }

  function studyThis() {
    const card = cards[active] ?? cards[0];
    if (card) {
      try {
        sessionStorage.setItem(ENTRY_PROMPT_KEY, card.studyPrompt);
      } catch {
        // Depo kapalıysa sohbet boş açılır.
      }
    }
    router.push(`/deneme-sinavlari/${prepId}/sohbet`);
  }

  return (
    <div {...studioScreen(53)} className="cx-result-deck-wrap">
      <div
        ref={trackRef}
        className="cx-result-deck"
        role="region"
        aria-label="Zayıf alanlar"
        tabIndex={0}
        onScroll={onScroll}
      >
        {cards.map((card, index) => (
          <article
            key={card.id}
            className="cx-result-card"
            aria-roledescription="kart"
            aria-label={card.label}
            data-active={index === active || undefined}
          >
            <p className="cx-result-card-label">{card.label}</p>
            <p className="cx-result-card-area">
              <RichBody text={card.area} inline />
            </p>
            <p className="cx-result-card-diagnosis">
              <RichBody text={card.diagnosis} inline />
            </p>
          </article>
        ))}
      </div>
      {cards.length > 1 ? (
        <p className="cx-result-deck-dots" aria-hidden>
          {cards.map((card, index) => (
            <span key={card.id} data-on={index === active || undefined} />
          ))}
        </p>
      ) : null}
      <div className="cx-result-actions">
        <button type="button" className="cx-result-btn is-brand" onClick={studyThis}>
          {STUDY_THIS_LABEL}
        </button>
        <Link href={backHref} className="cx-result-btn is-weak">
          {BACK_TO_PATH_LABEL}
        </Link>
      </div>
    </div>
  );
}
