"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard, PenLine, Undo2, X } from "lucide-react";
import { positionFailure } from "@/lib/learning/study-position";
import { saveNotebook, type NotebookDraft } from "@/lib/board/notebook-draft";
import { Listen } from "@/components/parity/lesson-listen";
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

function penTranscript(attempt: Attempt) {
  const { status, solution } = attempt.result;
  const check = solution.studentCheck;
  if (attempt.mode !== "pen" || status === "uncertain" || !solution.readable || !check || check.state === "no_work") return "";
  // Yalnız öğrencinin sıralı satırlarını al. İpucu ve örnek çözüm yazısına karışmasın.
  if (!check.lines.every((line, index) => line.n === index + 1 && line.text?.trim())) return "";
  return check.lines.map(line => line.text).join("\n");
}

const exceedsLines = (value: string) => value.split(/\r?\n/).filter(line => line.trim()).length > WORK_MAX_LINES;
const MAX_TEXT = 2800;

function struggled({ result }: Attempt) {
  const state = result.solution.studentCheck?.state;
  return result.status !== "uncertain" && (state === "error" || state === "incomplete");
}

// Yalnızca çözüm denetimi tamamlandıktan sonra göster. İlk çözümün
// denetimde değiştiği durumda eski satır ipucunu ekranda bırakma.
function Feedback({ attempt, reveal, locate }: { attempt: Attempt; reveal?: () => void; locate?: (line:number)=>void }) {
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
      {first && <div className="flex flex-wrap gap-2">
        <Listen className="min-h-11" text={["İlk hatalı satır " + first.n + ".",check.explanation,check.question].filter(Boolean).join(" ")} />
        {locate && <button type="button" onClick={()=>locate(first.n)}>Satırı seç</button>}
      </div>}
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

type Props = {
  saveAccount?: (draft: NotebookDraft | null) => Promise<void>;
  hasSavedWork?: boolean;
  storageKey?: string; initial?: NotebookDraft; question: string; teacherName: string; open: boolean; onClose: () => void };

/** Sekmeye kayıt yalnız açık istekle gerçekleşir. Kontrol, kayıt ve çizim katmanları birbirinin üzerine yazmaz. */
export default function MathNotebook({ saveAccount, hasSavedWork, question, teacherName, open, onClose, storageKey, initial }: Props) {
  const [mode, setMode] = useState<Work["mode"]>(initial?.mode ?? "pen");
  const [pen, setPen] = useState(initial?.pen ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const [storageMessage, setStorageMessage] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [transferred, setTransferred] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const pending = useRef<(Work & { id: string }) | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const response = useRef<HTMLElement>(null);
  const work = { mode, value: mode === "pen" ? pen : text };
  const last = attempts.at(-1);
  const tooLong = mode === "type" && exceedsLines(text);
  const transcript = last && transferred !== attempts.length && sameWork(last, work) ? penTranscript(last) : "";
  const combined = text + (text && !text.endsWith("\n") ? "\n" : "") + transcript;
  const full = combined.length > MAX_TEXT || exceedsLines(combined);
  const restored = initial?.checked && sameWork(work,{mode:initial.checked,value:(initial.checked === "pen" ? initial.pen : initial.text)});
  const disabled = Boolean(restored) || busy || tooLong || !work.value.trim() || Boolean(last && sameWork(work, last));
  useDismiss(open, onClose, { initialFocus: close });
  useEffect(() => {
    if (open && attempts.length) response.current?.focus();
  }, [open, attempts.length]);

  const [saving,setSaving] = useState(false);
  const [stored,setStored] = useState(hasSavedWork);
  function snapshot():NotebookDraft {
    const solution = last?.result.solution;
    const check = solution?.studentCheck;
    const note = !last ? initial?.note || "" : !check || !solution?.readable || last.result.status === "uncertain"
      ? "" : [
        check.firstError ? "İlk hata · " + check.firstError.line + ". satır" : CHECK_STATE_TITLE[check.state],
        check.explanation, check.question,
        ...solution.steps.slice(0,last.shown).map(step => [step.say, step.math].filter(Boolean).join(" ")),
      ].filter(Boolean).join("\n").slice(0,4000);
    const checked = last && sameWork(last,{mode:last.mode,value:last.mode === "type" ? text : pen}) ? last.mode
      : initial?.checked && (initial.checked === "pen" ? initial.pen : initial.text) === (initial.checked === "pen" ? pen : text) ? initial.checked : null;
    return {question, text, pen, mode, note, checked};
  }

  async function storeAccount(remove=false) {
    if (!saveAccount || busy || saving) return;
    setSaving(true);
    setStorageMessage("");
    try {
      await saveAccount(remove ? null : snapshot());
      setStored(!remove);
      setStorageMessage(remove ? "Hesaptaki defter kaydı silindi. Açık sayfan duruyor." :
        "Bu sürüm hesabına kaydedildi. Aynı derste Tahtada anlat bölümünden açabilirsin.");
    } catch (error) { setStorageMessage(positionFailure(error)); }
    finally { setSaving(false); }
  }

  function save() {
    if (!storageKey || busy) return;
    const ok = saveNotebook(storageKey,snapshot());
    setStorageMessage(ok ? "Bu sürüm kaydedildi. Aynı sekmede Tahtada anlat bölümünden açabilirsin." : "Kaydedilemedi. Yazın hâlâ burada.");
  }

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
        {hasSavedWork && <p className="cx-math-caption">Kayıtlı adım sessiz açıldı. Yeni kredi düşmedi.</p>}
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
          : <textarea ref={input} aria-label="Çözüm satırların" placeholder="Her adımı ayrı bir satıra yaz" maxLength={MAX_TEXT}
              readOnly={busy} value={text} onChange={(event) => setText(event.target.value)} />}
        {mode === "type" && <div className="flex flex-wrap gap-1 pt-2" role="group" aria-label="Matematik işaretleri">
          {["²","√","π","×","÷","±","≤","≥"].map(symbol => <button key={symbol} type="button" disabled={busy}
            onClick={() => {
              const field = input.current;
              if (!field || field.value.length - (field.selectionEnd - field.selectionStart) >= field.maxLength) return;
              const start = field.selectionStart;
              setText(text.slice(0,start) + symbol + text.slice(field.selectionEnd));
              field.focus();
              queueMicrotask(() => field.setSelectionRange(start+1,start+1));
            }}>{symbol}</button>)}
        </div>}
        {tooLong && <p role="alert">Tek seferde en fazla {WORK_MAX_LINES} satır kontrol edilebilir.</p>}
        <p className="cx-math-caption">Soruyla birlikte yalnız açık alandaki çözümün gönderilir. Kaydetmediğin değişiklikler bu tahta kapanınca silinir.</p>
        <button type="button" className="cx-math-check" disabled={disabled} onClick={() => void checkWork()}>
          {busy ? "Kontrol ediliyor…" : `Çözümümü kontrol et · ${creditLabel(questionSolveCredits())}`}
        </button>
        {storageKey && <>
          <p className="cx-math-caption">İstersen soruyu, çizimini, yazını ve son öğretmen notunu bu sekmede iki saat sakla. Bu dersteki eski kaydın yerini alır.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || (!text.trim() && !pen)} onClick={save}>Bu sekmeye kaydet</button>
            <button type="button" disabled={busy} onClick={() => setStorageMessage(saveNotebook(storageKey,null)
              ? "Sekmedeki kayıt silindi. Açık sayfan duruyor." : "Kayıt silinemedi.")}>Sekmedeki kaydı sil</button>
          </div>
          {saveAccount && <>
            <p className="cx-math-caption">Başka cihazda devam etmek için tahta adımını, yazını, çizimini ve öğretmen notunu hesabında saklayabilirsin. Ses kaydedilmez.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || saving} onClick={()=>void storeAccount()}>Hesabıma kaydet</button>
              {stored && <button type="button" disabled={busy || saving} onClick={()=>void storeAccount(true)}>Hesaptaki defter kaydını sil</button>}
            </div>
          </>}
          {storageMessage && <p role="status">{storageMessage}</p>}
        </>}
        {initial?.note && <section>
          <h3>Kaydedilen öğretmen notu</h3>
          <p><MathText text={initial.note} /></p>
          <Listen className="min-h-11" text={initial.note} />
        </section>}
        {error && <p role="alert">{error}</p>}
        {last && (
          <section ref={response} tabIndex={-1} className="cx-math-feedback" aria-live="polite">
            <h3>{teacherName} · {attempts.length}. kontrol</h3>
            {transcript && (
              <details key={attempts.length}>
                <summary>Okunan el yazısını düzenle</summary>
                <p className="whitespace-pre-wrap">{transcript}</p>
                <p>Çizimin korunur. Aktardıktan sonra klavyeyle düzeltebilirsin.</p>
                {full && <p>Satırları eklemek için klavyedeki yazını kısalt. En fazla {WORK_MAX_LINES} satır ve {MAX_TEXT} karakter ekrana sığar.</p>}
                <button type="button" disabled={busy || full} onClick={() => {
                  setText(combined);
                  setMode("type");
                  setTransferred(attempts.length);
                  setStorageMessage("");
                  queueMicrotask(() => {
                    input.current?.focus();
                    input.current?.setSelectionRange(combined.length, combined.length);
                  });
                }}>{text ? "Yazımın sonuna ekle" : "Klavyeye aktar"}</button>
              </details>
            )}
            {!sameWork(last, work) && (
              <details>
                <summary>Kontrol edilen yazım</summary>
                {last.mode === "pen" ? <NotebookInk value={last.value} /> : <p>{last.value}</p>}
              </details>
            )}
            <Feedback attempt={last} locate={mode==="type" && sameWork(last,work) ? line=>{
              const row = Array.from(text.matchAll(/[^\n]+/gu)).filter(m=>m[0].trim())[line-1];
              if (!row || !input.current) return;
              input.current.focus();
              input.current.setSelectionRange(row.index,row.index+row[0].length);
            } : undefined} reveal={() => setAttempts((items) => items.map((item) =>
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
