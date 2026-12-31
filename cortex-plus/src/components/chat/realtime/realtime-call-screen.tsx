"use client";

import { PracticeTools } from "./practice-tools";
import { languagePractice } from "@/lib/tutor/realtime/language-practice";
import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AudioLines, BookOpen, Camera, ChevronDown, Ellipsis, Keyboard, Mic, MicOff, Pause, Play, RotateCcw, Square, PhoneOff, X, Captions } from "lucide-react";
import { TeacherFace } from "@/components/chat/teacher-v3/teacher-face";
import { MicBars, PushToTalk } from "./push-to-talk";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { GENERAL_CONTEXT_LABEL } from "@/lib/mobile/teacher-context";
import { TEACHER_CHARACTERS } from "@/lib/teacher/characters";
import { REPHRASE_LINE, RESUME_SOLUTION } from "@/lib/tutor/realtime/lesson-point";
import { currentPhrase, visibleLesson } from "@/lib/tutor/realtime/board-pages";
import type { BoardCard } from "@/lib/tutor/realtime/config";
import {
  CALL_CHIPS,
  CALL_COPY,
  VOICE_BETA,
  VOICE_BETA_LABEL,
  type CallLines,
} from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import "@/styles/realtime-call.css";
import "@/styles/lesson-controls.css";
import "@/styles/lesson-visual.css";

/*
  Tam ekran sesli görüşme (11 Aralık 2026, T-3): uygulamada ve 768 px'e kadar web'de "Konuş" bu ekranı açar; masaüstünde
  bugünkü ince çubuk. Çizim bileşeni: oturum, istekler ve durum ses çubuğunun kancasında (`useRealtimeTutor`); "Sohbete
  küçült" bu ekranı kapatır ama görüşme SÜRER (çubuk sohbette kalır, dokununca geri gelir).

  Başlamadan önce ayarlar, öğretmen ve ücret görünür. Canlı satırlar ve tahta aynı kancayı kullanır.
  Tahta yalnızca görünümü değiştirir. Esc önce tahtayı kapatır, sonra görüşmeyi küçültür.
*/

export type CallScreenProps = {
  prepId?: string | null;
  lessonAttemptId?: string;
  deckPanel?: ReactNode;
  deckShortcut?: ReactNode;
  preview?: {
    cost: string;
    detail: string;
    selection: "pending" | "ready" | "failed";
    selectionNote?: string | null;
    budget?: { minutes: number; credits: number; onChange: (minutes: number) => void };
    onStart: () => void;
  };
  tutor: RealtimeTutorController;
  characterName: string;
  teacherFace?: boolean;
  sourceLabel?: string | null;
  clockLine: string;
  /** Üst satırın altındaki tek satır (yeniden bağlanma, sessizlik, son 15 sn, kısa uyarı). */
  notice: string | null;
  /** Sessizlik uyarısında "Devam et". */
  idleWarning: boolean;
  lines: CallLines;
  previousMessages?: readonly { role: "assistant" | "user"; content: string }[];
  pointedStep?: string | null;
  onPoint?: (step: string | null) => void;
  boardPreference?: { closed: string | null; setClosed: (value: string | null) => void };
  card: BoardCard | null;
  settings: ReactNode;
  onMinimize: () => void;
  onType: () => void;
  onPhoto: () => void;
  onEnd: () => void;
  /** Hediye bitti ya da hak yok: görüşmenin üstünde pencere (kredili devam ya da kapanış). */
  overlay?: ReactNode;
};

type CallMode = "connecting" | "listening" | "thinking" | "speaking";

function callMode(tutor: RealtimeTutorController): CallMode {
  if (tutor.reconnecting || tutor.status === "connecting" || tutor.status === "idle") return "connecting";
  if (tutor.status === "speaking") return "speaking";
  if (tutor.status === "thinking") return "thinking";
  return "listening";
}

/** Seçim oturuma aittir. Yanıtta gerçekten eşleşen belge ayrıca tahtada gösterilir. */
function CallSource({ label }: { label?: string | null }) {
  if (!label?.trim()) return null;
  return (
    <div className="cx-call-source">
      <BookOpen size={14} aria-hidden="true" />
      <span title={label}>Kaynak · {label}</span>
    </div>
  );
}

/** Odak tuzağı: Tab ve Shift+Tab kökün içinde döner. */
function trapFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab") return;
  const root = event.currentTarget;
  const focusable = Array.from(
    root.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
  ).filter((element) => element.offsetParent !== null || element === document.activeElement);
  if (!focusable.length) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function RealtimeCallScreen(props: CallScreenProps) {
  const { tutor, lines, preview, card } = props;
  const practice = languagePractice((lines.recent ?? []).filter(row => row.final && !row.uncertain && !row.interrupted));
  const chips = practice?.chips.length ? practice.chips : CALL_CHIPS;
  const practicing = process.env.NEXT_PUBLIC_BILGE_LABS === "on" && practice?.active && !props.deckPanel;
  const board = practicing || (props.deckPanel && !props.deckShortcut) ? null : visibleLesson(lines, card);
  const [more, setMore] = useState(false);
  const [captions, setCaptions] = useState(true);
  const moreRef = useRef<HTMLButtonElement>(null);
  const closeTools = () => {
    setMore(false);
    moreRef.current?.focus({ preventScroll: true });
  };
  const [opened, setOpened] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const dismissed = props.boardPreference ? props.boardPreference.closed : closed;
  const open = !!board && dismissed !== board.key && (board.automatic || opened === board.key);
  const [away, setAway] = useState(false);
  const [sound, setSound] = useState<"quiet" | "speech" | "unavailable">("quiet");
  const micState = useRef(tutor.getListeningState);
  micState.current = tutor.getListeningState;
  useEffect(() => {
    if (tutor.status !== "listening" || tutor.muted || tutor.reconnecting) return;
    const poll = () => setSound(micState.current?.() ?? "quiet");
    poll();
    const id = window.setInterval(poll, 100);
    return () => window.clearInterval(id);
  }, [tutor.status, tutor.muted, tutor.reconnecting]);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const lastBottom = useRef<number | null>(null);
  function followTranscript(node: HTMLDivElement) {
    node.scrollTop = node.scrollHeight;
    lastBottom.current = node.scrollTop;
  }
  // Altyazı ile döküm aynı sözleri gösterir. İkisinin kaydırma konumu bağımsızdır.
  const savedScroll = useRef(0);
  const toggleBoard = () => {
    if (!board) return;
    setMore(false);
    setOpened(open ? null : board.key);
    (props.boardPreference?.setClosed ?? setClosed)(open ? board.key : null);
    toggleRef.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const node = transcript.current;
    if (!node) return;
    if (open || following.current) followTranscript(node);
    else node.scrollTop = savedScroll.current;
  }, [lines, open, away, card, sound, tutor.answerPreview, tutor.hearingPreview]);
  useEffect(() => {
    const node = transcript.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (open || following.current) followTranscript(node);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [preview, open]);
  const mode = callMode(tutor);
  const inPreview = !!preview;
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const live = !tutor.reconnecting && (tutor.status === "listening" || tutor.status === "thinking" || tutor.status === "speaking");
  const canInterrupt = mode === "speaking" || mode === "thinking";

  // Açılınca odak "Sohbete küçült"e; alt çubuk ve sayfa kaydırması gizlenir.
  useEffect(() => {
    minimizeRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    root.classList.add("cx-call-open");
    return () => root.classList.remove("cx-call-open");
  }, [inPreview]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      // The settings dialog handles its own Escape, including focus restoration.
      if (event.currentTarget.querySelector(".cx-rv-settings-panel")) return;
      event.preventDefault();
      if (more) closeTools();
      else if (open && !props.overlay) toggleBoard();
      else props.onMinimize();
      return;
    }
    trapFocus(event);
  };

  const ringKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat && canInterrupt) tutor.interrupt();
    }
  };

  const previous = props.previousMessages ?? [];
  const latest = previous.at(-1);
  const character = props.teacherFace && TEACHER_CHARACTERS.find((entry) => entry.name === props.characterName);
  if (preview) {
    const firstQuestion = preview.selection === "ready" && !latest && props.sourceLabel === GENERAL_CONTEXT_LABEL;
    return typeof document === "undefined" ? null : createPortal(
      <div {...studioScreen(7)} className="cx-call" data-state="preview" role="dialog" aria-modal="true" aria-label="Sesli öğretmen" onKeyDown={onKeyDown}>
        <header className="cx-call-top">
          <button ref={minimizeRef} type="button" className="cx-call-icon" aria-label="Sohbete dön" onClick={props.onMinimize}>
            <ChevronDown aria-hidden="true" />
          </button>
          <span className="cx-call-who cx-call-name">Sesli öğretmen</span>
          <div className="cx-call-settings">{props.settings}</div>
        </header>
        <div className="cx-call-preview" role="region" aria-label="Görüşme bilgileri" tabIndex={0}>
          {character && preview.selection !== "pending" ? <TeacherFace character={character} size="lg" /> : <span className="cx-call-emblem" aria-hidden="true"><AudioLines size={28} /><span className="v2-gem v2-gem-11" /></span>}
          <p className="cx-call-tag">Mikrofon kapalı</p>
          <h2>{preview.selection === "pending" ? "Öğretmen seçimi yükleniyor" : props.characterName + " ile konuş"}</h2>
          <p>{preview.selection === "failed" ? "Hesap seçimi doğrulanamadı. Ses eşleşmezse görüşme başlamaz." :
            (preview.selection === "ready" && preview.selectionNote) ||
            (firstQuestion ? "Örneğin “Fotosentezi günlük hayattan bir örnekle anlat” diyebilirsin." :
              "İstediğin konuyu sorabilir veya kaldığın dersten devam edebilirsin.")}</p>
          <CallSource label={props.sourceLabel} />
          {latest && (
            <div className="cx-call-context">
              <span className="cx-call-tag">Kaldığın yer</span>
              <p>{latest.content}</p>
            </div>
          )}
        </div>
        <footer className="cx-call-confirm">
          <div className="cx-call-cost">
            <div><strong>Görüşme ücreti</strong><small>{preview.detail}</small></div>
            <span>{preview.cost}</span>
          </div>
          {preview.budget ? (
            <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
              Süre hedefi ve kredi sınırı
              <select className="min-h-11 rounded-xl border bg-transparent px-2" value={preview.budget.minutes}
                onChange={(event) => preview.budget?.onChange(Number(event.currentTarget.value))}>
                {[1, 2, 3, 5, 10, 15, 30].map(minutes => (
                  <option key={minutes} value={minutes}>{minutes} dk · en çok {minutes * preview.budget!.credits} kredi</option>
                ))}
              </select>
            </label>
          ) : null}
          <small>{tutor.pushToTalk ? "Basılı tutarak konuş. Bırakınca gönderilir." : "Eller serbest açık. Mikrofon görüşme boyunca dinler."}</small>
          <small>Sesin yazıya çevrilir. Metin izninle saklanır.</small>
          <button type="button" disabled={preview.selection === "pending"} onClick={preview.onStart}>
            <AudioLines size={18} aria-hidden="true" /> Konuşmaya başla
          </button>
          <button type="button" onClick={props.onType}>Yazıyla devam et</button>
        </footer>
      </div>, document.body,
    );
  }
  const rows = lines.recent ?? [
    ...(lines.lastUser ? [{ id: "user", role: "user", text: lines.lastUser, final: true, upcoming: "" }] : []),
    ...(lines.teacher ? [{ ...lines.teacher, role: "assistant" }] : []),
  ];
  const unavailable = mode === "listening" && !tutor.muted && sound === "unavailable";
  const listening = mode === "listening" && !tutor.muted && !unavailable && (!tutor.pushToTalk || tutor.talkHeld);
  const hearing = listening ? tutor.hearingPreview?.trim() : null;
  const heard = listening && (sound === "speech" || !!hearing);
  const replying = lines.recent?.at(-1);
  // Ses parçaları arasında yeniden beklenirse ilk cümleyi ikinci bir balon olarak ekleme.
  const previewText = mode === "thinking" && !(replying?.role === "assistant" && !replying.final)
    ? tutor.answerPreview : null;
  const headline =
    mode === "thinking"
      ? tutor.researching
        ? CALL_COPY.researching
        : previewText ? "Ses hazırlanıyor" : CALL_COPY.thinking
      : mode === "connecting"
        ? CALL_COPY.connecting
        : unavailable ? "Ses alınamıyor" : heard ? "Seni duyuyorum" : CALL_COPY.listening;

  const status = (
    <div className="cx-call-status" data-heard={heard}>
      {open && <>
        <button ref={minimizeRef} type="button" className="cx-call-icon" aria-label={CALL_COPY.minimize} onClick={props.onMinimize}>
          <ChevronDown size={20} aria-hidden="true" />
        </button>
        {character ? <TeacherFace character={character} /> : null}
      </>}
      <div className="cx-call-ring" data-mode={mode} aria-hidden="true">
        <span className="cx-call-ring-glow" /><span className="cx-call-ring-band" />
      </div>
      <div className="cx-lesson-meta">
      <span className="cx-call-tag cx-call-headline" role="status">
        {tutor.paused ? "Duraklatıldı" : mode === "speaking" ? props.characterName + " anlatıyor" :
          mode === "listening" && tutor.muted ? "Mikrofon kapalı" :
            !unavailable && mode === "listening" && tutor.pushToTalk && !tutor.talkHeld ? "Mikrofon kapalı" : headline}
      </span>
      {open && <span className="cx-call-clock" data-call-clock="">{props.clockLine}</span>}
      </div>
      {unavailable && tutor.retryMicrophone ? (
        <button type="button" className="cx-call-notice-action" onClick={tutor.retryMicrophone}>Yeniden bağla</button>
      ) : listening && !tutor.pushToTalk ? <MicBars readLevels={tutor.readLevels} /> : null}
      <button
        type="button" className="cx-call-interrupt"
        aria-label={CALL_COPY.interrupt} title={CALL_COPY.interrupt}
        aria-disabled={canInterrupt ? undefined : true}
        onClick={() => { if (canInterrupt) tutor.interrupt(); }}
        onKeyDown={ringKey}
      >
        <Square size={14} fill="currentColor" aria-hidden="true" />
      </button>
    </div>
  );

  const welcome = !board && !props.deckPanel && !previous.length && !lines.lastUser;
  const dialogue = (
    <div className="cx-call-transcript" data-captions={captions || !!heard} ref={transcript} tabIndex={0} role="region" aria-label="Konuşma dökümü"
          onScroll={(event) => {
            if (open) return;
            const node = event.currentTarget;
            // Practice controls change the available height before ResizeObserver.
            // The same scrollTop at the old bottom is layout, not a student scrolling up.
            if (following.current && node.scrollTop === lastBottom.current &&
              node.scrollHeight - node.clientHeight > node.scrollTop + 1) {
              followTranscript(node);
              return;
            }
            savedScroll.current = node.scrollTop;
            following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 12;
            setAway(!following.current);
          }}>
          {previous.length > 0 && (
            <>
              {previous.map((line, index) => (
                <div key={index} className="cx-call-line" data-speaker={line.role}>
                  <span className="cx-call-tag">{line.role === "user" ? "Sen" : "Öğretmen"}</span>
                  <p>{line.content}</p>
                </div>
              ))}
              <p className="cx-call-divider">Sesli görüşme</p>
            </>
          )}
          {rows.map((line) => {
            const user = line.role === "user";
            const last = !user && line.id === lines.teacher?.id;
            return (
              <div key={line.role + line.id} className="cx-call-line" data-speaker={line.role}>
                <span className="cx-call-tag">{user ? "Sen" : props.characterName}</span>
                <p className={last ? "cx-call-words" + (mode === "listening" ? " cx-call-last-answer" : "") : undefined}>
                  <span className={last ? "cx-call-words-read" : undefined}>{open && last ? currentPhrase(line.text) : line.text}</span>
                  {line.upcoming ? <span className="cx-call-words-next" aria-hidden="true"> {line.upcoming}</span> : null}
                </p>
              </div>
            );
          })}
          {heard && (
            <div className={hearing ? "cx-call-line" : "cx-call-line cx-call-capturing"} data-speaker="user" data-capturing="" data-live-hearing={hearing ? "" : undefined} aria-live="off">
              <span className="cx-call-tag">Sen · Canlı</span>
              <p>{hearing || "Konuşuyorsun…"}</p>
            </div>
          )}
          {previewText && (
            <div className="cx-call-line" data-speaker="assistant" data-voice-preview="">
              <span className="cx-call-tag">{props.characterName}</span>
              <p>{previewText}</p>
            </div>
          )}
          {!rows.length && !heard && listening && (
            <p className="cx-call-guide">Konunu sor. Konuşma burada, açıklama tahtada görünecek.</p>
          )}
        </div>
  );
  const followUp = !props.pointedStep && lines.focus?.answered && tutor.status === "listening" && !tutor.reconnecting;
  const hasSelection = open && !!(props.pointedStep || followUp);
  const showTools = open && more;
  const screen = (
    <div {...studioScreen(open ? (hasSelection ? 18 : 17) : unavailable ? 10 : 8)} className="cx-call" role="dialog" aria-modal="true" aria-label={CALL_COPY.dialog} data-board={open} data-state={mode} onKeyDown={onKeyDown}>
      {!open && <header className="cx-call-top">
        <button ref={minimizeRef} type="button" className="cx-call-icon" aria-label={CALL_COPY.minimize} onClick={props.onMinimize}>
          <ChevronDown aria-hidden="true" />
        </button>
        <div className="cx-call-who">
          <p className="cx-call-name">
            {character ? <TeacherFace character={character} /> : null}
            {props.characterName}
            {VOICE_BETA ? <span className="cx-call-beta">{VOICE_BETA_LABEL}</span> : null}
          </p>
          <p className="cx-call-clock" data-call-clock="">
            {props.clockLine}
          </p>
          <CallSource label={props.sourceLabel} />
        </div>
        <div className="cx-call-settings">{props.settings}</div>
      </header>}

      {props.notice || props.idleWarning || tutor.paused ? (
        <div className="cx-call-notice" role="status">
          <span>{props.notice || (tutor.paused ? (tutor.activeBilling ? "Anlatım durdu. Süre işlemiyor." : "Anlatım durdu. Görüşme süresi devam ediyor.") : "")}</span>
          {props.idleWarning ? (
            <button type="button" className="cx-call-notice-action" onClick={() => { if (tutor.paused) tutor.togglePause?.(); else tutor.keepAlive(); }}>
              Devam et
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="cx-call-stage" data-view={open ? "board" : welcome ? "welcome" : "history"}>
        {!board && <div className="cx-call-board-tools">{status}</div>}
        {props.deckShortcut}
        {props.deckPanel ? (
          <div className="cx-call-deck" hidden={!!props.deckShortcut}>{props.deckPanel}</div>
        ) : null}
        {board ? (
          <RealtimeCallBoard
            key={(props.prepId ?? "") + ":" + board.key}
            prepId={props.prepId} lessonAttemptId={props.lessonAttemptId}
            onLeaveStudio={()=>props.onPoint?.(null)}
            board={board}
            selected={props.pointedStep ?? lines.focus?.step}
            onPoint={props.onPoint && live ? (step) => {
              props.onPoint?.(step.trim().slice(0, 160));
              if (canInterrupt && !tutor.paused) tutor.togglePause?.();
            } : undefined}
            status={status}
            open={open}
            onToggle={toggleBoard}
            toggleRef={toggleRef}
            waiting={!lines.focus && (mode === "thinking" || mode === "speaking")}
          />
        ) : null}
        {dialogue}
        {away && !open ? (
          <button type="button" className="cx-call-chip cx-call-jump" onClick={() => {
            savedScroll.current = 0;
            following.current = true;
            setAway(false);
            if (transcript.current) followTranscript(transcript.current);
          }}>Son mesaja dön</button>
        ) : !open && !welcome && live && mode !== "thinking" && lines.teacher?.text ? (
          <div className="cx-call-chips" role="group" aria-label="Hızlı istekler">
            {chips.map((chip) => (
              <button key={chip} type="button" className="cx-call-chip" onClick={() => tutor.sendText(chip)}>
                {chip}
              </button>
            ))}
            {practicing && practice && <PracticeTools practice={practice} lines={lines.recent ?? []}
              playback={props.settings ? undefined : tutor} send={text=>tutor.sendText(text)} />}
          </div>
        ) : null}
      </div>

      {hasSelection && followUp ? (
        <div className="cx-lesson-point" role="group" aria-label="Açıklanan adım">
          <span><small>Bu satır</small><b>{lines.focus?.step}</b></span>
          <button type="button" onClick={() => tutor.sendText(RESUME_SOLUTION)}>Devam et</button>
          <button type="button" onClick={() => tutor.sendText(REPHRASE_LINE, lines.focus?.step)}>Farklı anlat</button>
        </div>
      ) : hasSelection && (
        <div className="cx-lesson-point" role="group" aria-label="Seçilen adım">
          <span><small>Bu adımı sorabilirsin</small><b>{props.pointedStep}</b></span>
          <button type="button" disabled={!live} onClick={() => tutor.sendText("Bu adımı anlamadım.")}>Burayı anlat</button>
          <button type="button" aria-label="Seçimi kaldır" onClick={() => props.onPoint?.(null)}><X size={18} /></button>
        </div>
      )}
      {showTools && (
        <div className="cx-lesson-tools" role="group" aria-label="Ders araçları">
          <div className="cx-lesson-tools-head">
            <CallSource label={props.sourceLabel} />
            <div className="cx-call-settings">{props.settings}</div>
            <button type="button" aria-label="Araçları kapat" onClick={closeTools}><X size={20} /></button>
          </div>
          <div className="cx-lesson-tools-body">
            <button type="button" onClick={() => { closeTools(); props.onPhoto(); }} disabled={!live} aria-disabled={tutor.imagesLeft <= 0 || undefined}>
              <Camera size={18} /> Fotoğraf
            </button>
            <button type="button" onClick={() => { closeTools(); props.onType(); }} disabled={!live}>
              <Keyboard size={18} /> Yazarak sor
            </button>
            <button type="button" aria-pressed={captions} onClick={() => { setCaptions(!captions); closeTools(); }}>
              <Captions size={18} /> Altyazı {captions ? "açık" : "kapalı"}
            </button>
            {chips.map((chip) => <button key={chip} type="button" disabled={!live} onClick={() => { closeTools(); tutor.sendText(chip); }}>{chip}</button>)}
          </div>
        </div>
      )}
      <footer className="cx-call-actions">
        {open ? <>
          <button ref={moreRef} type="button" className="cx-call-icon" aria-expanded={showTools} aria-label="Ders araçları" onClick={() => setMore(!more)}>
            <Ellipsis size={21} />
          </button>
          <button className="cx-call-icon" type="button" aria-label="Son cümleyi tekrar dinle" disabled={!tutor.canReplay || !live} onClick={() => tutor.replay?.()}>
            <RotateCcw size={19} />
          </button>
        </> : (
        <button
          type="button"
          className="cx-call-action"
          aria-label={`${CALL_COPY.photo} gönder (kalan ${tutor.imagesLeft})`}
          aria-disabled={tutor.imagesLeft <= 0 || undefined}
          disabled={!live}
          onClick={props.onPhoto}
        >
          <span className="cx-call-action-btn" aria-hidden="true">
            <Camera />
          </span>
          <span className="cx-call-action-label">{CALL_COPY.photo}</span>
        </button>)}

        {tutor.pushToTalk ? (
          <PushToTalk tutor={tutor} disabled={!live} />
        ) : (
          <button
            type="button"
            className="cx-call-action cx-call-action--mic"
            data-muted={tutor.muted ? "true" : undefined}
            aria-pressed={tutor.muted}
            aria-label={tutor.muted ? CALL_COPY.micUnmute : CALL_COPY.micMute}
            disabled={!live}
            onClick={tutor.toggleMute}
          >
            <span className="cx-call-action-btn" aria-hidden="true">
              {tutor.muted ? <MicOff /> : <Mic />}
            </span>
            <span className="cx-call-action-label">{CALL_COPY.mic}</span>
          </button>
        )}

        {open ? <button type="button" className="cx-call-icon" aria-label={tutor.paused ? "Anlatıma devam et" : "Anlatımı duraklat"}
          disabled={!live || (!canInterrupt && !tutor.paused)} onClick={() => tutor.togglePause?.()}>
          {tutor.paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
        </button> : <button type="button" className="cx-call-action" aria-label={CALL_COPY.typeLabel} disabled={!live} onClick={props.onType}>
          <span className="cx-call-action-btn" aria-hidden="true">
            <Keyboard />
          </span>
          <span className="cx-call-action-label">{CALL_COPY.type}</span>
        </button>}

        <button type="button" className="cx-call-action cx-call-action--end" aria-label={CALL_COPY.endLabel} onClick={props.onEnd}>
          <span className="cx-call-action-btn" aria-hidden="true">
            <PhoneOff />
          </span>
          <span className="cx-call-action-label">{CALL_COPY.end}</span>
        </button>
      </footer>
      {props.overlay}
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(screen, document.body);
}
