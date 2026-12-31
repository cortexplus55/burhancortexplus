"use client";

import { useExamDevice } from "@/components/parity/exam-device";
import { useEffect, useRef, useState } from "react";
import { studioTopicsForRequest } from "@/lib/learning/studio-topics";
import { toast } from "sonner";
import {
  postStudio,
  StudioEntry,
  StudioFrame,
  StudioLoading,
  StudioPaywall,
  StudioProgress,
  StudioResults,
} from "@/components/learning/studio/studio-shared";
import { studioRegenerateLabel } from "@/lib/learning/regenerate-copy";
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
import { RichBody } from "@/components/parity/lesson-rich-text";
import { cn } from "@/lib/utils";
import { markProgressStale } from "@/lib/learning/progress-freshness";

/**
 * 19 Ekim 2026: soru sayısı seçilir (önce hep 8) ve öteki araçlar gibi belgeden yazılır (önce
 * "hazırlığının sayfasını aç" diyordu).
 */
const QUESTION_COUNTS = [
  { value: 5, label: "5 soru" },
  { value: 10, label: "10 soru" },
  { value: 15, label: "15 soru" },
  { value: 20, label: "20 soru" },
] as const;

type Question = { id: string; text: string; options: string[]; points?: number; question_type?: string };

const isOpen = (q: Question) => q.question_type === "open" || q.question_type === "short_answer" || !q.options.length;

const LETTERS = ["A", "B", "C", "D", "E"];

export function WrittenStudio({
  creditCost,
  initialTopic = "",
  initialTopics = [],
  documents = [],
  initialDocumentId = null,
  autoStart = false,
}: {
  creditCost: number | null;
  initialTopic?: string;
  documents?: StudioDocument[];
  initialDocumentId?: string | null;
  /** Birden çok konu (10 Aralık 2026): `?topics=` ile açılınca liste; konu kutusu değişmediyse uca gider. */
  initialTopics?: string[];
  /** `?baslat=1`: "Ne hakkında olsun?" akışından konu ve belgeyle bir kez kendiliğinden başlar. */
  autoStart?: boolean;
}) {
  const device = useExamDevice();
  const [phase, setPhase] = useState<"entry" | "loading" | "play" | "grading" | "results">(
    "entry",
  );
  const [topic, setTopic] = useState(initialTopic);
  const [examId, setExamId] = useState<string | null>(null);
  const [prepId, setPrepId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const pendingSubmission = useRef<{ id: string; answers: Record<string, string>; cursor: number } | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState("");
  const [paywall, setPaywall] = useState(false);
  const [count, setCount] = useState<number>(10);
  const [notice, setNotice] = useState<string | null>(null);
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(initialDocumentId ? "document" : "topic");
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId ?? documents[0]?.id ?? null);

  const question = questions[index];
  const activeDocument = sourceMode === "document" ? documents.find((d) => d.id === documentId) ?? null : null;

  // `?baslat=1` (10 Aralık 2026, "Ne hakkında olsun?" akışı): konu ve belgeyle bir kez kendiliğinden başlar.
  useStudioAutoStart(
    autoStart,
    initialTopic,
    autoStartReady({ conversation: false, sourceMode, hasDocument: Boolean(activeDocument), topic: initialTopic }),
    (next) => void start(next),
  );

  const withTopics = (text: string) => {
    const list = studioTopicsForRequest(text, initialTopic, initialTopics);
    return list ? { topics: list } : {};
  };

  async function start(topic: string, options: { regenerate?: boolean } = {}) {
    if (sourceMode === "document" && !activeDocument) {
      toast.error(documentId ? "Belgen hâlâ hazırlanıyor; biter bitmez başlatabilirsin." : "Önce bir belge seç ya da yükle.");
      return;
    }
    // "Yeni Sorularla Üret" (3 Aralık 2026, kural D): aynı hazırlıkta yeni kâğıt; sunucu önceki kâğıtların köklerini
    // okur (`loadPreviousMockQuestions`) ve kalıplarını tekrar etmez. Önceki kâğıt silinmez, incelemesi açık kalır.
    const reusePrep = options.regenerate && prepId ? { prepId } : {};
    setPhase("loading");
    const result = await postStudio<{
      examId?: string;
      prepId?: string;
      title?: string;
      questions?: Question[];
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>("/api/learning/exam/generate", {
      topic,
      questionCount: count,
      durationMinutes: 0,
      ...withTopics(topic),
      difficulty: "medium",
      ...(activeDocument ? { documentId: activeDocument.id } : {}),
      ...reusePrep,
    });
    if ("paywall" in result) {
      setPaywall(true);
      setPhase("entry");
      return;
    }
    if (!result.ok || !result.data.questions?.length || !result.data.examId) {
      toast.error(
        !result.ok && result.error === "document_not_ready"
          ? "Belge henüz hazır değil ya da içi boş. Kredin düşmedi."
          : result.ok
            ? "Yeniden dene."
            : result.error,
      );
      setPhase("entry");
      return;
    }
    const active = result.data.questions
      .filter((row) => row.question_type !== "multi_mcq")
      .map((row) => row.question_type === "true_false" && !row.options.length ? { ...row, options: ["Doğru", "Yanlış"] } : row);
    if (!active.length) {
      toast.error("Bu denemede geçerli soru kalmadı.");
      setPhase("entry");
      return;
    }
    const excluded = result.data.questions.length - active.length;
    setTopic(topic);
    setNotice(excluded ? `Tek doğru cevabı doğrulanamayan ${excluded} soru çıkarıldı.` : sourceNotice(result.data.source));
    setExamId(result.data.examId);
    setPrepId(result.data.prepId ?? null);
    setTitle(result.data.title ?? topic);
    setQuestions(active);
    setIndex(0);
    setAnswers({});
    setScore(null);
    await resumeExam(result.data.examId, result.data.prepId ?? null);
  }

  async function resumeExam(id: string, prep: string | null, challenge?: string) {
    try {
      const record = await device.open(id, prep, challenge);
      if (!record) return;
      const saved = Object.fromEntries(Object.entries(record.answers ?? {}).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string",
      ));
      const cursor = typeof record.cursorIndex === "number" ? record.cursorIndex : 0;
      const pending = pendingSubmission.current;
      pendingSubmission.current = null;
      if (record.frozen) {
        await finish({ id, prep, answers: saved, cursor });
        return;
      }
      // Bağlantı teslim sunucuya ulaşmadan koptuysa bu cihazın son yanıtları korunur.
      const unsent = !challenge && !record.adoptServer && pending?.id === id ? pending : null;
      setAnswers(unsent?.answers ?? saved);
      setIndex(Math.max(0, Math.min(unsent?.cursor ?? cursor, Math.max(0, questions.length - 1))));
      setPhase("play");
    } catch {
      device.interrupt({ code: "restart" }, id, prep);
    }
  }

  useEffect(() => {
    if (!examId || phase !== "play" || device.prompt || !Object.keys(answers).length) return;
    let current = true;
    const id = window.setTimeout(async () => {
      const credentials = device.next(examId);
      if (!credentials) return;
      try {
        const saved = await fetch("/api/learning/exam/session?action=save", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ examId, ...credentials, answers, cursorIndex: index }),
        });
        if (!saved.ok) {
          const data = await saved.json();
          if (current && !pendingSubmission.current && !device.interrupt(data, examId, prepId)) throw new Error("save");
        }
      } catch {
        if (current && !pendingSubmission.current) toast.error("Yanıtlar bu cihazda. Kaydetmek için bağlantını kontrol et.");
      }
    }, 700);
    return () => { current = false; window.clearTimeout(id); };
    // Oturum nesnesi değil, öğrencinin düzenlemeleri kayıt başlatır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId, phase, device.prompt, answers, index, prepId]);

  async function resumeDevice(challenge?: string) {
    if (examId) await resumeExam(examId, prepId, challenge);

  }

  function choose(option: string) {
    if (!question) return;
    setAnswers((prev) => ({ ...prev, [question.id]: option }));
  }

  function answered(q: Question): boolean {
    const value = answers[q.id];
    return Boolean(value?.trim());
  }

  function picked(q: Question, option: string): boolean {
    const value = answers[q.id];
    return value === option;
  }

  async function finish(retry?: { id: string; prep: string | null; answers: Record<string, string>; cursor: number }) {
    const id = retry?.id ?? examId;
    if (!id) return;
    const prep = retry ? retry.prep : prepId;
    const credentials = device.next(id);
    if (!credentials) return void await resumeDevice();
    const submitted = { id, answers: retry?.answers ?? answers, cursor: retry?.cursor ?? index };
    pendingSubmission.current = submitted;
    setPhase("grading");
    const result = await postStudio<{ score?: number; analysis?: string }>(
      "/api/learning/exam/grade",
      { examId: id, answers: submitted.answers, ...credentials, cursorIndex: submitted.cursor },
    );
    if ("paywall" in result || !result.ok) {
      if (result.code === "conflict") return void await resumeDevice();
      if ("paywall" in result || !device.interrupt(result, id, prep)) device.interrupt({ code: "recheck" }, id, prep);
      return;
    }
    pendingSubmission.current = null;
    setScore(result.data.score ?? 0);
    setAnalysis(result.data.analysis ?? "Kağıdın değerlendirildi.");
    markProgressStale(null);
    setPhase("results");
  }

  if (device.prompt) return device.panel(prepId, resumeDevice);

  return (
    <StudioFrame tool="yazili" screen={phase === "entry" ? 81 : 96} kicker="Yazılı deneme">
      {phase === "entry" ? (
        <StudioEntry
          tool="yazili"
          title="Yazılı deneme"
          placeholder={activeDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Fonksiyonlar"}
          submitLabel={activeDocument ? "Belgeden yazılıyı aç" : "Yazılıyı aç"}
          creditCost={creditCost}
          initialTopic={initialTopic}
          suggestions={documentSuggestions(activeDocument)}
          setup={
            <StudioSetup>
              <StudioSourcePicker
                idPrefix="yazili"
                documents={documents}
                mode={sourceMode}
                onModeChange={setSourceMode}
                documentId={documentId}
                onDocumentChange={setDocumentId}
              />
              <StudioChoices label="Kaç soru?" options={QUESTION_COUNTS} value={count} onChange={setCount} />
            </StudioSetup>
          }
          onSubmit={(next) => void start(next)}
        />
      ) : null}

      {phase === "loading" ? (
        <StudioLoading title="Kağıt basılıyor" lead="Sorular diziliyor, süre sahneye giriyor." />
      ) : null}

      {phase === "play" && question ? (
        <>
          <StudioProgress index={index} total={questions.length} />
          {notice && index === 0 ? <p className="ls-source-notice">{notice}</p> : null}
          <div className="ls-paper">
            <p className="ls-flash-kicker">{title}</p>
            <h2 className="ls-question" style={{ marginBottom: "1rem" }}>
              <RichBody text={question.text} inline />
            </h2>
            {isOpen(question) ? (
              <textarea
                className="ls-open-answer"
                aria-label="Cevabın"
                rows={6}
                placeholder="Cevabını birkaç cümleyle yaz. Boş bırakıp geçebilirsin."
                value={answers[question.id] ?? ""}
                onChange={(event) => setAnswers((prev) => ({ ...prev, [question.id]: event.target.value }))}
              />
            ) : (
              <>
                <div className="ls-options">
                  {question.options.map((option, i) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={picked(question, option)}
                      className={cn("ls-option", picked(question, option) && "is-selected")}
                      onClick={() => choose(option)}
                    >
                      <span className="ls-letter">{LETTERS[i] ?? i + 1}</span>
                      <span>
                        <RichBody text={option} inline />
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="ls-actions">
            <button
              type="button"
              className="ls-ghost"
              disabled={index === 0}
              onClick={() => setIndex((n) => Math.max(0, n - 1))}
            >
              Önceki
            </button>
            {index + 1 < questions.length ? (
              <button
                type="button"
                className="ls-cta"
                disabled={!isOpen(question) && !answered(question)}
                onClick={() => setIndex((n) => n + 1)}
              >
                Sonraki soru
              </button>
            ) : (
              <button
                type="button"
                className="ls-cta"
                disabled={questions.some((q) => !isOpen(q) && !answered(q))}
                onClick={() => void finish()}
              >
                Kağıdı teslim et
              </button>
            )}
          </div>
        </>
      ) : null}

      {phase === "grading" ? (
        <StudioLoading title="Okunuyor" lead="Cevapların işaretlendi, analiz yazılıyor." />
      ) : null}

      {phase === "results" ? (
        <StudioResults
          tool="yazili"
          topic={topic}
          scoreLabel={score != null ? `%${score}` : undefined}
          title="Yazılı bitti."
          lead={analysis}
          // 24 Ekim 2026 lansman testi: sonuçta yalnız yüzde vardı; hangi sorunun neden yanlış olduğu görünmüyordu.
          reviewHref={prepId && examId ? `/deneme-sinavlari/${prepId}/deneme/${examId}/incele` : undefined}
          onAgain={() => {
            setIndex(0);
            setAnswers({});
            setPhase("play");
          }}
          onNew={() => setPhase("entry")}
          regenerate={{ label: studioRegenerateLabel("written_exam"), onClick: () => void start(topic, { regenerate: true }) }}
        />
      ) : null}

      <StudioPaywall
        open={paywall}
        onOpenChange={setPaywall}
        returnPath="/studio/yazili"
        action="PRACTICE_EXAM_GENERATE"
        actionLabel="Yazılı deneme"
      />
    </StudioFrame>
  );
}
