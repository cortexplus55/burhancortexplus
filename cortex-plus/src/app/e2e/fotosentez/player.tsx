"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import Link from "next/link";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import { BoardPlayer } from "@/components/board/board-player";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { assess, board, currentPhase, delay, home, identity, initial, key, lesson, lessonHref,
  prompts, resume, submit, tutorSignals, type Focus, type State } from "./lesson";
import "./style.css";

const audio = { boardId: identity.prepId, token: "local", endpoint: "/api/e2e/fotosentez" };
const source = <ExternalAnchor className="photo-source" href={identity.document} icon>
  Fotosentez · PDF s. 1 · §3
</ExternalAnchor>;

function Whiteboard({ focus, close }: { focus?: Focus; close: () => void }) {
  const model = useMemo(() => board(focus), [focus]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="photo-board" ref={dialog} aria-label="Bilge ile yaprağın rengi"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <BoardPlayer model={model} teacherName="Bilge" audio={audio} closeHref={lessonHref} onClose={close}
      returnLabel="Derse dön" notice="Fotosentez · s. 1 · Klorofil · Örnek ses" />
  </dialog>;
}

// Aynı belge içinde yalnız sabit #tahta konumu açılır. Dışarıdan dönüş adresi okunmaz.
export function Photosynthesis({ daily = false }: { daily?: boolean }) {
  const [state, setState] = useState<State>(initial);
  const [loaded, setLoaded] = useState(false);
  const [show, setShow] = useState(false);
  const [warning, setWarning] = useState("");
  const [now, setNow] = useState(0);
  const [unclear, setUnclear] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const phase = currentPhase(state, now);

  useEffect(() => {
    function restore() {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved?.answers && typeof saved.draft === "string" &&
            ["lesson", "apply", "repair", "retry", "result"].includes(saved.phase)) setState(saved);
        }
      } catch { setWarning("Yerel kayıt okunamadı."); }
      setNow(Date.now());
      setLoaded(true);
    }
    const hash = () => {
      setShow(!daily && location.hash === "#tahta");
      if (!location.hash) requestAnimationFrame(() => opener.current?.focus());
    };
    restore();
    hash();
    window.addEventListener("hashchange", hash);
    window.addEventListener("popstate", hash);
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", restore);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("popstate", hash);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", restore);
    };
  }, [daily]);
  useEffect(() => {
    if (!state.completedAt || state.answers.tomorrow) return;
    const ms = state.completedAt + delay - Date.now();
    if (ms <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), ms + 1);
    return () => clearTimeout(timer);
  }, [state.completedAt, state.answers.tomorrow]);
  useEffect(() => { if (loaded) title.current?.focus(); }, [phase, loaded]);
  function save(next: State) {
    setState(next);
    setUnclear(false);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setWarning("");
    } catch { setWarning("Bu cihazda kaydedilemedi. Sayfayı açık tut."); }
  }
  useEffect(() => {
    if (!loaded || daily || state.started || state.phase !== "lesson") return;
    save({ ...state, started: true });
    if (!location.hash) openBoard();
  }, [loaded, daily, state]);
  function openBoard() {
    primeBoardAudio();
    history.pushState({ photoBoard: true }, "", lessonHref + "#tahta");
    setShow(true);
  }
  function close() {
    if (history.state?.photoBoard) history.back();
    else history.replaceState(history.state, "", lessonHref);
    setShow(false);
    requestAnimationFrame(() => opener.current?.focus());
  }
  const launch = <button type="button" className="photo-link" ref={opener} onClick={openBoard}>
    {phase === "repair" ? "Bu ayrımı tahtada gör" : "Tahtada gör"}
  </button>;
  const mistake = tutorSignals(state).openMistakes[0];
  if (!loaded) return <p role="status">Ders açılıyor…</p>;
  const applying = phase === "apply" || phase === "retry" || phase === "tomorrow";
  return <main className="photo" data-phase={phase}>
    {warning && <p role="alert">{warning} <button onClick={() => save(state)}>Yeniden dene</button></p>}
    {show && <Whiteboard focus={phase === "repair" ? state.focus : undefined} close={close} />}
    {!daily && phase === "lesson" ? (
      <ExamNodeSession {...identity} kind="lesson" prepTitle="Fotosentez" resumeEnabled initialResume={resume}
        preview={{ toolbar: <>{source}{launch}</>, close: () => location.assign(home),
          finish: () => save({ ...state, phase: "apply" }) }} />
    ) : <article className="photo-page">
      <header><span>Bilge · {daily ? "Bugünün dersi" : "Fotosentez"}</span>{source}</header>
      {daily ? <>
        <svg viewBox="0 0 330 160" aria-hidden="true" className="photo-leaf">
          <g fill="none" strokeLinecap="round" strokeWidth="3">
            <path stroke="#53e5c2" fill="#155352" d="M103 134Q123 48 261 40Q224 146 103 134Z" />
            <path stroke="#81f5cb" d="M85 146L235 57M149 108L158 83M149 108L184 112M189 84L197 68M189 84L214 86" />
            <path stroke="#ff9395" d="M40 27L126 86l-3-11m3 11l-12 1" />
            <path stroke="#91bcff" d="M73 19L143 73l-3-11m3 11l-12 1" />
            <path stroke="#53e5c2" d="M167 66L215 12l-13 4m13-4l-2 13" />
          </g>
        </svg>
        <h1 ref={title} tabIndex={-1}>{phase === "tomorrow" ? "Dün öğrendiğini yeni bir durumda dene" : lesson.title}</h1>
        <p>Yaprağa gelen ışığın hangi kısmı gözüne ulaşır? Bir çizim ve bir fotoğraf örneğiyle keşfet.</p>
        <footer><Link className="photo-cta" href={lessonHref} onClick={() => { if (!state.started && phase === "lesson") primeBoardAudio(); }}>
          {phase === "lesson" && !state.started ? "Derse başla" : phase === "tomorrow" ? "Yeni örneği aç" : phase === "result" ? "Sonucu gör" : "Kaldığın yerden devam et"}
        </Link></footer>
      </> : applying ? <>
        <span className="photo-tag">{phase === "apply" ? "Sıra sende" : phase === "retry" ? "Yeni durum" : "Ertesi gün · Yeni uygulama"}</span>
        <h1 ref={title} tabIndex={-1}>{prompts[phase]}</h1>
        <label htmlFor="why">Kendi cümlelerinle açıkla</label>
        <textarea id="why" value={state.draft} maxLength={600} rows={5}
          onChange={(event) => save({ ...state, draft: event.target.value })} />
        {unclear && <p role="status">Bu yanıtı güvenle değerlendiremedim. Rengi, ışığın izlediği yolu ve sonucu birlikte açıkla.</p>}
        <footer><button className="photo-cta" disabled={!state.draft.trim()} onClick={() => {
          if (assess(phase, state.draft) === "unclear") setUnclear(true);
          else save(submit(state, phase, Date.now()));
        }}>Yanıtı kontrol et</button></footer>
      </> : phase === "repair" ? <>
        <span className="photo-tag">Kısa tekrar</span>
        <h1 ref={title} tabIndex={-1}>{state.focus === "absorb" ? "Soğurulan ışık nereye gider?" : "Göze ne kadar ışık gelir?"}</h1>
        <blockquote>{mistake?.wrongAnswer}</blockquote>
        <p>{state.focus === "absorb" ? "Klorofil kırmızı ışığın çoğunu soğurur. Bu yüzden gözümüze az kırmızı ışık geri döner." :
          "Yaprağın parlaklığı, gözümüze ulaşan ışığa bağlıdır. Az ışık yansıdığında yaprak koyu görünür."}</p>
        {launch}
        <footer><button className="photo-cta" onClick={() => save({ ...state, phase: "retry" })}>Yeni durumda dene</button></footer>
      </> : <>
        <span className="photo-tag">Ders tamamlandı</span>
        <h1 ref={title} tabIndex={-1}>{mistake ? "Işığın yolunu yeniden incele" : state.answers.tomorrow ?
          "Yeni durumda da doğru açıkladın" : state.answers.retry ? "Tekrar sonrası doğru açıkladın" : "İlk uygulaman doğru"}</h1>
        <p>{mistake ? "Soğurma ve yansıma ayrımı hâlâ açık." : "Gözümüze gelen ışık, gördüğümüz rengi ve parlaklığı belirler."}</p>
        <p>{state.answers.tomorrow ? "Gecikmeli uygulama kaydedildi. Bu sonuç yalnız bu kavrama ait." :
          "Kalıcılığı henüz ölçmedik. Bir gün sonra farklı bir örneği ipucusuz açıkla."}</p>
        {Object.entries(state.answers).map(([id, entry]) => <details key={id}>
          <summary>{id === "apply" ? "İlk yanıt" : id === "retry" ? "Tekrar" : "Ertesi gün"} · {entry.correct ? "Doğru" : "Tekrar gerekli"}</summary>
          <p>{entry.text}</p>
        </details>)}
        <footer><Link className="photo-cta" href={home}>Günlük plana dön</Link></footer>
      </>}
    </article>}
  </main>;
}

export function Quiz() {
  return <ExamNodeSession prepId={identity.prepId} nodeId="test" kind="quiz" prepTitle="Fotosentez"
    topicLabel={identity.topicLabel} resumeEnabled preview={{ close: () => location.assign(home), finish: () => location.assign(home) }} />;
}
