"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadRealtimeParts, useRealtimeParts } from "@/components/chat/realtime/realtime-lazy";
import { teacherCharacter, TEACHER_CHARACTERS, type TeacherCharacterId } from "@/lib/teacher/characters";
import { LessonDictation } from "./lesson-dictation";
import { Listen } from "./lesson-listen";
import { BoardPlayer } from "@/components/board/board-player";
import { primeBoardAudio, type BoardTrack } from "@/lib/board/audio-loader";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { InlineBoard, PracticeView } from "@/lib/learning/local-practice/types";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { NODE_URL } from "./exam-node/use-node-lifecycle";
import "./practice-steps.css";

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
    const tracks: Record<string, BoardTrack> = {};
    for (const [id, clip] of Object.entries(data.clips)) {
      const bytes = Uint8Array.from(atob(clip.mp3), (c) => c.charCodeAt(0));
      tracks[id] = { durationMs: clip.durationMs, url: URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" })) };
    }
    setAudio(Object.keys(tracks).length ? { tracks } : null);
    return () => {
      Object.values(tracks).forEach((track) => URL.revokeObjectURL(track.url));
    };
  }, [data]);
  return (
    <dialog ref={ref} className="lp-board" aria-label={teacher + " ile tahtada anlatım"}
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
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<{ body: string; id: string } | null>(null);
  const showing = useRef<AbortController | null>(null);
  const panel = useRef<HTMLElement>(null);
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const scroller = article.current;
    // Keyboard changes can arrive after focus. Keep the actual input inside
    // the scrollable area between the header and the fixed action, without
    // scrolling the underlying page or trapping manual scrolling.
    function revealAnswer() {
      const input = scroller?.querySelector("textarea:focus");
      if (!scroller || !input) return;
      const field = input.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      if (field.bottom > bounds.bottom - 12) scroller.scrollTop += field.bottom - bounds.bottom + 12;
      else if (field.top < bounds.top + 12) scroller.scrollTop += field.top - bounds.top - 12;
    }
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(revealAnswer);
    if (scroller) observer?.observe(scroller);
    scroller?.addEventListener("focusin", revealAnswer);
    function resize() {
      if (!viewport || !panel.current || viewport.scale !== 1) return;
      panel.current.style.height = viewport.height + "px";
      panel.current.style.top = viewport.offsetTop + "px";
    }
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    return () => {
      showing.current?.abort();
      observer?.disconnect();
      scroller?.removeEventListener("focusin", revealAnswer);
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, []);
  const phase = step.phase;
  const path = "/deneme-sinavlari/" + prepId + "/dugum/" + nodeId;
  const key = ["cp-practice", attemptId, generationId, step.uploaded ? phase : step.revision].join(":");
  const oldKey = step.uploaded && initial.phase === phase && initial.prompt
    ? ["cp-practice", attemptId, generationId, initial.revision].join(":") : null;
  function edit(text: string) {
    setDraft(text);
    setWarning("");
    try { sessionStorage.setItem(key, text); } catch { setWarning("Taslak bu sekmede saklanamıyor."); }
  }
  function interrupt() {
    showing.current?.abort();
    setTalk(true);
    void loadRealtimeParts().catch(() => {
      setTalk(false);
      setWarning("Sesli görüşme açılamadı. Aynı adımdan devam edebilirsin.");
    });
  }
  const intro = lesson.screens[0]?.blocks[0];
  const example = lesson.screens[1]?.blocks[0];
  const result = phase === "result" || phase === "report";
  useEffect(() => {
    heading.current?.focus();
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
    if (busy || conflict || talk) return;
    // A slow suggested drawing must never lock teaching or reopen over the next step.
    showing.current?.abort();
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
    try {
      const res = await fetch(NODE_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, clientRequestId: requestId }),
        signal: drawing ? AbortSignal.any([drawing.signal, AbortSignal.timeout(6500)]) : AbortSignal.timeout(12000) });
      if (drawing?.signal.aborted) return;
      if (res.status === 409) {
        setConflict(true);
        setWarning("Başka bir kayıt daha önce ulaştı. Yanıtın onun üzerine yazılmadı.");
        return;
      }
      if (res.status === 422) {
        setWarning("Yanıtını güvenle değerlendiremedim. Başka bir ifadeyle tekrar dene.");
        return;
      }
      if (!res.ok) throw new Error("practice_unavailable");
      const data = await res.json();
      if (drawing?.signal.aborted) return;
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
      if (drawing?.signal.aborted) return;
      setWarning(action === "board" ? "Tahta açılamadı. Aynı anlatımı buradan okuyabilirsin." :
        "Kayıt doğrulanamadı. Bu adımı yeniden dene.");
    } finally { if (!drawing) setBusy(false); }
  }

  const spoken = phase === "intro" && intro?.type === "text" ? intro.text :
    phase === "example" && example?.type === "example" ? example.example.prompt + " " + example.example.solution :
    phase === "repair" ? step.feedback : null;
  const file = step.file + " · s. " + step.page;
  const canAsk = step.uploaded && step.teacherId && !step.prompt && !result;
  const ask = canAsk && !busy && !conflict && !talk ? interrupt : undefined;
  return (
    <section ref={panel} className="lp-step" aria-labelledby="lp-title">
      <header>
        <span>{step.teacherName ?? "Bilge"} · {step.concept}</span>
        {step.uploaded && step.teacherId && <button className="lp-change" type="button" aria-expanded={choosing}
          disabled={busy || conflict || talk} onClick={() => setChoosing(!choosing)}>Değiştir</button>}
        <a href={"/deneme-sinavlari/" + prepId} aria-label="Dersi kapat">Kapat</a>
      </header>
      <article ref={article}>
        {choosing && <fieldset disabled={busy || conflict || talk}>
          <legend>Yalnız bu dersin öğretmeni</legend>
          <button type="button" className="lp-open" aria-pressed={!step.override}
            onClick={() => void send("teacher", false, "auto")}>Ders tercihine dön · otomatik</button>
          {TEACHER_CHARACTERS.map(({id, name}) =>
            <button className="lp-open" type="button" key={id} aria-pressed={step.override === id}
              onClick={() => void send("teacher", false, id)}>{name}</button>)}
        </fieldset>}
        {!step.prompt && (step.sourceHref
          ? <ExternalAnchor href={step.sourceHref} icon>{file}</ExternalAnchor>
          : <small>{file}</small>)}
        <h1 id="lp-title" ref={heading} tabIndex={-1}>{titles[phase]}</h1>
        {step.teacherReason && <small>{step.teacherReason}</small>}
        {step.reasonText && <p>{step.reasonText}</p>}
        {step.opening && <p>{step.opening}</p>}
        {step.listen && spoken && !board && !talk && <Listen key={key} text={spoken} position={key + ":sentence"} />}
        {phase === "intro" && intro?.type === "text" && <p>{intro.text}</p>}
        {phase === "example" && example?.type === "example" && <>
          <p><strong>{example.example.prompt}</strong></p><p>{example.example.solution}</p>
        </>}
        {phase === "repair" && !step.uploaded && <p>Yanıtında şu nokta karıştı.</p>}
        {step.feedback && <p>{step.feedback}</p>}
        {step.uploaded && !step.listen && spoken && !board && !talk &&
          <Listen key={key} text={spoken} position={key + ":sentence"} />}
        {ask && <button type="button" className="lp-open" onClick={ask}>Öğretmenle konuş</button>}
        {talk && !parts && <p role="status">Görüşme hazırlanıyor…</p>}
        {talk && parts && step.teacherId && <parts.RealtimeVoiceBar prepId={prepId} confirmStart fullscreen
          lessonVoice={teacherCharacter(step.teacherId).voice} onEnded={() => setTalk(false)}
          onTranscript={() => { /* Ara soru değerlendirmeye girmez. */ }} onUpgrade={() => setTalk(false)} />}
        {step.board && <button type="button" className="lp-open" disabled={busy || conflict || talk} ref={opener}
          onClick={(event) => void send("board", !event.isTrusted)}>{step.prompt ? "Soruyu tahtada gör" :
            phase === "repair" ? "Bu kısmı tahtada gör" : "Tahtada anlat"}</button>}
        {step.general && result && intro?.type === "text" && example?.type === "example" && (
          <details>
            <summary>Dersi yeniden oku</summary>
            <p>{intro.text}</p><p>{example.example.prompt}</p><p>{example.example.solution}</p>
          </details>
        )}
        {step.general && phase === "transfer" && (
          <a href="/ogretmen">Şimdilik geç · Yanıt vermeden ölçüm yapılmaz</a>
        )}
        {step.prompt && <label>{step.prompt}
          <textarea rows={4} maxLength={600} value={draft} disabled={busy || conflict}
            onChange={(event) => edit(event.target.value)} />
        </label>}
        {step.uploaded && step.prompt && !busy && !board && !conflict &&
          <LessonDictation key={key} draft={draft} edit={edit} />}
        {step.uploaded && phase === "apply" && (
          <button type="button" className="lp-open" disabled={busy || conflict} onClick={() => void send("help")}>
            Anlamadım, farklı anlat
          </button>
        )}
        {step.uploaded && !step.skipCheck && ["example", "apply", "repair", "retry"].includes(phase) && (
          <button type="button" className="lp-open" disabled={busy || conflict} onClick={() => void send("defer")}>
            Uygulamayı geç
          </button>
        )}
        {result && <>
          <h2>{step.concept}</h2>
          {!step.deferred && <p>{evidenceText[step.evidence]}</p>}
          {step.outcomes && <ul aria-label="Yanıtların">
            {(["apply", "retry", "transfer"] as const).map(name =>
              <li key={name}>{{apply: "İlk bağımsız yanıt", retry: "Destek sonrası", transfer: "24 saat sonra"}[name]}
                {" · "}{step.outcomes?.[name] === undefined ? "Ölçülmedi" : step.outcomes[name] ? "Doğru" : "Yanlış"}</li>)}
            {step.assisted && <li>Yardım istedin. Bu bir yanlış sayılmadı.</li>}
          </ul>}
          {step.uploaded && <Link prefetch={false} className="lp-open" href="/deneme-sinavlari/olustur?mod=sinavsiz">Yeni konu veya sayfa seç</Link>}
          {step.uploaded && <a className="lp-open" href={"/araclar?ders=" + prepId}>Çalışma Stüdyosu</a>}
          {step.dueAt && <p>Kalıcılığı görmek için <time dateTime={new Date(step.dueAt).toISOString()}>
            {new Date(step.dueAt).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}</time> sonrasında
            ana sayfada farklı bir soru açılacak.</p>}
          <small>Bu sonuç yalnız bu kavramı kapsar.</small>
        </>}
        {warning && <p role="alert">{warning}</p>}
      </article>
      <footer>
        {conflict ? <a href={path}>Güncel adıma dön</a> : result ? <a href="/ogretmen">Ana sayfaya dön</a> :
          <button type="button" disabled={busy || talk || (!!step.prompt && !draft.trim())} aria-busy={busy}
            onClick={() => void send(step.prompt ? "submit" : "next")}>
            {busy ? "Bekle…" : step.prompt ? "Yanıtı kontrol et" : step.skipCheck ? "Ölçmeden bitir" : phase === "repair" ? "Yeni örneği dene" :
              step.uploaded && phase === "intro" ? "Örneği gör" : "Devam et"}
          </button>}
      </footer>
      {board && <Board interrupt={ask} suspended={talk} teacher={step.teacherName ?? "Bilge"} data={board} href={path} close={close} />}
    </section>
  );
}
