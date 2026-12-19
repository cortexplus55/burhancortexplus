"use client";

import { useEffect, useRef, useState } from "react";
import { BoardPlayer } from "@/components/board/board-player";
import { primeBoardAudio, type BoardTrack } from "@/lib/board/audio-loader";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { InlineBoard, PracticeView } from "@/lib/learning/local-practice/types";
import { NODE_URL } from "./use-node-lifecycle";
import "./practice-steps.css";

type Props = { prepId: string; nodeId: string; attemptId: string; generationId: string;
  initial: PracticeView; lesson: PublicLessonV3 };

function Board({ data, close, href }: { data: InlineBoard; close: () => void; href: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [audio, setAudio] = useState<{ tracks: Record<string, BoardTrack> } | null>();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const tracks: Record<string, BoardTrack> = {};
    for (const [id, clip] of Object.entries(data.clips)) {
      const bytes = Uint8Array.from(atob(clip.mp3), (c) => c.charCodeAt(0));
      tracks[id] = { durationMs: clip.durationMs, url: URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" })) };
    }
    setAudio(Object.keys(tracks).length ? { tracks } : null);
    return () => {
      dialog.close();
      Object.values(tracks).forEach((track) => URL.revokeObjectURL(track.url));
    };
  }, [data]);
  return (
    <dialog ref={ref} className="lp-board" aria-label="Bilge ile tahtada anlatım"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      {audio !== undefined && <BoardPlayer teacherName="Bilge" model={data.model} audio={audio}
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
  const [draft, setDraft] = useState("");
  const [board, setBoard] = useState<InlineBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const [conflict, setConflict] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<{ body: string; id: string } | null>(null);
  const phase = step.phase;
  const path = "/deneme-sinavlari/" + prepId + "/dugum/" + nodeId;
  const key = ["cp-practice", attemptId, generationId, step.revision].join(":");
  const intro = lesson.screens[0]?.blocks[0];
  const example = lesson.screens[1]?.blocks[0];
  const result = phase === "result" || phase === "report";
  useEffect(() => {
    heading.current?.focus();
    try { setDraft(sessionStorage.getItem(key) ?? ""); } catch { setDraft(""); }
  }, [key]);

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

  async function send(action: "next" | "board" | "submit" | "help" | "defer", quiet = false) {
    if (busy || conflict) return;
    setBusy(true);
    setWarning("");
    if (action === "board" && !quiet) primeBoardAudio();
    const input = { prepId, nodeId, attemptId, generationId, action: "grade-check", lessonFormat: 3,
      lessonTurn: { revision: step.revision, action },
      ...(action === "submit" ? { checkAnswer: { text: draft.trim() } } : {}) };
    const body = JSON.stringify(input);
    if (pending.current?.body !== body) pending.current = { body, id: crypto.randomUUID() };
    try {
      const res = await fetch(NODE_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, clientRequestId: pending.current.id }), signal: AbortSignal.timeout(12000) });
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
      if (action === "board" && data.board) return setBoard(quiet ? { ...data.board, clips: {} } : data.board);
      if (!data.practice) throw new Error("missing_turn");
      try { sessionStorage.removeItem(key); } catch { /* Only an optional unsent draft. */ }
      setDraft("");
      setStep(data.practice);
      pending.current = null;
    } catch {
      setWarning(action === "board" ? "Tahta açılamadı. Aynı anlatımı buradan okuyabilirsin." :
        "Kayıt doğrulanamadı. Bu adımı yeniden dene.");
    } finally { setBusy(false); }
  }

  const file = step.file + " · s. " + step.page;
  return (
    <section className="lp-step" aria-labelledby="lp-title">
      <header>
        <span>{step.teacherName ?? "Bilge"} · {step.concept}</span>
        <a href={"/deneme-sinavlari/" + prepId} aria-label="Dersi kapat">Kapat</a>
      </header>
      <article>
        {!step.prompt && (step.sourceHref
          ? <a href={step.sourceHref} target="_blank" rel="noopener noreferrer">{file} ↗</a>
          : <small>{file}</small>)}
        <h1 id="lp-title" ref={heading} tabIndex={-1}>{titles[phase]}</h1>
        {step.teacherReason && <small>{step.teacherReason}</small>}
        {step.reasonText && <p>{step.reasonText}</p>}
        {phase === "intro" && intro?.type === "text" && <p>{intro.text}</p>}
        {phase === "example" && example?.type === "example" && <>
          <p><strong>{example.example.prompt}</strong></p><p>{example.example.solution}</p>
        </>}
        {phase === "repair" && !step.uploaded && <p>Yanıtında şu nokta karıştı.</p>}
        {step.feedback && <p>{step.feedback}</p>}
        {step.board && <button type="button" className="lp-open" disabled={busy || conflict} ref={opener}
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
            onChange={(event) => {
              setDraft(event.target.value);
              setWarning("");
              try { sessionStorage.setItem(key, event.target.value); } catch { setWarning("Taslak bu sekmede saklanamıyor."); }
            }} />
        </label>}
        {step.uploaded && phase === "apply" && (
          <button type="button" className="lp-open" disabled={busy || conflict} onClick={() => void send("help")}>
            Anlamadım, farklı anlat
          </button>
        )}
        {step.uploaded && ["example", "apply", "repair", "retry"].includes(phase) && (
          <button type="button" className="lp-open" disabled={busy || conflict} onClick={() => void send("defer")}>
            Uygulamayı geç
          </button>
        )}
        {result && <>
          <h2>{step.concept}</h2>
          {!step.deferred && <p>{evidenceText[step.evidence]}</p>}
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
          <button type="button" disabled={busy || (!!step.prompt && !draft.trim())} aria-busy={busy}
            onClick={() => void send(step.prompt ? "submit" : "next")}>
            {busy ? "Bekle…" : step.prompt ? "Yanıtı kontrol et" : phase === "repair" ? "Yeni örneği dene" : "Devam et"}
          </button>}
      </footer>
      {board && <Board data={board} href={path} close={close} />}
    </section>
  );
}
