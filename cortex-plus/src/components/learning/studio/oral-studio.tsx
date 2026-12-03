"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Mic } from "lucide-react";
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
import { createRecognizer, speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import { markProgressStale } from "@/lib/learning/progress-freshness";
import {
  documentSuggestions,
  sourceNotice,
  StudioChoices,
  StudioSetup,
  StudioSourcePicker,
  type StudioDocument,
  type StudioSourceMode,
} from "@/components/learning/studio/studio-setup";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { cn } from "@/lib/utils";
import {
  DEFAULT_EXAMINER_VIBE,
  EXAMINER_VIBE_OPTIONS,
  type ExaminerVibe,
} from "@/lib/learning/examiner-vibe";
import {
  ORAL_PREP_SECONDS,
  ORAL_STUDIO_NAME,
  ORAL_TURN_SECONDS as TURN_SECONDS,
  oralPrepLabel,
} from "@/lib/learning/oral-studio-turn";
import "@/styles/oral-studio-prep.css";

/** expectedPoints: belgeden beklenen noktalar; puanlama bunlara göre yapılır (19 Ekim 2026). */
type Question = { prompt: string; hint?: string; expectedPoints?: string[] };

const QUESTION_COUNTS = [
  { value: 3, label: "3 soru" },
  { value: 5, label: "5 soru" },
  { value: 8, label: "8 soru" },
] as const;

export function OralStudio({
  creditCost,
  initialTopic = "",
  documents = [],
  initialDocumentId = null,
}: {
  creditCost: number | null;
  initialTopic?: string;
  documents?: StudioDocument[];
  initialDocumentId?: string | null;
}) {
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(initialDocumentId ? "document" : "topic");
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId ?? documents[0]?.id ?? null);
  const [count, setCount] = useState<number>(5);
  const [examinerVibe, setExaminerVibe] = useState<ExaminerVibe>(DEFAULT_EXAMINER_VIBE);
  const [notice, setNotice] = useState<string | null>(null);
  const sourceDocument = sourceMode === "document" ? documents.find((doc) => doc.id === documentId) ?? null : null;
  const [phase, setPhase] = useState<"entry" | "loading" | "play" | "grading" | "results">(
    "entry",
  );
  const [topic, setTopic] = useState(initialTopic);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [seconds, setSeconds] = useState(TURN_SECONDS);
  /** Soruyu okuma payında kalan saniye; 0 olunca cevap süresi başlar. */
  const [prepLeft, setPrepLeft] = useState(ORAL_PREP_SECONDS);
  /** Okuma payı bitti (ya da "Cevaba başla"ya basıldı): cevap süresi işliyor. */
  const [answering, setAnswering] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [paywall, setPaywall] = useState(false);
  const recRef = useRef<ReturnType<typeof createRecognizer>>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    stopSpeech();
    recRef.current?.stop();
    if (timerRef.current) window.clearInterval(timerRef.current);
  }, []);

  // Okuma payı: soru görünür, cevap süresi henüz işlemez (30 Kasım 2026).
  useEffect(() => {
    if (phase !== "play" || answering) return;
    const id = window.setInterval(() => {
      setPrepLeft((n) => Math.max(0, n - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, index, answering]);

  useEffect(() => {
    if (phase === "play" && !answering && prepLeft <= 0) setAnswering(true);
  }, [phase, answering, prepLeft]);

  // Cevap süresi yalnız okuma payı bitince (ya da "Cevaba başla" ile) başlar.
  useEffect(() => {
    if (phase !== "play" || !answering) return;
    setSeconds(TURN_SECONDS);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setSeconds((n) => {
        if (n <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [phase, index, answering]);

  /** Yeni bir soru (ya da tur baştan): önce okuma payı, cevap süresi dolu bekler. */
  function beginQuestion() {
    setAnswering(false);
    setPrepLeft(ORAL_PREP_SECONDS);
    setSeconds(TURN_SECONDS);
  }

  /** Okuma payını atla: cevap süresi hemen başlar. Mikrofon ve yazma da payı bitirir. */
  function beginAnswer() {
    if (!answering) setAnswering(true);
  }

  async function start(topic: string) {
    if (sourceMode === "document" && !sourceDocument) {
      toast.error(documentId ? "Belgen hâlâ hazırlanıyor; biter bitmez başlatabilirsin." : "Önce bir belge seç ya da yükle.");
      return;
    }
    setPhase("loading");
    const result = await postStudio<{
      title?: string;
      questions?: Question[];
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>("/api/learning/oral/generate", {
      topic,
      count,
      examinerVibe,
      ...(sourceDocument ? { documentId: sourceDocument.id } : {}),
    });
    if ("paywall" in result) {
      setPaywall(true);
      setPhase("entry");
      return;
    }
    if (!result.ok || !result.data.questions?.length) {
      toast.error(result.ok ? "Sözlü bu sefer gelmedi. Yeniden dene." : result.error);
      setPhase("entry");
      return;
    }
    setTopic(topic);
    setTitle(result.data.title ?? topic);
    setNotice(sourceNotice(result.data.source));
    setQuestions(result.data.questions);
    setIndex(0);
    setAnswer("");
    setAnswers([]);
    setScore(null);
    beginQuestion();
    setPhase("play");
    speakTurkish(result.data.questions[0]?.prompt ?? "");
  }

  function listen() {
    const rec = createRecognizer();
    if (!rec) {
      toast.error("Bu tarayıcıda ses tanıma yok. Cevabı yazabilirsin.");
      return;
    }
    // Mikrofona basan öğrenci cevaba başlamıştır: okuma payı biter.
    beginAnswer();
    recRef.current?.stop();
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const text = last?.[0]?.transcript ?? "";
      if (text) setAnswer(text);
    };
    rec.onerror = (event) => {
      setListening(false);
      const code = event?.error ?? "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        toast.error("Mikrofon izni yok", {
          description: "İzni açabilir veya cevabı yazabilirsin.",
        });
      } else if (code === "no-speech") {
        toast.message("Ses algılanamadı", {
          description: "Yeniden dene veya cevabı yaz.",
        });
      }
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      toast.error("Mikrofon açılamadı. Cevabı yazabilirsin.");
    }
  }

  async function submitTurn() {
    const nextAnswers = [...answers, answer.trim() || "(sessiz)"];
    recRef.current?.stop();
    setListening(false);
    if (index + 1 < questions.length) {
      setAnswers(nextAnswers);
      setIndex((n) => n + 1);
      setAnswer("");
      beginQuestion();
      speakTurkish(questions[index + 1]?.prompt ?? "");
      return;
    }
    setPhase("grading");
    const result = await postStudio<{
      score?: number;
      verdict?: string;
      feedback?: string;
      missingPoints?: string[];
      suggestedAnswer?: string;
    }>("/api/learning/oral/grade", {
      title,
      examinerVibe,
      items: questions.map((q, i) => ({
        prompt: q.prompt,
        answer: nextAnswers[i] ?? "",
        ...(q.expectedPoints?.length ? { expectedPoints: q.expectedPoints } : {}),
      })),
    });
    if ("paywall" in result) {
      setPaywall(true);
      setPhase("play");
      return;
    }
    if (!result.ok) {
      toast.error(
        result.error || "Değerlendirme yapılamadı. Kredin düşmedi.",
      );
      setPhase("play");
      return;
    }
    setScore(result.data.score ?? 0);
    markProgressStale(null);
    const missing = (result.data.missingPoints ?? []).filter(Boolean);
    const suggested = result.data.suggestedAnswer?.trim();
    const parts = [
      result.data.feedback ?? result.data.verdict ?? "Değerlendirme hazır.",
    ];
    if (missing.length) {
      // Puan cevap başına doğru/yanlış; doğru sayılan cevabın eksik noktası da gelebiliyor. "%100" yanında
      // "Eksik noktalar" çelişki gibi okunuyordu (24 Ekim 2026 lansman testi).
      const label = (result.data.score ?? 0) >= 100 ? "Cevabını daha da güçlendirecek nokta" : "Eksik noktalar";
      parts.push(`${label}: ${missing.join("; ")}`);
    }
    // Önerilen cevap sorunun kopyasıysa gösterme (sunucu da temizler).
    if (suggested && !questions.some((q) => suggested.includes(q.prompt.slice(0, 24)))) {
      parts.push(`Önerilen cevap: ${suggested}`);
    }
    setFeedback(parts.join("\n\n"));
    setPhase("results");
  }

  const question = questions[index];

  return (
    <StudioFrame tool="sozlu" kicker={ORAL_STUDIO_NAME}>
      {phase === "entry" ? (
        <StudioEntry
          tool="sozlu"
          title={ORAL_STUDIO_NAME}
          placeholder={sourceDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Kurtuluş Savaşı"}
          submitLabel="Sözlüyü başlat"
          creditCost={creditCost}
          initialTopic={initialTopic}
          suggestions={documentSuggestions(sourceDocument)}
          setup={
            <StudioSetup>
              <StudioSourcePicker
                idPrefix="oral"
                documents={documents}
                mode={sourceMode}
                onModeChange={setSourceMode}
                documentId={documentId}
                onDocumentChange={setDocumentId}
              />
              <StudioChoices label="Kaç soru?" options={QUESTION_COUNTS} value={count} onChange={setCount} />
              <div className="ls-setup-block">
                <p className="ls-setup-label">Hoca karakteri</p>
                <div className="ls-vibe-list" role="listbox" aria-label="Hoca karakteri">
                  {EXAMINER_VIBE_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={examinerVibe === option.id}
                      className={cn("ls-vibe", examinerVibe === option.id && "is-on")}
                      onClick={() => setExaminerVibe(option.id)}
                    >
                      <span aria-hidden>{option.emoji}</span>
                      <span>
                        <strong>{option.title}</strong>
                        <em>{option.blurb}</em>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </StudioSetup>
          }
          onSubmit={(next) => void start(next)}
        />
      ) : null}

      {phase === "loading" ? (
        <StudioLoading title="Jüri yerini alıyor" lead={`${count} soru${sourceDocument ? " belgenden" : ""}, her biri için süre ve net geri bildirim.`} />
      ) : null}

      {phase === "play" && question ? (
        <>
          <StudioProgress index={index} total={questions.length} />
          {notice && index === 0 ? <p className="ls-source-notice">{notice}</p> : null}
          {answering ? (
            <p className="ls-timer" data-testid="oral-turn-timer">
              {seconds}s
            </p>
          ) : (
            // Okuma payı (30 Kasım 2026): soru görünür, cevap süresi henüz işlemez. Sayaç her saniye değiştiği için
            // ekran okuyucuya okunmaz; kuralı bir kez söyleyen satır var.
            <div className="ls-oral-prep" data-testid="oral-prep">
              <p className="ls-timer ls-oral-prep-count" aria-live="off">
                {oralPrepLabel(prepLeft)}
              </p>
              <span
                className="ls-oral-prep-bar"
                aria-hidden
                style={{ "--ls-prep-duration": `${ORAL_PREP_SECONDS}s` } as CSSProperties}
              />
              <span className="sr-only">
                {`${TURN_SECONDS} saniyelik cevap süren okuma payından sonra başlar.`}
              </span>
              <button type="button" className="ls-ghost ls-oral-prep-skip" onClick={beginAnswer}>
                Cevaba başla
              </button>
            </div>
          )}
          <h2 className="ls-question">
            <RichBody text={question.prompt} inline />
          </h2>
          {question.hint && examinerVibe === "supportive" ? (
            <p className="ls-entry-lead">
              <RichBody text={question.hint} inline />
            </p>
          ) : null}
          <div className="ls-player">
            <div
              className={cn("ls-timer-ring", listening && "is-listening")}
              style={{ "--ls-left": (seconds / TURN_SECONDS) * 100 } as CSSProperties}
            >
            <button
              type="button"
              className={cn("ls-mic-orb", listening && "is-live")}
              onClick={listen}
              // Faz 3 (20 Kasım 2026): yalnız simgeydi, adı yoktu. Basılı hâli aria-pressed söyler; ad sabit kalır.
              aria-label="Mikrofonla cevapla"
              aria-pressed={listening}
            >
              <Mic className="h-8 w-8" aria-hidden />
            </button>
            </div>
            <p className="ls-credit">{listening ? "🎙️ Seni dinliyorum..." : "Mikrofon veya yaz"}</p>
            {listening ? <p className="ls-listen-clock">{TURN_SECONDS - seconds}s</p> : null}
            <label className="sr-only" htmlFor="oral-answer">
              Cevabın
            </label>
            <textarea
              id="oral-answer"
              className="ls-script"
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                // Yazmaya başlayan öğrenci cevaba başlamıştır: okuma payı biter.
                beginAnswer();
              }}
              placeholder="Cevabını buraya yaz veya mikrofona konuş."
            />
          </div>
          <div className="ls-actions">
            <button type="button" className="ls-cta" onClick={() => void submitTurn()}>
              {index + 1 >= questions.length ? "Bitir ve not al" : "Cevabı gönder"}
            </button>
          </div>
        </>
      ) : null}

      {phase === "grading" ? (
        <StudioLoading title="Notlanıyor" lead="Cevapların dinlendi, jüri konuşuyor." />
      ) : null}

      {phase === "results" ? (
        <StudioResults
          tool="sozlu"
          topic={topic}
          scoreLabel={score != null ? `%${score}` : undefined}
          title="Sözlü kapandı."
          lead={feedback}
          onAgain={() => {
            setIndex(0);
            setAnswer("");
            setAnswers([]);
            beginQuestion();
            setPhase("play");
            speakTurkish(questions[0]?.prompt ?? "");
          }}
          onNew={() => {
            stopSpeech();
            setPhase("entry");
          }}
        />
      ) : null}

      <StudioPaywall
        open={paywall}
        onOpenChange={setPaywall}
        returnPath="/studio/sozlu"
        action="ORAL_EXAM_GENERATE"
        actionLabel={ORAL_STUDIO_NAME}
      />
    </StudioFrame>
  );
}
