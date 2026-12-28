"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard, PenLine, Undo2, X } from "lucide-react";
import { MathText } from "@/components/learning/math-text";
import { creditLabel } from "@/lib/credits/config";
import { WORK_MAX_LINES } from "@/lib/learning/mock-exam/work-steps";
import { questionSolveCredits } from "@/lib/solve/multi-question";
import { solutionAnswerLine } from "@/lib/solve/solution-markdown";
import { requestSolve, solvePhaseAfter, type SolveDone, type SolvePhase } from "@/lib/solve/solve-client";
import { CHECK_STATE_TITLE } from "@/lib/solve/student-work";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { NotebookInk, inkFile } from "./notebook-ink";
import "@/styles/math-notebook.css";

type Work = { mode: "pen" | "type"; value: string };
type Attempt = Work & { result: SolveDone; shown: number };

function sameWork(a: Work, b: Work) {
  return a.mode === b.mode && a.value.trim() === b.value.trim();
}

function struggled({ result }: Attempt) {
  const state = result.solution.studentCheck?.state;
  return result.status !== "uncertain" && (state === "error" || state === "incomplete");
}

// Yalnızca çözüm denetimi tamamlandıktan sonra göster. İlk çözümün
// denetimde değiştiği durumda eski satır ipucunu ekranda bırakma.
function Feedback({ attempt, reveal }: { attempt: Attempt; reveal?: () => void }) {
  const { result: { solution, status }, shown } = attempt;
  const check = solution.studentCheck;
  if (!check || status === "uncertain" || !solution.readable) {
    return <p>Çözümünü güvenle doğrulayamadım. Yazını korudum.</p>;
  }
  const first = check.lines.find((line) => line.n === check.firstError?.line && line.status === "error");
  const steps = solution.steps;
  return (
    <>
      {first ? (
        <p className="cx-math-mark">
          <strong>İlk hata · {first.n}. satır</strong>
          <MathText text={first.text} />
        </p>
      ) : <strong>{CHECK_STATE_TITLE[check.state]}</strong>}
      <p><MathText text={check.explanation} /></p>
      {check.question && <p className="cx-math-hint"><MathText text={check.question} /></p>}
      {check.state !== "no_work" && steps.length > 0 && (
        <>
          {shown > 0 && (
            <ol className="cx-math-steps" aria-label="Adım adım çözüm">
              {steps.slice(0, shown).map((step, index) => (
                <li key={index}>
                  <MathText text={step.say} />
                  {step.math && <MathText text={step.math} className="block" />}
                </li>
              ))}
            </ol>
          )}
          {shown >= steps.length ? (
            <strong>Sonuç · <MathText text={solutionAnswerLine(solution)} /></strong>
          ) : reveal && (
            <button type="button" onClick={reveal}>
              {shown ? "Sonraki adım" : check.state === "correct" ? "Örnek çözümü gör" : "Takıldım, adım adım göster"}
            </button>
          )}
        </>
      )}
    </>
  );
}

type Props = { question: string; teacherName: string; open: boolean; onClose: () => void };

/** Sadece açık tahta oturumunda tutulur. Kontrol, kayıt ve çizim katmanları birbirinin üzerine yazmaz. */
export default function MathNotebook({ question, teacherName, open, onClose }: Props) {
  const [mode, setMode] = useState<Work["mode"]>("pen");
  const [pen, setPen] = useState("");
  const [text, setText] = useState("");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const pending = useRef<(Work & { id: string }) | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const response = useRef<HTMLElement>(null);
  const work = { mode, value: mode === "pen" ? pen : text };
  const last = attempts.at(-1);
  const tooLong = mode === "type" && text.split(/\r?\n/).filter((line) => line.trim()).length > WORK_MAX_LINES;
  const disabled = busy || tooLong || !work.value.trim() || Boolean(last && sameWork(work, last));
  useDismiss(open, onClose, { initialFocus: close });
  useEffect(() => {
    if (open && attempts.length) response.current?.focus();
  }, [open, attempts.length]);

  async function checkWork() {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // Bağlantı koptuğunda aynı sayfanın yeniden gönderimi ikinci ücret oluşturmasın.
      if (!pending.current || !sameWork(pending.current, work)) {
        pending.current = { ...work, id: crypto.randomUUID() };
      }
      const session: { phase: SolvePhase; complete: boolean } = { phase: { kind: "idle" }, complete: false };
      const file = mode === "pen" ? await inkFile(pen) : undefined;
      await requestSolve({
        intent: "check",
        operationId: pending.current.id,
        file,
        text: `Soru\n${question}\nÖğrencinin çözüm satırları\n${file ? "Ekteki el yazısı" : text}`,
      }, (event) => {
        session.phase = solvePhaseAfter(session.phase, event);
        if (event.type === "done") session.complete = true;
      });
      const result = session.phase;
      if (result.kind !== "done" || result.verifying || !session.complete) {
        setError(result.kind === "error" ? result.message : "Kontrol tamamlanmadı. Yazın burada duruyor.");
        if (result.kind === "error" && result.status !== undefined && result.status >= 400 && result.status < 500 && result.status !== 409) pending.current = null;
        return;
      }
      const next: Attempt = { ...work, result, shown: 0 };
      if (last && struggled(last) && struggled(next)) next.shown = 1;
      setAttempts((previous) => [...previous, next]);
      pending.current = null;
    } catch {
      setError("Kontrol tamamlanmadı. Yazın burada duruyor.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="cx-board cx-math-sheet" role="dialog" aria-modal="true" aria-label="Matematik defteri"
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, textarea:enabled, summary");
        const first = buttons[0], end = buttons[buttons.length - 1];
        if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === end)) {
          event.preventDefault();
          (event.shiftKey ? end : first).focus();
        }
      }}
    >
      <div className="cx-board-paper cx-math-page">
        <header>
          <h2>Matematik defteri</h2>
          <button ref={close} type="button" onClick={onClose} aria-label="Tahtaya dön"><X aria-hidden /></button>
        </header>
        <p><MathText text={question} /></p>
        <div className="cx-math-tools">
          <button type="button" disabled={busy} onClick={() => setMode(mode === "pen" ? "type" : "pen")}>
            {mode === "pen" ? <><Keyboard aria-hidden /> Klavyeyle yaz</> : <><PenLine aria-hidden /> Kaleme dön</>}
          </button>
          {mode === "pen" && <button type="button" aria-label="Son çizgiyi geri al" disabled={!pen || busy}
            onClick={() => setPen(pen.split(".").slice(0, -1).join("."))}><Undo2 aria-hidden /></button>}
        </div>
        {mode === "pen"
          ? <NotebookInk value={pen} onChange={busy ? undefined : setPen} />
          : <textarea aria-label="Çözüm satırların" placeholder="Her adımı ayrı bir satıra yaz" maxLength={2800}
              readOnly={busy} value={text} onChange={(event) => setText(event.target.value)} />}
        {tooLong && <p role="alert">Tek seferde en fazla {WORK_MAX_LINES} satır kontrol edilebilir.</p>}
        <p className="cx-math-caption">Soruyla birlikte yalnız açık alandaki çözümün gönderilir. Defterin bu tahta açıkken saklanır.</p>
        <button type="button" className="cx-math-check" disabled={disabled} onClick={() => void checkWork()}>
          {busy ? "Kontrol ediliyor…" : `Çözümümü kontrol et · ${creditLabel(questionSolveCredits())}`}
        </button>
        {error && <p role="alert">{error}</p>}
        {last && (
          <section ref={response} tabIndex={-1} className="cx-math-feedback" aria-live="polite">
            <h3>{teacherName} · {attempts.length}. kontrol</h3>
            {!sameWork(last, work) && (
              <details>
                <summary>Kontrol edilen yazım</summary>
                {last.mode === "pen" ? <NotebookInk value={last.value} /> : <p>{last.value}</p>}
              </details>
            )}
            <Feedback attempt={last} reveal={() => setAttempts((items) => items.map((item) =>
              item === last ? { ...item, shown: item.shown + 1 } : item))} />
          </section>
        )}
        {attempts.slice(0, -1).map((attempt, index) => (
          <details key={index}>
            <summary>{index + 1}. deneme ve öğretmen notu</summary>
            {attempt.mode === "pen" ? <NotebookInk value={attempt.value} /> : <p>{attempt.value}</p>}
            <Feedback attempt={attempt} />
          </details>
        ))}
      </div>
    </div>
  );
}
