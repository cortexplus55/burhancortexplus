"use client";

import { useState } from "react";
import { useDeckRequest } from "./use-deck-request";
import { studioTopicsForRequest } from "@/lib/learning/studio-topics";
import { Check, X } from "lucide-react";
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
import { feedback } from "@/lib/feedback/feedback";
import {
  autoStartReady,
  documentSuggestions,
  sourceNotice,
  StudioChoices,
  StudioSetup,
  StudioSourcePicker,
  type StudioDocument,
  type StudioSourceMode,
  useStudioAutoStart,
} from "@/components/learning/studio/studio-setup";
import { cn } from "@/lib/utils";
import { useTrueFalseKeys } from "@/components/learning/true-false-focus-card";
import { trueFalseExplanationForDisplay } from "@/lib/learning/true-false-quality";
import { TrueFalseTruthLine } from "@/components/learning/true-false-truth-line";

type Item = { id: string; text: string; correct: boolean; explanation: string; correctedStatement?: string };

const ITEM_COUNTS = [
  { value: 8, label: "8 önerme" },
  { value: 12, label: "12 önerme" },
  { value: 16, label: "16 önerme" },
] as const;

export function TrueFalseStudio({
  userId,
  creditCost,
  initialTopic = "",
  initialTopics = [],
  documents = [],
  initialDocumentId = null,
  autoStart = false,
}: {
  userId?: string;
  creditCost: number | null;
  initialTopic?: string;
  /** Birden çok konu (10 Aralık 2026): `?topics=` ile açılınca liste; konu kutusu değişmediyse uca gider. */
  initialTopics?: string[];
  documents?: StudioDocument[];
  initialDocumentId?: string | null;
  /** `?baslat=1`: "Ne hakkında olsun?" akışından konu ve belgeyle bir kez kendiliğinden başlar. */
  autoStart?: boolean;
}) {
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(initialDocumentId ? "document" : "topic");
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId ?? documents[0]?.id ?? null);
  const [count, setCount] = useState<number>(8);
  const [notice, setNotice] = useState<string | null>(null);
  const sourceDocument = sourceMode === "document" ? documents.find((doc) => doc.id === documentId) ?? null : null;
  const [phase, setPhase] = useState<"entry" | "loading" | "play" | "reveal" | "results">(
    "entry",
  );
  const [topic, setTopic] = useState(initialTopic);
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  /** Kaçırılan önermeler (30 Ekim 2026, canlı tur): sonuç yalnız sayı söylüyordu, hangisinin kaçtığını değil. */
  const [missed, setMissed] = useState<Item[]>([]);
  const [paywall, setPaywall] = useState(false);
  // Merkezi Kredi kural D (3 Aralık 2026): bu setin kimliği, oturumun eski setleri ve "Açıldı · 0 Kredi".
  const [setId, setSetId] = useState<string | null>(null);
  const [pastSets, setPastSets] = useState<{ id: string; topic: string; items: Item[] }[]>([]);
  const [reopened, setReopened] = useState(false);
  const wait = useStudioWait();
  const prepareRequest = useDeckRequest(userId, "tf");

  const item = items[index];

  // `?baslat=1` (10 Aralık 2026, "Ne hakkında olsun?" akışı): konu ve belgeyle bir kez kendiliğinden başlar.
  useStudioAutoStart(
    autoStart,
    initialTopic,
    autoStartReady({ conversation: false, sourceMode, hasDocument: Boolean(sourceDocument), topic: initialTopic }),
    (next) => void start(next),
  );

  const withTopics = (text: string) => {
    const topics = studioTopicsForRequest(text, initialTopic, initialTopics);
    return topics ? { topics } : {};
  };

  async function start(topic: string, options: { regenerate?: boolean; retry?: boolean } = {}) {
    if (wait.running() && !wait.state?.slow) return;
    if (sourceMode === "document" && !sourceDocument) {
      toast.error(documentId ? "Belgen hâlâ hazırlanıyor; biter bitmez başlatabilirsin." : "Önce bir belge seç ya da yükle.");
      return;
    }
    // "Yeni Önermelerle Üret": önceki setlerin kimlikleri sunucuya gider (önermeler orada okunur); eski set silinmez.
    const kept =
      options.regenerate && setId && items.length ? [{ id: setId, topic, items }, ...pastSets.filter((row) => row.id !== setId)] : pastSets;
    if (options.regenerate) setPastSets(kept);
    const previousSetIds = options.regenerate ? kept.filter((row) => row.topic === topic).map((row) => row.id).slice(0, 10) : [];
    setTopic(topic);
    setPhase("loading");
    const run = wait.begin();
    const request = prepareRequest(
      {
        topic,
        count,
        ...withTopics(topic),
        ...(sourceDocument ? { documentId: sourceDocument.id } : {}),
        ...(previousSetIds.length ? { previousSetIds } : {}),
      },
      options.retry,
    );
    const result = await postStudio<{
      quizId?: string | null;
      items?: Item[];
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>(
      "/api/learning/true-false/generate",
      request.body,
      { signal: run.signal },
    );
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
      wait.fail(studioFailureMessage(code, "önerme"), code, result.refunded);
      return;
    }
    if (!result.data?.quizId || !Array.isArray(result.data.items) || result.data.items.length !== count) {
      wait.fail(studioFailureMessage("incomplete_response", "önerme"));
      return;
    }
    request.finish();
    wait.finish();
    setSetId(result.data.quizId);
    setReopened(false);
    setNotice(sourceNotice(result.data.source));
    setItems(result.data.items);
    setIndex(0);
    setPicked(null);
    setScore(0);
    setMissed([]);
    setPhase("play");
  }

  function choose(value: boolean) {
    if (phase !== "play" || !item) return;
    setPicked(value);
    const ok = value === item.correct;
    if (ok) setScore((n) => n + 1);
    else setMissed((list) => [...list, item]);
    feedback(ok ? "correct" : "wrong");
    setPhase("reveal");
  }

  function next() {
    if (index + 1 >= items.length) {
      setPhase("results");
      return;
    }
    setIndex((n) => n + 1);
    setPicked(null);
    setPhase("play");
  }

  // ← / D Doğru, → / Y Yanlış; cevaptan sonra Enter sonraki iddia (28 Ekim 2026).
  useTrueFalseKeys({ active: phase === "play" || phase === "reveal", revealed: phase === "reveal", onPick: choose, onNext: next });

  return (
    <StudioFrame tool="tf" screen={phase === "entry" ? 79 : 97} kicker="Doğru / Yanlış">
      {phase === "entry" ? (
        <StudioEntry
          tool="tf"
          title="Doğru / Yanlış"
          placeholder={sourceDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Fotosentez"}
          submitLabel="Turu başlat"
          creditCost={creditCost}
          initialTopic={initialTopic}
          suggestions={documentSuggestions(sourceDocument)}
          setup={
            <StudioSetup>
              <StudioSourcePicker
                idPrefix="tf"
                documents={documents}
                mode={sourceMode}
                onModeChange={setSourceMode}
                documentId={documentId}
                onDocumentChange={setDocumentId}
              />
              <StudioChoices label="Kaç önerme?" options={ITEM_COUNTS} value={count} onChange={setCount} />
            </StudioSetup>
          }
          onSubmit={(next) => void start(next)}
        />
      ) : null}

      {phase === "loading" ? (
        <StudioWaiting
          feature="true_false"
          title="Önermeler hazırlanıyor"
          lead={`${count} önerme yazılıyor; hazır olunca kendiliğinden açılır.`}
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

      {(phase === "play" || phase === "reveal") && item ? (
        <>
          <StudioProgress index={index} total={items.length} />
          {reopened ? <StudioReopenedBadge /> : null}
          {notice && index === 0 ? <p className="ls-source-notice">{notice}</p> : null}
          <span className="v2-gem v2-gem-1 st-claim" aria-hidden />
          <h2 className="ls-question">
            <RichBody text={item.text} inline />
          </h2>
          <div className="ls-tf-grid">
            <button
              type="button"
              disabled={phase === "reveal"}
              className={cn(
                "ls-tf-card ls-tf-card--yes",
                picked === true && "is-selected",
                phase === "reveal" && item.correct && "is-correct",
                phase === "reveal" && picked === true && !item.correct && "is-wrong",
              )}
              onClick={() => choose(true)}
            >
              <Check className="h-7 w-7" aria-hidden />
              Doğru
            </button>
            <button
              type="button"
              disabled={phase === "reveal"}
              className={cn(
                "ls-tf-card ls-tf-card--no",
                picked === false && "is-selected",
                phase === "reveal" && !item.correct && "is-correct",
                phase === "reveal" && picked === false && item.correct && "is-wrong",
              )}
              onClick={() => choose(false)}
            >
              <X className="h-7 w-7" aria-hidden />
              Yanlış
            </button>
          </div>
          {phase === "reveal" ? (
            <>
              {/* Yanlış cevapta önermenin gerçek değeri açıklamanın hemen üstünde; doğru hâl "✏️ Doğru ifade: …" ile başlar. */}
              {picked !== item.correct ? <TrueFalseTruthLine truth={item.correct} /> : null}
              <p className="ls-explain">
                <RichBody text={trueFalseExplanationForDisplay(item)} inline />
              </p>
              <div className="ls-actions">
                <button type="button" className="ls-cta" onClick={next}>
                  {index + 1 >= items.length ? "Sonucu gör" : "Sonraki iddia"}
                </button>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {phase === "results" ? (
        <StudioResults
          tool="tf"
          topic={topic}
          scoreLabel={`${score}/${items.length}`}
          title={score >= items.length - 1 ? "Keskin bakış." : "Tur kapandı."}
          lead={missed.length ? `${score} doğru. Kaçırdıklarını oku, sonra ikinci tura çık.` : `${score} doğru. Hepsini bildin.`}
          onAgain={() => {
            setIndex(0);
            setPicked(null);
            setScore(0);
            setMissed([]);
            setReopened(true);
            setPhase("play");
          }}
          onNew={() => setPhase("entry")}
          regenerate={{ label: studioRegenerateLabel("true_false", "Yeni Önermelerle Üret"), onClick: () => void start(topic, { regenerate: true }) }}
          previousSets={pastSets
            .filter((row) => row.id !== setId)
            .map((row, i) => ({
              id: row.id,
              label: reopenLabel(`${i + 1}. set · ${row.topic} · ${row.items.length} önerme`),
              onOpen: () => {
                setSetId(row.id);
                setTopic(row.topic);
                setItems(row.items);
                setIndex(0);
                setPicked(null);
                setScore(0);
                setMissed([]);
                setReopened(true);
                setPhase("play");
              },
            }))}
        >
          {missed.length ? (
            <ul className="ls-missed" aria-label="Kaçırdığın önermeler">
              {missed.map((entry, i) => (
                <li key={`${i}-${entry.text}`}>
                  <p className="ls-missed-claim">
                    <RichBody text={entry.text} inline />
                  </p>
                  {/* Kaçırılan önermenin gerçek değeri açıklamanın hemen üstünde (eski etiket "Doğru/Yanlış" öğrencinin cevabı sanılıyordu). */}
                  <TrueFalseTruthLine truth={entry.correct} />
                  <p className="ls-missed-why">
                    <RichBody text={trueFalseExplanationForDisplay(entry)} inline />
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </StudioResults>
      ) : null}

      <StudioPaywall
        open={paywall}
        onOpenChange={setPaywall}
        returnPath="/studio/dogru-yanlis"
      />
    </StudioFrame>
  );
}
