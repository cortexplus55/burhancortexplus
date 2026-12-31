"use client";

import { useCallback, useId, useMemo, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowDown, Maximize2, MessageCircle, Minimize2, Pencil, Presentation } from "lucide-react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { describeWork, labScope, needsReview, readLab, writeLab, type LabKind, type LabWork } from "@/lib/lab/review";
import { labPlan, submitLab } from "@/lib/lab/plan";
import { type StudioCache } from "./studio-view";
import { LabCheck, LabComparison } from "./lab-review";
import { notebookLines, notebookPages } from "@/lib/tutor/realtime/notebook-pages";
import { lazy, Suspense } from "react";
import { codeFor, type Project } from "@/lib/lab/code-lab";
import { asksPendulum } from "@/lib/lab/pendulum";
import { historyLabFor } from "@/lib/lab/history-lab";
import { heartLabFor } from "@/lib/lab/heart-atlas";
import { planetLabFor } from "@/lib/lab/planet-lab";
import { asksProjectile } from "@/lib/lab/projectile";
import type { Flight } from "./projectile-lab";
import type { Swing } from "./pendulum-lab";
import { explanationOnly, experimentFor } from "@/lib/lab/lesson-experiment";
import { LessonExperiment, type ExperimentDraft } from "./lesson-experiment";
import { hasLessonVisual, LessonVisual } from "./lesson-visual";
import { BoardFigure } from "@/components/chat/realtime/board-figure";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { boardItems, boardKicker } from "@/lib/tutor/realtime/call-screen";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

const CodeLab = lazy(() => import("./code-lab").then(m => ({default:m.CodeLab})));
const ProjectileLab = lazy(() => import("./projectile-lab").then(m => ({default:m.ProjectileLab})));
const PendulumLab = lazy(() => import("./pendulum-lab").then(m => ({default:m.PendulumLab})));
const HeartAtlas = lazy(() => import("./heart-atlas").then(m => ({default:m.HeartAtlas})));
const HistoryLab = lazy(() => import("./history-lab").then(m => ({default:m.HistoryLab})));
const PlanetLab = lazy(() => import("./planet-lab").then(m => ({default:m.PlanetLab})));

type BoardProps = {
  prepId?: string | null;
  lessonAttemptId?: string;
  board: LessonBoard;
  onPoint?: (step: string) => void;
  onLeaveStudio?: () => void;
  selected?: string | null;
  status?: ReactNode;
  open: boolean;
  waiting: boolean;
  toggleRef: Ref<HTMLButtonElement>;
  onToggle: () => void;
};

/** Kavram kartında zaten var olan kısa akışları sırayla yaz. Cümlelerden yeni bir ilişki türetme. */
function Concept({ text }: { text: string }) {
  const steps = text.split(/\s+→\s+/u).map(part => part.trim());
  if (steps.length >= 2 && steps.length <= 4 && steps.every(part => /^[\p{L}\p{N} ,’'-]{1,42}$/u.test(part))) {
    return (
      <ol className="cx-call-flow" aria-label="Akış">
        {steps.map((step, index) => (
          <li key={index}>{index > 0 && <ArrowDown size={23} aria-hidden="true" />}{step}</li>
        ))}
      </ol>
    );
  }
  return <p className="cx-call-board-body"><RichBody text={text} inline /></p>;
}

export function RealtimeCallBoard(props: BoardProps) {
  const base = labScope(useStudentShellAccount()?.draftScope, props.prepId ?? "_voice");
  const scope = base && props.lessonAttemptId ? base + ":" + props.lessonAttemptId : base;
  // Keep in-memory work and persisted drafts under the same account boundary.
  return <ScopedBoard key={scope + ":" + props.board.key} {...props} scope={scope} />;
}

/** Aynı soru boyunca tek defter. Kullanıcının okuduğu satırı yeni bir ses parçasıyla kaydırma. */
function ScopedBoard({ scope, prepId, lessonAttemptId, board, onPoint, onLeaveStudio, selected, open, waiting, toggleRef, onToggle, status }: BoardProps & {scope:string}) {
  const { card, question, spoken } = board;
  const title = card?.title ?? question;
  const match = card?.match;
  const matchId = useId();
  const panelId = useId();
  // An explicit new subject or date takes precedence over a prior card.
  const direct = /faiz/iu.test(question) || heartLabFor(question) || historyLabFor(question, "")
    || asksProjectile(question) || asksPendulum(question);
  const subject = direct ? "" : title;
  const topic = question + " " + subject;
  const canExplore = !explanationOnly(question) && process.env.NEXT_PUBLIC_BILGE_LABS === "on" && board.complete !== false && onPoint &&
    !/cevabı (?:verme|söyleme)|ipucu|ben çözeyim/u.test(topic.toLocaleLowerCase("tr"));
  const experiment = canExplore ? experimentFor(question, title, card?.body ?? "", board.policyContext) : null;
  const code = canExplore && codeFor(topic);
  const projectile = canExplore && asksProjectile(topic);
  const pendulum = canExplore && asksPendulum(topic);
  const space = canExplore && planetLabFor(question,subject);
  const heart = canExplore && heartLabFor(topic);
  const history = canExplore && historyLabFor(question,subject);
  const lab = code || projectile || pendulum || space || heart || history || experiment;
  const kind: LabKind | null = code ? null : projectile ? "projectile" : pendulum ? "pendulum" : history ? null : heart ? "heart" : space ? "sky" : experiment;
  const [review, setReview] = useState<LabKind|null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const latestWork = useRef<LabWork | null>(null);
  const plan = labPlan(useStudentShellAccount()?.draftScope, prepId);
  const changed = useRef(false);
  const attempt = useRef<string | undefined>(undefined);
  const [synced, setSynced] = useState(false);
  function remember(work: LabWork | null) {
    // Retrying returns to the prediction stage. Preserve an unresolved
    // review until the student actually answers it.
    if (!work) {
      changed.current = false;
      latestWork.current = null;
      setChecked(false);
      return;
    }
    changed.current = true;
    setSynced(false);
    // A slider movement replaces the measurement, not the earlier prediction.
    if (!work.prediction && latestWork.current?.kind === work.kind && latestWork.current.prediction && review === work.kind) {
      work = { ...work, prediction: latestWork.current.prediction };
    }
    latestWork.current = work;
    const pending = needsReview(work, review === work.kind);
    setChecked(false);
    setReview(pending ? work.kind : null);
    if (scope) setSaved(writeLab(scope,work,pending));
  }
  const [flight, setFlight] = useState<Flight|null>(null);
  const [swing, setSwing] = useState<Swing|null>(null);
  const [project, setProject] = useState<Project|null>(null);
  const [exploring, setExploring] = useState<boolean|null>(null);
  const [observation, setObservation] = useState("");
  const cache = useMemo<StudioCache>(()=>({
    scope, session:new Map(),
    onSummary(summary,saved) { setObservation(summary); setSaved(saved); }
  }),[scope]);
  function record(step: string) {
    setObservation(step);
    select(step);
  }
  const [draft, setDraft] = useState<ExperimentDraft | null>(null);
  // A voice turn can finish after mounting. Resolve the final model when
  // opening it, never while the teacher is still speaking.
  const openedKind = useRef<LabKind|null>(null);
  const restoreWork = useCallback(() => {
    if (kind && openedKind.current !== kind) {
      openedKind.current = kind;
      const restored = readLab(scope, kind);
      if (restored) {
        const { work } = restored;
        latestWork.current = work;
        attempt.current = restored.attempt;
        setReview(restored.review ? work.kind : null);
        setObservation(describeWork(work));
        // The original prediction describes the initial change, not a later slider position.
        if (work.kind === "pendulum") setSwing({ ...work, prediction: "" });
        else if (work.kind === "projectile") setFlight({ ...work, prediction: "" });
        else if (work.kind!=="heart" && work.kind!=="sky") setDraft({ ...work, prediction: "" });
      }
    }
  }, [kind, scope]);
  useLayoutEffect(()=>{
    if (open && board.complete && board.automatic && lab && exploring === null) {
      restoreWork();
      setExploring(true);
    }
  }, [open, board.complete, board.automatic, lab, exploring, restoreWork]);
  const lessonScroll = useRef(0);
  function toggleLab() {
    if (!exploring) {
      lessonScroll.current = panel.current?.scrollTop ?? 0;
      restoreWork();
    }
    if (exploring) {
      const work = latestWork.current;
      if (plan && changed.current && work && work.kind === kind) {
        const id = crypto.randomUUID();
        attempt.current = id;
        changed.current = false;
        const time = Date.now();
        setSaved(writeLab(scope, work, review === kind, id, time));
        void submitLab(plan, { type: "finish", attempt: id, time, lessonAttemptId, work })
          .then(ok => { if (attempt.current === id) setSynced(ok); });
      }
      setSelection(null);
      onLeaveStudio?.();
    }
    setExploring(!exploring);
    setZoom(1);
  }
  const [zoom, setZoom] = useState(1);
  const expanded = zoom > 1;
  const pinch = useRef<{ start: number; zoom: number } | null>(null);
  const visual = hasLessonVisual(board);
  const [starts, setStarts] = useState([0]);
  const [pinnedRow, setPinnedRow] = useState<number | null>(null);
  const [local, setSelection] = useState<string | null>(null);
  const selection = selected === undefined ? local : selected;
  function select(step: string) {
    setSelection(step);
    onPoint?.(step);
  }
  const panel = useRef<HTMLElement>(null);
  const follow = useRef(true);
  const scroll = useRef(0);
  const lines = card ? (card.kind === "summary" ? boardItems(card) : []) : notebookLines(spoken);

  const markedRow = selection ? lines.findIndex(line => line.trim().slice(0, 160) === selection.trim().slice(0, 160)) : -1;
  const page = pinnedRow === null ? starts.length - 1 : Math.max(0, starts.findLastIndex(start => start <= pinnedRow));
  const first = starts[page];
  const last = starts[page + 1] ?? lines.length;
  useLayoutEffect(() => {
    const paper = panel.current;
    const list = paper?.querySelector<HTMLOListElement>(".cx-call-board-list");
    if (!open || !paper || !list || visual || exploring || expanded) {
      setStarts(current => current.length === 1 ? current : [0]);
      return;
    }
    let active = true;
    const fit = () => {
      if (!active || !paper.clientHeight) return;
      const rows = Array.from(list.children) as HTMLElement[];
      const available = paper.getBoundingClientRect().bottom - list.getBoundingClientRect().top
        - paper.scrollTop - (parseFloat(getComputedStyle(paper).paddingBottom) || 0) - 8;
      list.dataset.measuring = "";
      const heights = rows.map(row => row.getBoundingClientRect().height);
      delete list.dataset.measuring;
      const next = notebookPages(heights, available, parseFloat(getComputedStyle(list).rowGap) || 0);
      setStarts(prev => prev.join() === next.join() ? prev : next);
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(paper);
    void document.fonts?.ready.then(fit);
    return () => { active = false; observer?.disconnect(); };
  }, [card, spoken, open, visual, expanded, exploring]);
  useLayoutEffect(() => {
    if (open && panel.current) panel.current.scrollTop = scroll.current;
  }, [open]);

  useLayoutEffect(() => {
    follow.current = true;
    setPinnedRow(null);
    scroll.current = 0;
  }, [card?.id]);
  useLayoutEffect(() => {
    if (markedRow >= 0) setPinnedRow(markedRow);
  }, [markedRow]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (node && exploring) return;
    if (node && starts.length > 1) node.scrollTop = 0;
    else if (node && spoken && follow.current && !expanded) node.scrollTop = node.scrollHeight;
  }, [spoken, card, open, expanded, page, starts, exploring]);
  useLayoutEffect(() => {
    if (panel.current && exploring !== null) {
      panel.current.scrollTop = exploring ? 0 : lessonScroll.current;
    }
  }, [exploring]);

  return (
    <div className="cx-call-topic" data-open={open} data-expanded={open && expanded}>
      <div className="cx-call-board-tools">
        {status}
        {open && (
          <button
            type="button"
            className="cx-call-board-zoom"
            aria-label={expanded ? "Tahtayı küçült" : "Tahtayı büyüt"}
            aria-controls={panelId}
            onClick={() => setZoom(expanded ? 1 : 1.25)}
          >
            {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
          </button>
        )}
        <button
          type="button"
          ref={toggleRef}
          className="cx-call-toggle"
          aria-expanded={open}
          aria-label={open ? "Sohbet · Tahtayı kapat" : undefined}
          title={open ? "Sohbeti göster" : "Tahtaya dön"}
          aria-controls={open ? panelId : undefined}
          aria-describedby={open && match ? matchId : undefined}
          onClick={onToggle}
        >
          {open ? (
            <><MessageCircle size={18} aria-hidden="true" /> Sohbet</>
          ) : (
            <>
              <Presentation size={18} aria-hidden="true" />
              <span>{match ? "Kaynağı ve tahtayı gör" : "Tahtayı aç"}</span>
              <small className="cx-call-sr">{match ? match.name + (match.page ? " · s. " + match.page : "") : title}</small>
            </>
          )}
        </button>
      </div>
      {open && (
        <aside
          id={panelId}
          ref={panel}
          className="cx-call-board"
          tabIndex={0}
          data-kind={card?.kind ?? "spoken"}
          data-visual={visual}
          data-studio={!!lab && !!exploring}
          style={{ fontSize: zoom + "rem" }}
          onTouchStart={(event) => {
            const [a,b] = Array.from(event.touches);
            if (a && b) pinch.current = { start: Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY), zoom };
          }}
          onTouchMove={(event) => {
            const [a,b] = Array.from(event.touches);
            const gesture = pinch.current;
            if (!a || !b || !gesture?.start) return;
            const ratio = Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY) / gesture.start;
            setZoom(Math.min(2.25, Math.max(1, Math.round(gesture.zoom * ratio * 20) / 20)));
          }}
          onTouchCancel={() => { pinch.current = null; }}
          onTouchEnd={() => { pinch.current = null; }}
          aria-label="Ders tahtası"
          onScroll={({ currentTarget: node }) => {
            scroll.current = node.scrollTop;
            follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 12;
          }}
        >
          <span className="cx-call-board-kicker cx-call-sr">{card ? boardKicker(card.kind) : "TAHTA · ADIMLAR"}</span>
          <div className="cx-lesson-paper" style={expanded ? {width: Math.round(zoom * 100) + "%"} : undefined}>
          <h3 className="cx-call-board-title"><span><RichBody text={title} inline /></span></h3>
          {card && question && title.trim() !== question && (
            <p className="cx-call-question"><RichBody text={question} inline /></p>
          )}
          {lab && (
            <button type="button" className="cx-call-chip" aria-expanded={!!exploring}
              onClick={toggleLab}>
              {exploring ? "Derse devam et" : code ? project ? "Koduma dön" : "Kodla dene" : draft || swing || flight || observation ? "Deneyime dön" : "Deneyerek gör"}
            </button>
          )}
          {lab && !exploring && observation && <p role="status" className="cx-call-question">Son çalışman · {observation}</p>}
          {lab && !exploring && observation && latestWork.current && <LabComparison work={latestWork.current}/>}
          {lab && !exploring && observation && review && review === kind && <LabCheck kind={review} solved={choice => {
            const work = latestWork.current;
            if (scope && kind) {
              const current = work ?? readLab(scope, kind)?.work;
              const id = attempt.current;
              if (current) setSaved(writeLab(scope, current, false, id));
              if (plan && id) void submitLab(plan, { type: "answer", attempt: id, choice })
                .then(ok => { if (attempt.current === id) setSynced(ok); });
            }
            setReview(null); setChecked(true);
          }} />}
          {lab && !exploring && observation && checked && <p role="status">Doğru. Kaldığın yerden devam edebilirsin.</p>}
          {lab && !exploring && saved !== null && <small>{synced ? "Çalışma yoluna kaydedildi · Ücretsiz" :
            plan && saved && attempt.current ? "Bu cihaza kaydedildi. Çalışma yoluna kayıt henüz doğrulanmadı." :
            saved ? review ? (prepId ? "Bu cihazdaki çalışma yoluna bir tekrar eklendi." : "Bu cihazda bir tekrar sorusu hazır.") : "Deney bu cihazda 7 gün saklanır."
            : "Deney bu cihaza kaydedilemedi."}</small>}
          {lab && exploring ? <Suspense fallback={<p role="status">Çalışma açılıyor…</p>}>
            {code ? <CodeLab prepId={prepId} initial={code} draft={project} onSave={setProject} onPoint={record} /> :
              projectile ? <ProjectileLab draft={flight} onSave={next => { setFlight(next); remember(next && {kind:"projectile", ...next}); }} onPoint={record} /> :
              pendulum ? <PendulumLab draft={swing} onSave={next => { setSwing(next); remember(next && {kind:"pendulum", ...next}); }} onPoint={record} /> :
              history ? <HistoryLab cache={cache} key={question} topic={topic} onPoint={record} /> :
              heart ? <HeartAtlas onPrediction={prediction=>remember({kind:"heart",prediction})} cache={cache} key={question} topic={topic} onPoint={record} /> :
              space ? <PlanetLab onPrediction={prediction=>remember({kind:"sky",prediction})} cache={cache} key={question} topic={topic} onPoint={record} /> :
              experiment ? <LessonExperiment key={experiment} kind={experiment} draft={draft} onSave={next => { setDraft(next); remember(next); }} onPoint={record} /> : null}
          </Suspense> :
            visual ? <LessonVisual board={board} onPoint={onPoint} selected={selected} /> : <>
          <BoardFigure board={board} />
          {card?.kind === "formula" ? (
            <button type="button" className="cx-call-board-formula cx-lesson-line" aria-pressed={selection?.trim().slice(0, 160) === card.body.trim().slice(0, 160)} onClick={() => select(card.body)}><UnicodeFormulaText text={card.body} /></button>
          ) : card?.kind === "concept" ? (
            <div className="cx-lesson-concept" data-selected={selection?.trim().slice(0, 160) === card.body.trim().slice(0, 160)}>
              <Concept text={card.body} />
              {onPoint && <button type="button" aria-label="Kavramı işaretle" onClick={() => select(card.body)} />}
            </div>
          ) : lines.length ? (
            <>
            <ol className="cx-call-board-list">
              {lines.map((line, index) => {
                const writing = !card && waiting && index === lines.length - 1;
                return (
                  <li key={index} data-outside={index < first - 1 || index >= last || undefined}
                    data-carry={index === first - 1 || undefined} aria-current={writing ? "step" : undefined}>
                    <span className="cx-call-board-number" aria-hidden="true">{index + 1}</span>
                    <button type="button" className={"cx-lesson-line" + (/^\$[^$]+\$$/u.test(line) ? " cx-call-board-formula" : "")}
                      aria-pressed={index === markedRow} onClick={() => select(line)}>
                      <UnicodeFormulaText text={line} />
                      {writing && <Pencil className="cx-call-board-pencil" size={14} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ol>
            {starts.length > 1 && <nav className="cx-notebook-pages" aria-label="Defter sayfaları">
              <button type="button" className="cx-call-chip" disabled={!page} onClick={() => setPinnedRow(starts[page - 1])}>Önceki</button>
              <span aria-live="polite">{page + 1} / {starts.length}</span>
              <button type="button" className="cx-call-chip" disabled={page + 1 >= starts.length}
                onClick={() => setPinnedRow(page + 2 === starts.length ? null : starts[page + 1])}>Sonraki</button>
            </nav>}
            </>
          ) : waiting ? <p className="cx-call-board-body" role="status">Açıklama hazırlanıyor…</p> : null}
          </>}
          </div>
          {match && (
            <p className="cx-call-match" id={matchId} title={match.name}>
              <span>Eşleşen belge · {match.name}</span>{match.page ? " · s. " + match.page : ""}
            </p>
          )}
        </aside>
      )}
    </div>
  );
}
