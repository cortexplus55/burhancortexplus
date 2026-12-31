"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadRealtimeParts, useRealtimeParts } from "@/components/chat/realtime/realtime-lazy";
import { teacherCharacter, TEACHER_CHARACTERS, type TeacherCharacterId } from "@/lib/teacher/characters";
import { lessonRequest } from "@/lib/learning/turn-intent";
import { followUp, methodHint } from "@/lib/learning/response-evidence";
import { LessonDictation } from "./lesson-dictation";
import { practiceAudio } from "./practice-audio";
import { Listen } from "./lesson-listen";
import { BoardPlayer } from "@/components/board/board-player";
import { primeBoardAudio, type BoardTrack } from "@/lib/board/audio-loader";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { InlineBoard, PracticeView } from "@/lib/learning/local-practice/types";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { NODE_URL } from "./exam-node/use-node-lifecycle";
import { LessonRevisit } from "./lesson-revisit";
import { ExamLessonSteps } from "./exam-lesson-steps";
import { TeacherFace } from "@/components/chat/teacher-v3/teacher-face";
import { CtaArrow } from "@/components/ui/cta-arrow";
import "@/styles/teacher-v3.css";

type Props = { prepId: string; nodeId: string; attemptId: string; generationId: string;
  initial: PracticeView; lesson: PublicLessonV3 };

function Board({ data, close, href, teacher, interrupt, suspended }: {
  interrupt?: () => void; suspended: boolean; teacher: string; data: InlineBoard; close: () => void; href: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [audio, setAudio] = useState<{ tracks: Record<string, BoardTrack> } | null>();
  useEffect(() => {
    const dialog = ref.current!;
    if (!suspended) dialog.showModal();
    return () => dialog.close();
  }, [suspended]);
  useEffect(() => {
    const source = practiceAudio(data.clips);
    setAudio(source);
    return () => {
      if (source) Object.values(source.tracks).forEach((track) => URL.revokeObjectURL(track.url));
    };
  }, [data]);
  return (
    <dialog ref={ref} className="lp-board m-0 h-dvh max-h-dvh w-screen max-w-full border-0 bg-transparent p-0" aria-label={teacher + " ile tahtada anlatım"}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      {audio !== undefined && <BoardPlayer suspended={suspended} onInterrupt={interrupt} teacherName={teacher} model={data.model} audio={audio}
        closeHref={href} onClose={close} returnLabel="Derse dön" notice={audio ? "Örnek ses" : "Sessiz anlatım"} />}
    </dialog>
  );
}

const titles = {
  intro: "Kısa anlatım", example: "Çözümlü örnek", apply: "Şimdi sen açıkla", repair: "Bir noktaya dönelim",
  retry: "Yeni bir durum", result: "Ders tamamlandı", transfer: "Bugünün uygulaması", report: "Konu özeti",
};
const evidenceText = {
  none: "Bu uygulamada henüz doğru yanıt göremedik.",
  initial: "İlk uygulamayı doğru çözdün.",
  after_repair: "Kısa tekrardan sonra farklı bir uygulamayı doğru çözdün.",
  delayed: "En az 24 saat sonra farklı bir soruyu doğru yanıtladın.",
  review: "Gecikmeli uygulamada bu kavramı yeniden çalışman gerekiyor.",
};

export default function PracticeSteps({ prepId, nodeId, attemptId, generationId, initial, lesson }: Props) {
  const [step, setStep] = useState(initial);
  const parts = useRealtimeParts();
  const [talk, setTalk] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState("");
  const [board, setBoard] = useState<InlineBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const [conflict, setConflict] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const pending = useRef<{ body: string; id: string } | null>(null);
  const showing = useRef<AbortController | null>(null);
  const saving = useRef<symbol | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  function dismissPendingBoard() {
    showing.current?.abort();
    showing.current = null;
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = panel.current;
    function reveal() {
      const input = root?.querySelector("textarea:focus");
      if (!root || !input) return;
      const bounds = input.getBoundingClientRect();
      const top = root.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const action = root.querySelector("footer");
      const bottom = action?.getBoundingClientRect().bottom ?? bounds.bottom;
      const visible = (viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0);
      if (bounds.top < top || bottom > visible) {
        const fits = bottom - bounds.top <= visible - top;
        const delta = fits && bounds.top >= top ? Math.min(bottom - visible + 12, bounds.top - top - 8) : bounds.top - top - 8;
        window.scrollBy({ top: delta, behavior: "instant" });
      }
    }
    const hide = () => { if (document.hidden) dismissPendingBoard(); };
    document.addEventListener("visibilitychange", hide);
    root?.addEventListener("focusin", reveal);
    viewport?.addEventListener("resize", reveal);
    return () => {
      dismissPendingBoard();
      saving.current = null;
      document.removeEventListener("visibilitychange", hide);
      root?.removeEventListener("focusin", reveal);
      viewport?.removeEventListener("resize", reveal);
    };
  }, []);
  const phase = step.phase;
  const path = "/deneme-sinavlari/" + prepId + "/dugum/" + nodeId;
  const key = ["cp-practice", attemptId, generationId, step.uploaded ? phase : step.revision].join(":");
  const oldKey = step.uploaded && initial.phase === phase && initial.prompt
    ? ["cp-practice", attemptId, generationId, initial.revision].join(":") : null;
  function edit(text: string) {
    dismissPendingBoard();
    setDraft(text);
    setWarning("");
    try { sessionStorage.setItem(key, text); } catch { setWarning("Taslak bu sekmede saklanamıyor."); }
  }
  function interrupt() {
    dismissPendingBoard();
    setWarning("");
    setTalk(true);
  }
  useEffect(() => {
    if (!talk || parts) return;
    // A stalled import must not lock the lesson. Once the confirmation UI is
    // mounted it owns its own lifecycle, including microphone permissions.
    let waiting = true;
    function fail() {
      if (!waiting) return;
      waiting = false;
      setTalk(false);
      setWarning("Sesli görüşme açılamadı. Aynı adımdan devam edebilirsin.");
    }
    const hide = () => { if (document.hidden) fail(); };
    const timeout = window.setTimeout(fail, 10_000);
    document.addEventListener("visibilitychange", hide);
    void loadRealtimeParts().catch(fail);
    return () => {
      waiting = false;
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [talk, parts]);
  const intro = lesson.screens[0]?.blocks[0];
  const example = lesson.screens[1]?.blocks[0];
  const result = phase === "result" || phase === "report";
  useEffect(() => {
    const root = panel.current;
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView?.({ block: "start", behavior: "instant" });
    try {
      // Older builds used the revision. A teacher change bumps it without changing the prompt.
      const saved = sessionStorage.getItem(key);
      const prior = saved === null && oldKey ? sessionStorage.getItem(oldKey) : null;
      setDraft(saved ?? prior ?? "");
      if (prior !== null && oldKey) {
        sessionStorage.setItem(key, prior);
        sessionStorage.removeItem(oldKey);
      }
    } catch { setWarning("Taslak bu sekmede saklanamıyor."); }
  }, [key, oldKey]);

  // The topic may recommend a quiet board once. Explicit close survives a reload.
  const suggested = useRef(false);
  useEffect(() => {
    if (!step.openBoard || suggested.current) return;
    suggested.current = true;
    try {
      if (sessionStorage.getItem(key + ":board")) return;
      sessionStorage.setItem(key + ":board", "seen");
    } catch { return; }
    opener.current?.click();
  }, [key, step.openBoard]);

  function close() {
    setBoard(null);
    requestAnimationFrame(() => opener.current?.focus());
  }

  async function send(action: "next" | "board" | "submit" | "help" | "defer" | "teacher",
    quiet = false, teacher?: TeacherCharacterId | "auto") {
    if (busy || saving.current || conflict || talk) return;
    // A slow suggested drawing must never lock teaching or reopen over the next step.
    dismissPendingBoard();
    const drawing = action === "board" ? new AbortController() : null;
    showing.current = drawing;
    if (!drawing) setBusy(true);
    setWarning("");
    if (action === "board" && !quiet) primeBoardAudio();
    const input = { prepId, nodeId, attemptId, generationId, action: "grade-check", lessonFormat: 3,
      lessonTurn: { revision: step.revision, action, teacher },
      ...(action === "submit" ? { checkAnswer: { text: draft.trim() } } : {}) };
    const body = JSON.stringify(input);
    if (!drawing && pending.current?.body !== body) pending.current = { body, id: crypto.randomUUID() };
    const requestId = drawing ? crypto.randomUUID() : pending.current!.id;
    // Leaving the lesson need not cancel a write on the server. A late reply must
    // not clear a new draft entered after the same lesson has been opened again.
    const save = drawing ? null : Symbol();
    if (save) saving.current = save;
    const stale = () => drawing ? drawing.signal.aborted : saving.current !== save;
    try {
      const res = await fetch(NODE_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, clientRequestId: requestId }),
        signal: drawing ? AbortSignal.any([drawing.signal, AbortSignal.timeout(6500)]) : AbortSignal.timeout(12000) });
      if (stale()) return;
      if (res.status === 409) {
        setConflict(true);
        setWarning("Başka bir kayıt daha önce ulaştı. Yanıtın onun üzerine yazılmadı.");
        return;
      }
      if (res.status === 422) {
        // The delayed transfer must stay unaided, including on a retryable 422.
        if (action === "submit" && phase === "apply") {
          const reply = await res.json().catch(() => null);
          if (stale()) return;
          if (reply?.error === "unclear" && typeof reply.feedback === "string" && reply.feedback) {
            setWarning(reply.feedback);
            return;
          }
        }
        const hint = action === "submit" && (phase === "apply" || phase === "retry") && step.prompt
          ? methodHint(step.prompt) : undefined;
        setWarning(hint ? "Henüz puanlamadım. " + hint : "Yanıtını güvenle değerlendiremedim. Başka bir ifadeyle tekrar dene.");
        return;
      }
      if (!res.ok) throw new Error("practice_unavailable");
      const data = await res.json();
      if (stale()) return;
      if (action === "board" && data.board) return setBoard(quiet ? { ...data.board, clips: {} } : data.board);
      if (!data.practice) throw new Error("missing_turn");
      if (data.practice.phase !== phase) {
        try { sessionStorage.removeItem(key); } catch { /* Only an optional unsent draft. */ }
        setDraft("");
      }
      setChoosing(false);
      setStep(data.practice);
      pending.current = null;
    } catch {
      if (stale()) return;
      setWarning(action === "board" ? "Tahta açılamadı. Aynı anlatımı buradan okuyabilirsin." :
        "Kayıt doğrulanamadı. Bu adımı yeniden dene.");
    } finally {
      if (drawing && showing.current === drawing) showing.current = null;
      if (save && saving.current === save) {
        saving.current = null;
        setBusy(false);
      }
    }
  }

  function continueLesson() {
    if (!step.prompt) return void send("next");
    if (step.uploaded && (phase === "apply" || phase === "retry")) {
      // Same saved actions as the buttons, including request identity on connection loss.
      const request = lessonRequest(draft);
      if (request === "skip" || request === "listen") return void send("defer");
      if (request === "hint" && phase === "apply") return void send("help");
      if (request === "repeat" || request === "pause" || request === "hint") {
        edit("");
        setWarning(request === "repeat" ? step.prompt : request === "pause"
          ? "Düşünebilirsin. Bu adımı puanlamadım." : followUp(step.prompt, "explain"));
        return;
      }
    }
    void send("submit");
  }

  const spoken = phase === "intro" && intro?.type === "text" ? intro.text :
    phase === "example" && example?.type === "example" ? example.example.prompt + " " + example.example.solution :
    phase === "repair" ? step.feedback : null;
  const file = step.file + " · s. " + step.page;
  const canAsk = step.uploaded && step.teacherId && !step.prompt && !result;
  const ask = canAsk && !busy && !conflict && !talk ? interrupt : undefined;
  // Only the current, already authorized blocks go to LessonV3. In particular,
  // never include a worked solution, notes or a future prompt during transfer.
  const block = phase === "intro" && intro?.type === "text" ? intro :
    phase === "example" && example?.type === "example" ? example : null;
  const screen: PublicLessonV3 = { format: 3, title: lesson.title, screens: [{
    heading: titles[phase], concept: step.concept, blocks: block ? [block] : [],
  }] };
  const delayed = phase === "transfer" || phase === "report";
  const total = delayed ? 2 : 4;
  const current = result ? total : phase === "intro" || delayed ? 1 : phase === "example" ? 2 : 3;
  const listen = spoken && !board && !talk && <Listen key={key} text={spoken} position={key + ":sentence"} />;
  const toolbar = <>
    {step.teacherId && <TeacherFace character={teacherCharacter(step.teacherId)} />}
    <span className="als-count">{step.teacherName ?? "Bilge"} · {step.concept}</span>
    {step.uploaded && step.teacherId && <button className="als-brief-reopen !min-h-11" type="button" aria-expanded={choosing}
      disabled={busy || conflict || talk} onClick={() => setChoosing(!choosing)}>Değiştir</button>}
    {choosing && <fieldset className="als-toolbar" disabled={busy || conflict || talk}>
      <legend>Yalnız bu dersin öğretmeni</legend>
      {step.teacherReason && <p className="als-hint">{step.teacherReason}</p>}
      {step.alternative && <p className="als-hint">{step.alternative.reason}</p>}
      <button type="button" className="als-brief-reopen !min-h-11" aria-pressed={!step.override}
        onClick={() => void send("teacher", false, "auto")}>Ders tercihine dön · otomatik</button>
      {TEACHER_CHARACTERS.map(person =>
        <button className="als-brief-reopen !min-h-11" type="button" key={person.id} aria-pressed={step.override === person.id}
          onClick={() => void send("teacher", false, person.id)}><TeacherFace character={person} />{person.name}</button>)}
    </fieldset>}
    {!step.prompt && (step.sourceHref
      ? <ExternalAnchor className="als-brief-reopen !min-h-11 break-all" href={step.sourceHref} icon>{file}</ExternalAnchor>
      : <small>{file}</small>)}
  </>;
  const lead = <>
    {step.reasonText && <p className="als-hint">{step.reasonText}</p>}
    {step.opening && <p className="als-body">{step.opening}</p>}
    {step.listen && listen}
    {phase === "repair" && !step.uploaded && <p className="als-body">Yanıtında şu nokta karıştı.</p>}
    {step.feedback && <p className="als-body">{step.feedback}</p>}
  </>;
  const tools = <>
    {step.prompt && <section className="als-check">
      <label className="als-check-prompt">{step.prompt}
        <textarea className="als-write" rows={3} maxLength={600} value={draft} disabled={busy || conflict}
          onChange={(event) => edit(event.target.value)} />
      </label>
    </section>}
    {result && <>
      <h2 className="als-subhead">{step.concept}</h2>
      {!step.deferred && <p className="als-body">{evidenceText[step.evidence]}</p>}
      {step.outcomes && <ul className="als-list" aria-label="Yanıtların">
        {(["apply", "retry", "transfer"] as const).map(name =>
          <li key={name}>{{apply: "İlk bağımsız yanıt", retry: "Destek sonrası", transfer: "24 saat sonra"}[name]}
            {" · "}{step.outcomes?.[name] === undefined ? "Ölçülmedi" : step.outcomes[name] ? "Doğru" : "Yanlış"}</li>)}
        {step.assisted && <li>Yardım istedin. Bu bir yanlış sayılmadı.</li>}
      </ul>}
      {step.uploaded && <Link prefetch={false} className="als-brief-reopen !min-h-11" href="/deneme-sinavlari/olustur?mod=sinavsiz">Yeni konu veya sayfa seç</Link>}
      {step.uploaded && <a className="als-brief-reopen !min-h-11" href={"/araclar?ders=" + prepId}>Çalışma Stüdyosu</a>}
      {step.dueAt && <p className="als-body">Kalıcılığı görmek için <time dateTime={new Date(step.dueAt).toISOString()}>
        {new Date(step.dueAt).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}</time> sonrasında
        ana sayfada farklı bir soru açılacak.</p>}
      <small>Bu sonuç yalnız bu kavramı kapsar.</small>
    </>}
    {warning && <p role="alert" className="als-hint">{warning}</p>}
  </>;
  const actions = <footer className="mt-auto">
    {conflict ? <a className="als-cta" href={path}>Güncel adıma dön</a> : result ? <a className="als-cta" href="/ogretmen">Ana sayfaya dön</a> :
      <button className="als-cta" type="button" disabled={busy || talk || (!!step.prompt && !draft.trim())} aria-busy={busy}
        onClick={continueLesson}>
        {busy ? "Bekle…" : step.prompt ? "Yanıtı kontrol et" : step.skipCheck ? "Ölçmeden bitir" : phase === "repair" ? "Yeni örneği dene" :
          step.uploaded && phase === "intro" ? "Örneği gör" : "Devam et"}
        {!busy && <CtaArrow direction="enter" />}
      </button>}
  </footer>;
  const options = <>
    {step.uploaded && !step.listen && listen}
    {ask && <button type="button" className="als-brief-reopen !min-h-11" onClick={ask}>Öğretmenle konuş</button>}
    {step.board && <button type="button" className="als-brief-reopen !min-h-11" disabled={busy || conflict || talk} ref={opener}
      onClick={(event) => void send("board", !event.isTrusted)}>{step.prompt ? "Soruyu tahtada gör" :
        phase === "repair" ? "Bu kısmı tahtada gör" : "Tahtada anlat"}</button>}
    {step.uploaded && step.prompt && !busy && !board && !conflict &&
      <LessonDictation key={key} draft={draft} edit={edit} />}
    {step.uploaded && phase === "apply" && (
      <button type="button" className="als-brief-reopen !min-h-11" disabled={busy || conflict} onClick={() => void send("help")}>
        Anlamadım, farklı anlat
      </button>
    )}
    {step.uploaded && !step.skipCheck && ["apply", "repair", "retry"].includes(phase) && (
      <button type="button" className="als-brief-reopen !min-h-11" disabled={busy || conflict} onClick={() => void send("defer")}>
        Uygulamayı geç
      </button>
    )}
  </>;
  return (
    <div ref={panel} className="lp-step" onClickCapture={dismissPendingBoard} onKeyDownCapture={dismissPendingBoard}>
      <ExamLessonSteps key={phase} lesson={screen} stepMotion live={block ? { autoplay: false, preferPaper: step.uploaded } : null}
        closeHref={"/deneme-sinavlari/" + prepId}
        toolbar={<>{toolbar}{!step.prompt && !result && !choosing && options}</>}
        guided={{current, total, lead, tools, action: <>
          {actions}
          {step.uploaded && !step.skipCheck && phase === "example" &&
            <button type="button" className="als-secondary !min-h-11" disabled={busy || conflict} onClick={() => void send("defer")}>
              Uygulamayı geç
            </button>}
          {(step.prompt || result) && <div className="als-toolbar !mt-3">{options}</div>}
          {step.general && result && intro?.type === "text" && example?.type === "example" && (
            step.uploaded && !step.deferred && step.outcomes && Object.keys(step.outcomes).length ? (
              <LessonRevisit items={[{
                title: step.concept, prompt: "", text: intro.text, example: example.example,
                status: step.evidence === "after_repair" ? "recovered" :
                  step.evidence === "initial" || step.evidence === "delayed" ? "correct" : "review",
                reason: step.feedback ?? "",
              }]} />
            ) : <details>
              <summary className="als-secondary !min-h-11">Dersi yeniden oku</summary>
              <p>{intro.text}</p><p>{example.example.prompt}</p><p>{example.example.solution}</p>
            </details>
          )}
          {step.general && phase === "transfer" && (
            <a href="/ogretmen">Şimdilik geç · Yanıt vermeden ölçüm yapılmaz</a>
          )}
        </>}} />
      {talk && !parts && <p role="status">Görüşme hazırlanıyor…</p>}
      {talk && parts && step.teacherId && <parts.RealtimeVoiceBar prepId={prepId} lessonAttemptId={attemptId} confirmStart fullscreen
        lessonVoice={teacherCharacter(step.teacherId).voice} onEnded={() => setTalk(false)}
        onTranscript={() => { /* Ara soru değerlendirmeye girmez. */ }} onUpgrade={() => setTalk(false)} />}
      {board && <Board interrupt={ask} suspended={talk} teacher={step.teacherName ?? "Bilge"} data={board} href={path} close={close} />}
    </div>
  );
}
