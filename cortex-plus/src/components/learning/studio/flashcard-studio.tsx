"use client";

import { OfflineSave } from "@/components/native/offline-study";
import { useState } from "react";
import { useDeckRequest } from "./use-deck-request";
import { studioTopicsForRequest } from "@/lib/learning/studio-topics";
import { toast } from "sonner";
import {
  postStudio,
  StudioEntry,
  StudioFrame,
  StudioPaywall,
  StudioProgress,
  StudioReopenedBadge,
  StudioResults,
} from "@/components/learning/studio/studio-shared";
import { reopenLabel, studioRegenerateLabel } from "@/lib/learning/regenerate-copy";
import { StudioWaiting, studioFailureMessage, useStudioWait } from "@/components/learning/studio/studio-waiting";
import { RichBody } from "@/components/parity/lesson-rich-text";
import {
  autoStartReady,
  documentSuggestions,
  sourceNotice,
  StudioChoices,
  StudioConversationLine,
  StudioSetup,
  useStudioAutoStart,
  StudioSourcePicker,
  type StudioConversationSource,
  type StudioDocument,
  type StudioSourceMode,
} from "@/components/learning/studio/studio-setup";
import { cn } from "@/lib/utils";
import { ReviewGradeButtons } from "@/components/parity/review-grade-buttons";
import { defaultSm2 } from "@/lib/learning/review-sm2";
import "@/styles/prep-review.css";

type Card = { id: string; front: string; back: string };

const CARD_COUNTS = [
  { value: 10, label: "10 kart" },
  { value: 15, label: "15 kart" },
  { value: 20, label: "20 kart" },
  { value: 25, label: "25 kart" },
] as const;

export function FlashcardStudio({
  userId,
  creditCost,
  initialTopic = "",
  initialTopics = [],
  documents = [],
  initialDocumentId = null,
  conversation = null,
  autoStart = false,
}: {
  userId?: string;
  creditCost: number | null;
  initialTopic?: string;
  /** Birden çok konu (10 Aralık 2026): `?topics=` ile açılınca liste; konu kutusu değişmediyse uca gider. */
  initialTopics?: string[];
  /** Hazır belgeler; seçilirse kartlar yalnızca o belgeden (19 Ekim 2026'dan beri burada seçilir). */
  documents?: StudioDocument[];
  initialDocumentId?: string | null;
  /** Sesli görüşme sonu kısayolu (4 Aralık 2026): kartlar bu sohbetin metninden. */
  conversation?: StudioConversationSource | null;
  /** `?baslat=1`: sohbet kaynağıyla açılınca üretim kendiliğinden bir kez başlar. */
  autoStart?: boolean;
}) {
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(initialDocumentId ? "document" : "topic");
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId ?? documents[0]?.id ?? null);
  const [count, setCount] = useState<number>(10);
  const [notice, setNotice] = useState<string | null>(null);
  const sourceDocument =
    !conversation && sourceMode === "document" ? documents.find((doc) => doc.id === documentId) ?? null : null;
  const [phase, setPhase] = useState<"entry" | "loading" | "play" | "results">("entry");
  const [topic, setTopic] = useState(initialTopic);
  const [title, setTitle] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [again, setAgain] = useState(0);
  const [paywall, setPaywall] = useState(false);
  // Merkezi Kredi kural D (3 Aralık 2026): bu destenin kimliği, oturumun eski desteleri ve "Açıldı · 0 Kredi".
  const [setId, setSetId] = useState<string | null>(null);
  const [pastSets, setPastSets] = useState<{ id: string; title: string; cards: Card[] }[]>([]);
  const [reopened, setReopened] = useState(false);
  const wait = useStudioWait();
  const prepareRequest = useDeckRequest(userId, "cards");

  const card = cards[index];

  // `?baslat=1`: sesli görüşme kısayolu ya da "Ne hakkında olsun?" akışı; üretim bir kez kendiliğinden başlar.
  const autoTopic = conversation ? conversation.topic : initialTopic;
  useStudioAutoStart(
    autoStart,
    autoTopic,
    autoStartReady({ conversation: Boolean(conversation), sourceMode, hasDocument: Boolean(sourceDocument), topic: autoTopic }),
    (next) => void start(next),
  );

  const withTopics = (text: string) => {
    const topics = studioTopicsForRequest(text, initialTopic, initialTopics);
    return topics ? { topics } : {};
  };

  async function start(topic: string, options: { regenerate?: boolean; retry?: boolean } = {}) {
    if (wait.running() && !wait.state?.slow) return;
    if (!conversation && sourceMode === "document" && !sourceDocument) {
      toast.error(documentId ? "Belgen hâlâ hazırlanıyor; biter bitmez başlatabilirsin." : "Önce bir belge seç ya da yükle.");
      return;
    }
    // "Yeni Kartlarla Üret": önceki destelerin kimlikleri sunucuya gider (kartlar orada okunur); eski deste silinmez.
    const kept = options.regenerate && setId && cards.length ? [{ id: setId, title, cards }, ...pastSets.filter((row) => row.id !== setId)] : pastSets;
    if (options.regenerate) setPastSets(kept);
    const previousSetIds = options.regenerate ? kept.filter((row) => row.title === title).map((row) => row.id).slice(0, 10) : [];
    setTopic(topic);
    setPhase("loading");
    const run = wait.begin();
    const request = prepareRequest(
      {
        topic,
        count,
        ...withTopics(topic),
        ...(conversation ? { conversationId: conversation.id } : sourceDocument ? { documentId: sourceDocument.id } : {}),
        ...(previousSetIds.length ? { previousSetIds } : {}),
      },
      options.retry,
    );
    const result = await postStudio<{
      setId?: string;
      title?: string;
      cards?: Card[];
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>(
      "/api/learning/flashcards/generate",
      request.body,
      { signal: run.signal },
    );
    // Yeniden denenen, zaman sınırına takılan ya da bırakılan isteğin cevabı ekranı değiştirmez.
    if (!wait.isCurrent(run)) return;
    if ("paywall" in result) {
      wait.finish();
      setPaywall(true);
      setPhase("entry");
      return;
    }
    if (!result.ok) {
      const code = result.code ?? result.error;
      request.fail(code);
      wait.fail(studioFailureMessage(code, "kart"), code, result.refunded);
      return;
    }
    if (!result.data?.setId || !Array.isArray(result.data.cards) || result.data.cards.length !== count) {
      wait.fail(studioFailureMessage("incomplete_response", "kart"));
      return;
    }
    request.finish();
    wait.finish();
    setSetId(result.data.setId);
    setReopened(false);
    setTitle(result.data.title ?? topic);
    setNotice(sourceNotice(result.data.source));
    setCards(result.data.cards);
    setIndex(0);
    setFlipped(false);
    setKnown(0);
    setAgain(0);
    setPhase("play");
  }

  function mark(knew: boolean) {
    if (knew) setKnown((n) => n + 1);
    else setAgain((n) => n + 1);
    if (index + 1 >= cards.length) {
      setPhase("results");
      return;
    }
    setIndex((n) => n + 1);
    setFlipped(false);
  }

  return (
    <StudioFrame tool="flash" kicker="Kartlar">
      {phase === "entry" ? (
        <StudioEntry
          tool="flash"
          title="Kartlar"
          placeholder={sourceDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Türev kuralları"}
          submitLabel="Desteyi aç"
          creditCost={creditCost}
          initialTopic={conversation ? conversation.topic : initialTopic}
          suggestions={documentSuggestions(sourceDocument)}
          setup={
            <StudioSetup>
              {conversation ? (
                <StudioConversationLine conversation={conversation} resetHref="/studio/flashcard" />
              ) : (
                <StudioSourcePicker
                  idPrefix="flash"
                  documents={documents}
                  mode={sourceMode}
                  onModeChange={setSourceMode}
                  documentId={documentId}
                  onDocumentChange={setDocumentId}
                />
              )}
              <StudioChoices label="Kaç kart?" options={CARD_COUNTS} value={count} onChange={setCount} />
            </StudioSetup>
          }
          onSubmit={(next) => void start(next)}
        />
      ) : null}

      {phase === "loading" ? (
        <StudioWaiting
          feature="flashcards"
          title="Desten kuruluyor"
          lead={`${count} kart${conversation ? " görüşmenden" : sourceDocument ? " belgenden" : ""} yazılıyor; hazır olunca kendiliğinden açılır.`}
          topic={topic}
          documentMode={Boolean(sourceDocument)}
          state={wait.state}
          onRetry={() => void start(topic, { retry: true })}
          onBack={() => {
            wait.cancel();
            setPhase("entry");
          }}
        />
      ) : null}

      {phase === "play" && card ? (
        <>
          <StudioProgress index={index} total={cards.length} />
          {reopened ? <StudioReopenedBadge /> : null}
          <p className="ls-credit" style={{ marginBottom: "0.85rem" }}>
            {title}
          </p>
          {notice && index === 0 ? <p className="ls-source-notice">{notice}</p> : null}
          <button
            type="button"
            className="ls-flash-scene"
            onClick={() => setFlipped((v) => !v)}
            aria-expanded={flipped}
            aria-label={flipped ? "Kartı soruya çevir" : "Kartı cevaba çevir"}
          >
            <div className={cn("ls-flash-inner", flipped && "is-flipped")}>
              <div className="ls-flash-face">
                <span className="ls-flash-kicker">Soru</span>
                <p className="ls-flash-text break-words [overflow-wrap:anywhere]">
                  <RichBody text={card.front} inline />
                </p>
                <span className="ls-credit">Çevirmek için dokun</span>
              </div>
              <div className="ls-flash-face ls-flash-face--back">
                <span className="ls-flash-kicker">Cevap</span>
                <p className="ls-flash-text break-words [overflow-wrap:anywhere]">
                  <RichBody text={card.back} inline />
                </p>
                <span className="ls-credit">Kartı değerlendirebilirsin</span>
              </div>
            </div>
          </button>
          {flipped ? (
            <ReviewGradeButtons
              state={defaultSm2()}
              onGrade={(quality) => mark(quality >= 4)}
            />
          ) : (
            <p className="ls-credit">Cevabı görünce ne kadar hatırladığını işaretle.</p>
          )}
        </>
      ) : null}

      {phase === "results" ? (
        <StudioResults
          tool="flash"
          topic={topic}
          scoreLabel={`${index + 1} / ${cards.length}`}
          title="Deste kapandı."
          lead={`Öğrenildi: ${known} · Tekrar edilecek: ${again}`}
          onAgain={() => {
            setIndex(0);
            setFlipped(false);
            setKnown(0);
            setAgain(0);
            setReopened(true);
            setPhase("play");
          }}
          onNew={() => setPhase("entry")}
          regenerate={{ label: studioRegenerateLabel("flashcards", "Yeni Kartlarla Üret"), onClick: () => void start(topic, { regenerate: true }) }}
          previousSets={pastSets
            .filter((row) => row.id !== setId)
            .map((row, i) => ({
              id: row.id,
              label: reopenLabel(`${i + 1}. deste · ${row.title} · ${row.cards.length} kart`),
              onOpen: () => {
                setSetId(row.id);
                setTitle(row.title);
                setCards(row.cards);
                setIndex(0);
                setFlipped(false);
                setKnown(0);
                setAgain(0);
                setReopened(true);
                setPhase("play");
              },
            }))}
        />
      ) : null}

      <StudioPaywall
        open={paywall}
        onOpenChange={setPaywall}
        returnPath="/studio/flashcard"
      />
      {(phase === "play" || phase === "results") && cards.length ? (
        <OfflineSave entry={{ kind: "cards", title: title || "Çalışma kartları", cards }} />
      ) : null}
    </StudioFrame>
  );
}
