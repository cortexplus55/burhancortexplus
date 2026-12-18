"use client";

import Link from "next/link";
import { studioTopicsForRequest } from "@/lib/learning/studio-topics";
import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  postStudio,
  StudioEntry,
  StudioFrame,
  StudioPaywall,
  StudioPreviousSets,
  StudioProgress,
  StudioReopenedBadge,
} from "@/components/learning/studio/studio-shared";
import { reopenLabel, studioRegenerateLabel } from "@/lib/learning/regenerate-copy";
import { StudioWaiting, studioFailureMessage, useStudioWait } from "@/components/learning/studio/studio-waiting";
import { RichBody } from "@/components/parity/lesson-rich-text";

/** 20 soruluk test sunucuda 60-90 sn sürebiliyor: kesin durdurma 3 dk'da (uyarı yine 45 sn'de). */
const QUIZ_TIMEOUT_MS = 180_000;
import { feedback } from "@/lib/feedback/feedback";
import { markProgressStale } from "@/lib/learning/progress-freshness";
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
import { answerOptionState } from "@/lib/learning/answer-option";
import { AnswerOptionStatus } from "@/components/learning/answer-option-status";
import { useUiScopeOnPage } from "@/lib/ui-v2/use-in-scope";

type Question = {
  id: string;
  text: string;
  options: string[];
  correct: string;
  explanation?: string | null;
};

const LETTERS = ["A", "B", "C", "D", "E"];
const DIFFICULTIES = [
  { id: "easy", label: "Kolay" },
  { id: "medium", label: "Orta" },
  { id: "hard", label: "Zor" },
  { id: "mixed", label: "Karışık" },
] as const;

type DiffId = (typeof DIFFICULTIES)[number]["id"];

/** 19 Ekim 2026: 20'ye kadar (önce 4 / 6 / 8 / 10). */
const QUESTION_COUNTS = [
  { value: 5, label: "5 soru" },
  { value: 10, label: "10 soru" },
  { value: 15, label: "15 soru" },
  { value: 20, label: "20 soru" },
] as const;

export type QuizDocumentOption = StudioDocument;

/** Ekrandaki cevaplardan doğru / yanlış / boş; üçünün toplamı soru sayısı. */
export function localQuizStats(
  questions: readonly Pick<Question, "id" | "correct">[],
  answers: Record<string, string>,
): { correct: number; incorrect: number; blank: number } {
  let correct = 0;
  let incorrect = 0;
  let blank = 0;
  for (const q of questions) {
    const picked = answers[q.id];
    if (picked == null || picked === "") blank += 1;
    else if (picked === q.correct) correct += 1;
    else incorrect += 1;
  }
  return { correct, incorrect, blank };
}

export function QuizStudio({
  creditCost,
  initialTopic = "",
  initialTopics = [],
  documents = [],
  initialDocumentId = null,
  conversation = null,
  autoStart = false,
}: {
  creditCost: number | null;
  initialTopic?: string;
  /** Birden çok konu (10 Aralık 2026): `?topics=` ile açılınca liste; konu kutusu değişmediyse uca gider. */
  initialTopics?: string[];
  /** Hazır (parse edilmiş) belgeler — "Belgem" kaynağı için. */
  documents?: QuizDocumentOption[];
  initialDocumentId?: string | null;
  /** Sesli görüşme sonu kısayolu (4 Aralık 2026): sorular bu sohbetin metninden. */
  conversation?: StudioConversationSource | null;
  /** `?baslat=1`: sohbet kaynağıyla açılınca üretim kendiliğinden bir kez başlar. */
  autoStart?: boolean;
}) {
  // P10 (ui.v2.sik): ekran okuyucu durumu yalnız bayrak açıkken (kapalıyken DOM aynı).
  const sik = useUiScopeOnPage("sik");
  const [phase, setPhase] = useState<
    "entry" | "loading" | "play" | "reveal" | "results"
  >("entry");
  const [topic, setTopic] = useState(initialTopic);
  const [title, setTitle] = useState("");
  const [quizId, setQuizId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [score, setScore] = useState(0);
  const [incorrect, setIncorrect] = useState(0);
  const [blank, setBlank] = useState(0);
  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [count, setCount] = useState<number>(10);
  const [notice, setNotice] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<DiffId>("medium");
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(
    initialDocumentId ? "document" : "topic",
  );
  const [documentId, setDocumentId] = useState<string | null>(
    initialDocumentId ?? documents[0]?.id ?? null,
  );
  const [mistakesRecorded, setMistakesRecorded] = useState(0);
  const [paywall, setPaywall] = useState(false);
  const [grading, setGrading] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // Merkezi Kredi kural D (3 Aralık 2026): oturumun eski setleri (0 Kredi) ve "Açıldı · 0 Kredi" rozeti.
  const [pastSets, setPastSets] = useState<{ id: string; title: string; questions: Question[] }[]>([]);
  const [reopened, setReopened] = useState(false);
  const wait = useStudioWait({ timeoutMs: QUIZ_TIMEOUT_MS });

  const question = questions[index];
  const activeDocument =
    !conversation && sourceMode === "document"
      ? documents.find((d) => d.id === documentId) ?? null
      : null;

  // `?baslat=1`: sesli görüşme kısayolu ya da "Ne hakkında olsun?" akışı; üretim bir kez kendiliğinden başlar.
  const autoTopic = conversation ? conversation.topic : initialTopic;
  useStudioAutoStart(
    autoStart,
    autoTopic,
    autoStartReady({ conversation: Boolean(conversation), sourceMode, hasDocument: Boolean(activeDocument), topic: autoTopic }),
    (next) => void start(next),
  );

  const withTopics = (text: string) => {
    const topics = studioTopicsForRequest(text, initialTopic, initialTopics);
    return topics ? { topics } : {};
  };

  async function start(nextTopic: string, options: { regenerate?: boolean } = {}) {
    if (!conversation && sourceMode === "document" && !activeDocument) {
      toast.error(documentId ? "Belgen hâlâ hazırlanıyor; biter bitmez başlatabilirsin." : "Önce bir belge seç ya da yükle.");
      return;
    }
    // "Yeni Sorularla Üret": önceki setlerin kimlikleri sunucuya gider (kökler orada okunur); eski set silinmez.
    const kept =
      options.regenerate && quizId && questions.length
        ? [{ id: quizId, title, questions }, ...pastSets.filter((row) => row.id !== quizId)]
        : pastSets;
    if (options.regenerate) setPastSets(kept);
    const previousSetIds = options.regenerate ? kept.filter((row) => row.title === title).map((row) => row.id).slice(0, 10) : [];
    setTopic(nextTopic);
    setPhase("loading");
    const run = wait.begin();
    const result = await postStudio<{
      quizId?: string;
      title?: string;
      questions?: Question[];
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>(
      "/api/learning/quiz/generate",
      {
        topic: nextTopic,
        count,
        difficulty,
        ...withTopics(nextTopic),
        ...(conversation ? { conversationId: conversation.id } : activeDocument ? { documentId: activeDocument.id } : {}),
        ...(previousSetIds.length ? { previousSetIds } : {}),
      },
      { signal: run.signal },
    );
    if (!wait.isCurrent(run)) return;
    if ("paywall" in result) {
      wait.finish();
      setPaywall(true);
      setPhase("entry");
      return;
    }
    if (!result.ok || !result.data.questions?.length) {
      wait.fail(studioFailureMessage(result.ok ? null : result.error));
      return;
    }
    wait.finish();
    setReopened(false);
    setTitle(result.data.title ?? nextTopic);
    setNotice(sourceNotice(result.data.source));
    setQuizId(result.data.quizId ?? null);
    setQuestions(result.data.questions);
    setIndex(0);
    setPicked(null);
    setAnswers({});
    setScore(0);
    setIncorrect(0);
    setBlank(0);
    setWeakTopics([]);
    setMistakesRecorded(0);
    setPhase("play");
  }

  function choose(option: string) {
    if (phase !== "play" || !question) return;
    setPicked(option);
    setAnswers((prev) => ({ ...prev, [question.id]: option }));
    const ok = option === question.correct;
    if (ok) setScore((n) => n + 1);
    feedback(ok ? "correct" : "wrong");
    setPhase("reveal");
  }

  /** Sunucu notlamazsa sayılar ekrandaki cevaplardan: doğru, yanlış ve boş toplamı soru sayısıdır. */
  function applyLocalStats() {
    const local = localQuizStats(questions, answers);
    setScore(local.correct);
    setIncorrect(local.incorrect);
    setBlank(local.blank);
  }

  async function finish() {
    setGrading(true);
    setSaveFailed(false);
    try {
      if (quizId) {
        const res = await fetch("/api/learning/quiz/grade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            quizId,
            topic,
            answers: Object.entries(answers).map(([questionId, selected]) => ({
              questionId,
              selected,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            score: number;
            correct: number;
            incorrect: number;
            blank: number;
            weakTopics?: string[];
            mistakesRecorded?: number;
          };
          setScore(data.correct);
          setIncorrect(data.incorrect);
          setBlank(data.blank);
          setWeakTopics(data.weakTopics ?? []);
          setMistakesRecorded(data.mistakesRecorded ?? 0);
          markProgressStale(null);
        } else {
          applyLocalStats();
          setSaveFailed(true);
        }
      } else {
        applyLocalStats();
      }
    } catch {
      // Ağ kopması: sonuç yine doğru sayılarla gösterilir, kaydedilmediği söylenir.
      applyLocalStats();
      setSaveFailed(true);
    } finally {
      setGrading(false);
      setPhase("results");
    }
  }

  function next() {
    if (index + 1 >= questions.length) {
      void finish();
      return;
    }
    setIndex((n) => n + 1);
    setPicked(null);
    setPhase("play");
  }

  /** Aynı seti yeniden aç: istek yok, kredi yok ("Açıldı · 0 Kredi"). */
  function resetPlay() {
    setIndex(0);
    setPicked(null);
    setAnswers({});
    setScore(0);
    setReopened(true);
    setPhase("play");
  }

  /** "Önceki setler"den bir set: bellekteki sorularla, 0 Kredi. Notlama o setin kimliğiyle. */
  function openPastSet(set: { id: string; title: string; questions: Question[] }) {
    setQuizId(set.id);
    setTitle(set.title);
    setQuestions(set.questions);
    resetPlay();
  }

  return (
    <StudioFrame tool="quiz" kicker="Konu testi">
      {phase === "entry" ? (
        <StudioEntry
          tool="quiz"
          title="Konu testi"
          placeholder={activeDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Fonksiyonlar"}
          submitLabel={activeDocument ? "Belgeden testi başlat" : "Testi başlat"}
          creditCost={creditCost}
          initialTopic={conversation ? conversation.topic : initialTopic}
          suggestions={documentSuggestions(activeDocument)}
          setup={
            <StudioSetup>
              {conversation ? (
                <StudioConversationLine conversation={conversation} resetHref="/studio/quiz" />
              ) : (
                <StudioSourcePicker
                  idPrefix="quiz"
                  documents={documents}
                  mode={sourceMode}
                  onModeChange={setSourceMode}
                  documentId={documentId}
                  onDocumentChange={setDocumentId}
                />
              )}
              <StudioChoices label="Kaç soru?" options={QUESTION_COUNTS} value={count} onChange={setCount} />
              <StudioChoices
                label="Zorluk"
                options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.label }))}
                value={difficulty}
                onChange={setDifficulty}
              />
            </StudioSetup>
          }
          onSubmit={(nextTopic) => void start(nextTopic)}
        />
      ) : null}

      {phase === "loading" ? (
        <StudioWaiting
          feature="quiz"
          title="Sorular hazırlanıyor"
          lead={`${count} soru${conversation ? " görüşmenden" : activeDocument ? " belgenden" : ""} yazılıyor; hazır olunca kendiliğinden açılır.`}
          topic={topic}
          documentMode={Boolean(activeDocument)}
          state={wait.state}
          onRetry={() => void start(topic)}
          onBack={() => {
            wait.cancel();
            setPhase("entry");
          }}
        />
      ) : null}

      {(phase === "play" || phase === "reveal") && question ? (
        <>
          <StudioProgress index={index} total={questions.length} />
          {reopened ? <StudioReopenedBadge /> : null}
          <p className="ls-credit" style={{ marginBottom: "0.75rem" }}>
            {title}
          </p>
          {notice && index === 0 ? <p className="ls-source-notice">{notice}</p> : null}
          <div className="ls-stage ls-stage--quiz">
            <h2 className="ls-question">
              <RichBody text={question.text} inline />
            </h2>
            <div className="ls-options">
              {question.options.map((option, i) => {
                const selected = picked === option;
                const correct = option === question.correct;
                const optionState = answerOptionState({ revealed: phase === "reveal", selected, correct });
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={phase === "reveal"}
                    className={cn(
                      "ls-option",
                      selected && phase === "play" && "is-selected",
                      phase === "reveal" && correct && "is-correct",
                      phase === "reveal" && selected && !correct && "is-wrong",
                    )}
                    onClick={() => choose(option)}
                    // P10 (ui.v2.sik): ortak şık kancası.
                    data-cx-option={answerOptionState({ revealed: phase === "reveal", selected, correct })}
                  >
                    <span className="ls-letter" data-cx-letter="">
                      {/* P10 (ui.v2.sik): bayrak açıkken durum rozette (✓ ✕); kapalıyken harf. */}
                      {sik && optionState === "right" ? (
                        <Check className="h-4 w-4" aria-hidden />
                      ) : sik && optionState === "wrong" ? (
                        <X className="h-4 w-4" aria-hidden />
                      ) : (
                        (LETTERS[i] ?? i + 1)
                      )}
                    </span>
                    <AnswerOptionStatus state={optionState} on={sik} />
                    <span>
                      <RichBody text={option} inline />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {phase === "reveal" ? (
            <div className="ls-actions space-y-2">
              {picked !== question.correct ? (
                <p className="text-sm text-red-300" role="status">
                  Yanlış. Doğru: <RichBody text={question.correct} inline />
                </p>
              ) : (
                <p className="text-sm text-emerald-300" role="status">
                  Doğru.
                </p>
              )}
              {question.explanation ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--cs-muted)]">
                    Neden?
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--cs-text)]">
                    <RichBody text={question.explanation} inline />
                  </p>
                </div>
              ) : null}
              <button
                type="button"
                className="ls-cta"
                onClick={next}
                disabled={grading}
              >
                {index + 1 >= questions.length
                  ? grading
                    ? "Kaydediliyor…"
                    : "Sonucu gör"
                  : "Sonraki soru"}
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {phase === "results" ? (
        <div className="ls-results space-y-4">
          <p className="text-3xl font-semibold text-[var(--cs-text)]">
            %{questions.length ? Math.round((score / questions.length) * 100) : 0}
          </p>
          <p className="text-sm text-[var(--cs-muted)]">
            Doğru {score} · Yanlış {incorrect} · Boş {blank}
          </p>
          {saveFailed ? (
            <p className="text-xs text-amber-200/90" role="status">
              Sonuç kaydedilemedi; puanın bu cihazdaki cevaplarından hesaplandı.
            </p>
          ) : null}
          {weakTopics.length ? (
            <p className="text-sm text-[var(--cs-muted)]">
              Zayıf konular: {weakTopics.join(", ")}
            </p>
          ) : null}
          {mistakesRecorded > 0 ? (
            <p className="text-sm text-[var(--cs-muted)]">
              {mistakesRecorded} yanlış Yanlışlar Defteri&apos;ne yazıldı — üst
              üste iki doğru yapınca defterden çıkar.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {incorrect > 0 ? (
              <Link
                href="/yanlislarim"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--ls-accent,#5b6cff)] px-5 py-2.5 text-sm font-bold text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ls-accent,#5b6cff)]"
              >
                Yanlışlarımı tekrar et
              </Link>
            ) : (
              <Link
                href="/araclar"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--ls-accent,#5b6cff)] px-5 py-2.5 text-sm font-bold text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ls-accent,#5b6cff)]"
              >
                Çalışmaya devam et
              </Link>
            )}
            <button
              type="button"
              className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-[var(--cs-text)]"
              onClick={resetPlay}
            >
              {reopenLabel("Tekrar çöz")}
            </button>
            <button
              type="button"
              className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-[var(--cs-text)]"
              data-testid="studio-regenerate"
              onClick={() => void start(topic, { regenerate: true })}
            >
              {studioRegenerateLabel("quiz")}
            </button>
            <button
              type="button"
              className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-[var(--cs-muted)]"
              onClick={() => setPhase("entry")}
            >
              Yeni quiz
            </button>
          </div>
          {pastSets.filter((row) => row.id !== quizId).length ? (
            <StudioPreviousSets
              sets={pastSets
                .filter((row) => row.id !== quizId)
                .map((row, i) => ({
                  id: row.id,
                  label: reopenLabel(`${i + 1}. set · ${row.title} · ${row.questions.length} soru`),
                  onOpen: () => openPastSet(row),
                }))}
            />
          ) : null}
        </div>
      ) : null}

      <StudioPaywall
        open={paywall}
        onOpenChange={setPaywall}
        returnPath="/studio/quiz"
      />
    </StudioFrame>
  );
}
