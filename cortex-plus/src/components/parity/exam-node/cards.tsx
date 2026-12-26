"use client";

/** Kartlar ve kartlarla tekrar: kart destesi, tekrar turu teklifi. */
import { studioScreen } from "@/lib/studio-screen";
import { CardGradeButtons } from "@/components/parity/review-grade-buttons";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { cn } from "@/lib/utils";
import { NodeSources } from "@/components/parity/node-sources";
import { NEW_DECK_LABEL, SAVED_DECK_LABEL } from "@/lib/learning/free-restudy";
import type { NodeLifecycle } from "./use-node-lifecycle";
import { SessionTools } from "./chrome";
import "@/styles/report-card.css";

/** Kartın çevrilmeden önceki yönergesi: önce hatırla, sonra bak. */
export const CARD_RECALL_HINT = "Önce kendin hatırlamaya çalış, sonra karta dokun ya da boşluk tuşuna bas.";

/**
 * Tek kart: soru yüzü ve cevap yüzü. Yol oturumu (`CardsPlay`) ve ana sayfadaki tanıtım turu aynı kartı çizer
 * (11 Kasım 2026); durum çağıranda durur.
 *
 * Her dokunuşta kart 3B döner (aynı gün, kokpit). İçerik hemen değişir (ekran okuyucu ve çağıran beklemez); dönüş
 * yalnız CSS'tedir: `data-turn` her dokunuşta "a" ile "b" arasında değişir ki animasyon yeniden başlasın. İlk
 * çizimde öznitelik yoktur, kart dönerek gelmez. Öznitelik düğmenin kendisinde, dokunuş anında değişir: çizim
 * bileşenleri durum tutmaz (yaşam döngüsü tek kancada; bekçi `node-modules-layout.test.ts`).
 */
export function FlashCard({ front, back, flipped, onFlip }: { front: string; back: string; flipped: boolean; onFlip: () => void }) {
  return (
    <button
      type="button"
      className={cn("cp-exam-flash", flipped && "cp-exam-flash--back")}
      aria-label={flipped ? "Kartı soru yüzüne çevir" : "Kartı çevir, cevabı göster"}
      onClick={(event) => {
        const card = event.currentTarget;
        card.dataset.turn = card.dataset.turn === "a" ? "b" : "a";
        onFlip();
      }}
    >
      <span className="cp-exam-flash-side">{flipped ? "Cevap" : "Soru"}</span>
      <span aria-live="polite">
        <RichBody text={flipped ? back : front} />
      </span>
    </button>
  );
}

export function CardsPlay({ life }: { life: NodeLifecycle }) {
  const { sources, stage, loading, payload, index, flipped, setFlipped, revealedCard, setRevealedCard, cardOffer, setCardOffer, cardRepeat, setCardRepeat, answersRef, finishCards, rateCard, cards, cardIndex, cardsPlaying, regenerateHref } = life;
  // Faz 4: kayıtlı deste 0 kredi açılır; yeni deste yalnız açık seçimle.
  const savedDeck = payload.type === "cards" && (payload as { reviewed?: unknown }).reviewed === true;
  return (
    <>
      {stage === "play" && payload.type === "cards" && cardOffer ? (
        <section className="cp-exam-card-offer" aria-labelledby="card-offer-title">
          <p className="cp-exam-card-offer-emoji" aria-hidden>
            🔁
          </p>
          <h2 id="card-offer-title">Bilmediğin kartlara bir kez daha bakalım</h2>
          <p>
            Tekrarlanacak kartlar: <strong>{cardOffer.length}</strong>
          </p>
          <div className="cp-exam-card-rate">
            <button
              type="button"
              className="cp-exam-continue"
              disabled={loading}
              onClick={() => finishCards(answersRef.current)}
            >
              Atla
            </button>
            <button
              type="button"
              className="cp-exam-continue cp-exam-continue--primary"
              disabled={loading}
              onClick={() => {
                setCardRepeat({ list: cardOffer, pos: 0, known: [] });
                setCardOffer(null);
                setFlipped(false);
                setRevealedCard(-1);
              }}
            >
              Devam et
            </button>
          </div>
        </section>
      ) : null}

      {cardsPlaying && cards[cardIndex] ? (
        /*
          Değerlendirme cevap görüldükten sonra açılıyor. Önceden "Evet"
          kart hiç çevrilmeden basılabiliyordu: öğrenci cevabı görmeden
          "biliyorum" diyebiliyor, o öz-değerlendirme de kayda geçiyordu.
          Aralıklı tekrarın kuralı önce hatırla, sonra cevabı gör, sonra
          dürüstçe değerlendir.
        */
        <section {...studioScreen(47)} className="cp-exam-card-stage">
          {savedDeck ? <SavedDeckBar regenerateHref={regenerateHref} /> : null}
          <SessionTools life={life} />
          <CardProgress
            label={cardRepeat ? "Tekrar" : null}
            position={cardRepeat ? cardRepeat.pos + 1 : index + 1}
            total={cardRepeat ? cardRepeat.list.length : cards.length}
          />
          <NodeSources sources={sources} />
          <FlashCard
            front={cards[cardIndex].front}
            back={cards[cardIndex].back}
            flipped={flipped}
            onFlip={() => {
              setFlipped((value) => !value);
              setRevealedCard(cardIndex);
            }}
          />
          {revealedCard !== cardIndex ? <p className="cp-exam-card-hint">{CARD_RECALL_HINT}</p> : null}
          {revealedCard === cardIndex ? (
          <>
          <p>Ne kadar hatırladın?</p>
          <CardGradeButtons
            className="cp-exam-card-rate"
            disabled={loading}
            onGrade={(quality) => rateCard(quality)}
          />
          </>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

/** Faz 4: kayıtlı destenin etiketi ve açık yeni üretim bağlantısı ("Yeni 8 Kart Üret (8 Kredi)"). */
export function SavedDeckBar({ regenerateHref }: { regenerateHref: string | null }) {
  return (
    <div className="cp-saved-deck" role="note">
      <span className="cp-saved-deck-label">{SAVED_DECK_LABEL}</span>
      {regenerateHref ? (
        <a href={regenerateHref} className="cp-saved-deck-new">
          {NEW_DECK_LABEL}
        </a>
      ) : null}
    </div>
  );
}

/** Kart destesinin üstündeki ilerleme çubuğu (kıyas ürünü: çubuk + "1 / 10"). */
export function CardProgress({ label, position, total }: { label: string | null; position: number; total: number }) {
  const pct = Math.round((Math.min(position, total) / Math.max(1, total)) * 100);
  return (
    <div className="cp-exam-card-progress">
      <span
        role="progressbar"
        aria-valuenow={position}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-label={label ? `${label} ilerlemesi` : "Kart ilerlemesi"}
      >
        <i style={{ width: `${pct}%` }} />
      </span>
      <em>
        {label ? `${label} · ` : ""}
        {position} / {total}
      </em>
    </div>
  );
}
