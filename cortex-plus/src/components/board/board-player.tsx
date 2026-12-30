"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Captions,
  CaptionsOff,
  Check,
  ChevronUp,
  Download,
  FileStack,
  MoreHorizontal,
  NotebookPen,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Share2,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BoardStage } from "@/components/board/board-stage";
import { createBoardRenderer, type BoardRenderer, type StageGeometry } from "@/components/board/board-engine";
import { BOARD_COPY } from "@/lib/board/copy";
import { BOARD_SPEEDS, BoardPlayback, type BoardPlaybackState, type BoardSpeed, type PlaybackEvent } from "@/lib/board/playback";
import { askOpenOptions, findAsk } from "@/lib/board/ask";
import { BoardAudioLoader, boardAudioElement, boardAudioFetcher, type BoardTrack } from "@/lib/board/audio-loader";
import type { BoardElement, BoardModel } from "@/lib/board/model";
import { BOARD_H, BOARD_W } from "@/lib/board/script";
import { boardFitScale } from "@/lib/board/readability";
import "@/styles/board.css";
import { BOARD_FONT_CLASS } from "@/components/board/board-fonts";

/**
 * Tahta oynatıcısı. Üstte başlık ve oynatıcı, ortada Canlı Defter sayfası, altta altyazı ve giriş.
 * Öğretmenin adı sabit şeritte kalır, hareket eden kalem çizimi kapatmaz.
 *
 * Akış: vuruşlar sırayla çizilir ve seslendirilir; "Sıra sende" sorusunda tahta durur ve giriş alanı "Yukarıdan bir
 * cevap seç" olur; yanlışta ipucu ve ikinci hak, ikinci yanlışta doğrusu yeşil. Bitince "Şimdi beni kendi ders
 * notlarınla dene": takip sorusu yazılır. Hazırlıktan açıldıysa tahtanın son hâli "Tahta notu" olarak kaydedilir.
 * Tahta okunur ölçekte sığmazsa alan kayar ve yazılan yeri izler (ekranda yazı 11 px'in altına inmez).
 *
 * Durum makinesi saf (`playback.ts`); çizim DOM'a doğrudan yazılır (`board-engine.ts`); React yalnız arayüz
 * parçalarını (altyazı, soru kartı, düğmeler) değişince çizer.
 */

export type BoardPlayerProps = {
  model: BoardModel;
  /** Sayfanın üstündeki ad (seçili öğretmen karakteri). */
  teacherName: string;
  /** Ses: tahtanın kimliği ve imzalı belirteç. `null`: ses yok (örnek tahta). */
  audio: { boardId: string; token: string; endpoint?: string } | { tracks: Record<string, BoardTrack> } | null;
  closeHref: string;
  returnLabel?: string;
  /** Hazırlıktan açıldıysa bitince "Tahta notu" kaydı. */
  note?: { boardId: string; prepId: string | null; endpoint?: string } | null;
  /** Bitişte takip sorusu (yeni tahta). Verilmezse giriş alanı yok. */
  onFollowUp?: (question: string) => void;
  /** Kapat düğmesi (verilmezse `closeHref` bağlantısı). */
  onClose?: () => void;
  onInterrupt?: () => void;
  onOpenNotebook?: (beat:number) => void;
  savedStep?: number;
  suspended?: boolean;
  /** Kredi yetmeyen takip sorusundan ücretsiz dönüşte son satırda bekle. */
  resumeAtEnd?: boolean;
  /** PNG ve hikâye kartı (tarayıcıda tuval). */
  onExport?: (kind: "png" | "story", model: BoardModel, extras: readonly BoardElement[]) => void;
  /** Örnek tahta rozeti. */
  demo?: boolean;
  /** Düz anlatıma düşüldüyse (Canlı Defter) üstte not. */
  notice?: string | null;
};

type UiState = {
  beat: number;
  status: BoardPlaybackState["status"];
  caption: string | null;
  askId: string | null;
  picks: Record<string, number[]>;
  speed: BoardSpeed;
  sound: boolean;
  extras: BoardElement[];
  reactionIds: string[];
};

function uiFrom(state: BoardPlaybackState): UiState {
  return {
    beat: state.beat,
    status: state.status,
    caption: state.caption,
    askId: state.askId,
    picks: state.picks,
    speed: state.speed,
    sound: state.sound,
    extras: state.extras,
    reactionIds: state.reaction?.outcome.elements.map((el) => el.id) ?? [],
  };
}

function sameUi(a: UiState, b: UiState): boolean {
  return (
    a.beat === b.beat &&
    a.status === b.status &&
    a.caption === b.caption &&
    a.askId === b.askId &&
    a.picks === b.picks &&
    a.speed === b.speed &&
    a.sound === b.sound &&
    a.extras === b.extras &&
    a.reactionIds.join() === b.reactionIds.join()
  );
}

function prefersReduced(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const LETTERS = ["A", "B", "C"];

/** Öğrenci tahtayı kendisi kaydırınca kalem izlemesinin bekleme süresi. */
const USER_SCROLL_HOLD_MS = 4_000;

export function BoardPlayer({ model, teacherName, audio, closeHref, returnLabel, note, onFollowUp, onClose, onInterrupt, onOpenNotebook, savedStep, suspended = false, resumeAtEnd = false, onExport, demo = false, notice = null }: BoardPlayerProps) {
  const playbackRef = useRef<BoardPlayback | null>(null);
  if (!playbackRef.current) {
    playbackRef.current = new BoardPlayback(model, { sound: audio !== null, reducedMotion: prefersReduced() });
    if (resumeAtEnd) playbackRef.current.finishNow();
  }
  const [audioRequested, setAudioRequested] = useState(!resumeAtEnd);
  const playback = playbackRef.current;
  const [ui, setUi] = useState<UiState>(() => uiFrom(playback.state));
  const [captions, setCaptions] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteState, setNoteState] = useState<"idle" | "saved" | "failed" | "cram">("idle");
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [missingAudio, setMissingAudio] = useState(false);
  const [follow, setFollow] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [spoken, setSpoken] = useState<string[]>([]);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const penRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BoardRenderer | null>(null);
  const geometryRef = useRef<StageGeometry>({ scale: 0.4, x: 0, y: 0 });
  const loaderRef = useRef<BoardAudioLoader | null>(null);
  const playingSpeechRef = useRef<string | null>(null);
  const audioAttempt = useRef(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const askHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const noteSentRef = useRef(resumeAtEnd);
  const menuId = useId();

  const reactionElements = useMemo(() => {
    const r = playback.state.reaction;
    return r ? r.outcome.elements : [];
    // `ui.reactionIds` değişince tepki öğeleri sahneye eklenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.reactionIds.join()]);
  const stageElements = useMemo(
    () => [...model.elements, ...ui.extras, ...reactionElements.filter((el) => !ui.extras.some((done) => done.id === el.id))],
    [model.elements, ui.extras, reactionElements],
  );
  const extrasForEngine = useMemo(() => stageElements.slice(model.elements.length), [stageElements, model.elements.length]);

  // ── Ses ─────────────────────────────────────────────────────────────────────────────────────────────────
  const startAudio = useCallback((element: HTMLAudioElement, speechId: string, resume = false) => {
    const attempt = ++audioAttempt.current;
    void element.play().then(() => {
      if (audioAttempt.current === attempt && playingSpeechRef.current === speechId && !resume) playback.audioStarted(speechId);
    }).catch((error: unknown) => {
      // Duraklatma, başka satıra geçiş ve kapanış da play() isteğini iptal edebilir.
      if (audioAttempt.current !== attempt || playingSpeechRef.current !== speechId || playback.state.status === "paused") return;
      playingSpeechRef.current = null;
      if (typeof error === "object" && error && "name" in error && error.name === "NotAllowedError") {
        setSoundBlocked(true);
        playback.setSound(false);
      } else setMissingAudio(true);
    });
  }, [playback]);

  const playSpeech = useCallback(
    (speechId: string | null) => {
      const element = boardAudioElement();
      if (!element) return;
      setMissingAudio(false);
      if (!speechId || !playback.state.sound) {
        element.pause();
        playingSpeechRef.current = null;
        return;
      }
      const track = loaderRef.current?.get(speechId);
      if (!track) {
        playingSpeechRef.current = null;
        element.pause();
        if (track === undefined) loaderRef.current?.prioritize(speechId);
        else setMissingAudio(true);
        return;
      }
      playingSpeechRef.current = speechId;
      element.src = track.url;
      element.playbackRate = playback.state.speed;
      element.currentTime = 0;
      startAudio(element, speechId);
    },
    [playback, startAudio],
  );

  const currentSpeechId = useCallback((): string | null => {
    const s = playback.state;
    if (s.reaction) return s.reaction.outcome.speechId;
    return model.beats[s.beat]?.speechId ?? null;
  }, [model.beats, playback]);

  useEffect(() => {
    if (!audio || !audioRequested) return;
    const loader = new BoardAudioLoader(model.speech, "tracks" in audio
      ? async (ids) => Object.fromEntries(ids.map((id) => [id, audio.tracks[id] ?? null]))
      : boardAudioFetcher(audio, model.speech));
    loaderRef.current = loader;
    const off = loader.onReady((id: string, track: BoardTrack | null) => {
      playback.setAudio(id, track?.durationMs ?? null);
      // Geç gelen sesi sıradaki satıra taşımadan, yalnız hâlâ açık olan satırda çal.
      // audioStarted çizim süresini sesin gerçek başlangıcına göre uzatır.
      const s = playback.state;
      if (id === currentSpeechId() && playingSpeechRef.current !== id && s.sound && s.status !== "paused" && s.status !== "ended") {
        playSpeech(id);
      }
    });
    loader.start();
    return () => {
      off();
      loader.stop();
      playingSpeechRef.current = null;
      boardAudioElement()?.pause();
    };
  }, [audio, audioRequested, model.speech, playback, playSpeech, currentSpeechId]);

  const handleEvents = useCallback(
    (events: PlaybackEvent[]) => {
      for (const event of events) {
        if (event.type === "beat") playSpeech(event.speechId);
        else if (event.type === "reaction") playSpeech(event.speechId);
        else if (event.type === "ended") {
          boardAudioElement()?.pause();
          playingSpeechRef.current = null;
        }
      }
    },
    [playSpeech],
  );

  // ── Yerleşim: tahtayı görünür alana sığdır ──────────────────────────────────────────────────────────────
  // Ölçek yazıyı 11 px'in altına indirmez (`boardFitScale`): tahta okunur ölçekte sığmazsa alan kayar ve yazılan yeri
  // izler. Öğrenci kendisi kaydırırsa izleme bir süre durur (`USER_SCROLL_HOLD_MS`).
  const userScrollAtRef = useRef(0);
  const followRef = useRef<{ top: number; left: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return;
    const fit = () => {
      const rect = viewport.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const { scale, scrollX, scrollY } = boardFitScale(rect.width, rect.height);
      const x = scrollX ? 0 : (rect.width - BOARD_W * scale) / 2;
      const y = scrollY ? 0 : Math.max(0, (rect.height - BOARD_H * scale) / 2);
      geometryRef.current = { scale, x, y };
      viewport.dataset.scroll = scrollX ? "xy" : scrollY ? "y" : "none";
      stage.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    };
    fit();
    const markUser = () => {
      userScrollAtRef.current = performance.now();
    };
    viewport.addEventListener("wheel", markUser, { passive: true });
    viewport.addEventListener("touchstart", markUser, { passive: true });
    viewport.addEventListener("keydown", markUser);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      viewport.removeEventListener("wheel", markUser);
      viewport.removeEventListener("touchstart", markUser);
      viewport.removeEventListener("keydown", markUser);
    };
  }, []);

  const followPen = useCallback(() => {
    const viewport = viewportRef.current;
    const point = rendererRef.current?.focus();
    if (!viewport || !point || typeof viewport.scrollTo !== "function") return;
    if (viewport.dataset.scroll === "none" || !viewport.dataset.scroll) return;
    const now = performance.now();
    if (now - userScrollAtRef.current < USER_SCROLL_HOLD_MS) return;
    const g = geometryRef.current;
    const py = g.y + point.y * g.scale;
    const px = g.x + point.x * g.scale;
    const height = viewport.clientHeight;
    const width = viewport.clientWidth;
    let top = viewport.scrollTop;
    let left = viewport.scrollLeft;
    if (py > top + height * 0.78 || py < top + height * 0.12) top = Math.max(0, py - height * 0.45);
    if (viewport.dataset.scroll === "xy" && (px > left + width * 0.85 || px < left + width * 0.1)) left = Math.max(0, px - width * 0.5);
    if (top === viewport.scrollTop && left === viewport.scrollLeft) return;
    const last = followRef.current;
    if (last && Math.abs(last.top - top) < 24 && Math.abs(last.left - left) < 24 && now - last.at < 700) return;
    followRef.current = { top, left, at: now };
    viewport.scrollTo({ top, left, behavior: playback.state.reducedMotion ? "auto" : "smooth" });
  }, [playback]);

  // ── Kare döngüsü ─────────────────────────────────────────────────────────────────────────────────────────
  const extrasRef = useRef(extrasForEngine);
  extrasRef.current = extrasForEngine;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const renderer = createBoardRenderer({ stage, pen: penRef.current, geometry: () => geometryRef.current });
    rendererRef.current = renderer;
    if (!resumeAtEnd) handleEvents(playback.start(savedStep));
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = last ? now - last : 16;
      last = now;
      handleEvents(playback.tick(dt));
      renderer.render(model, playback.state, extrasRef.current);
      followPen();
      const next = uiFrom(playback.state);
      setUi((prev) => (sameUi(prev, next) ? prev : next));
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(frame);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [model, playback, handleEvents, followPen, resumeAtEnd, savedStep]);

  useEffect(() => {
    rendererRef.current?.refresh();
  }, [stageElements]);

  // Hareket azaltma tercihi değişirse.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => playback.setReducedMotion(query.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, [playback]);

  // ── Bitiş: Tahta notu ────────────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (ui.status !== "ended" || noteSentRef.current || !note?.prepId) return;
    noteSentRef.current = true;
    void fetch(note.endpoint ?? "/api/learning/board/note", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boardId: note.boardId, prepId: note.prepId }),
    })
      .then((response) => setNoteState(response.ok ? "saved" : "failed"))
      .catch(() => setNoteState("failed"));
  }, [ui.status, note]);

  // ── Eylemler ─────────────────────────────────────────────────────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    const element = boardAudioElement();
    if (playback.state.status === "paused") {
      playback.resume();
      if (element && playback.state.sound) {
        const id = currentSpeechId();
        if (id && id === playingSpeechRef.current) startAudio(element, id, true);
        else playSpeech(id);
      }
    } else if (playback.state.status === "ended") {
      setAudioRequested(true);
      handleEvents(playback.replay());
    } else {
      playback.pause();
      element?.pause();
    }
    setUi(uiFrom(playback.state));
  }, [currentSpeechId, handleEvents, playback, playSpeech, startAudio]);

  const toggleSound = useCallback(() => {
    if (!audio) return;
    const next = !playback.state.sound;
    playback.setSound(next);
    setSoundBlocked(false);
    setMissingAudio(false);
    const element = boardAudioElement();
    if (!next) {
      element?.pause();
      playingSpeechRef.current = null;
    } else if (playback.state.status !== "paused" && playback.state.status !== "ended") {
      playSpeech(currentSpeechId());
    }
    setUi(uiFrom(playback.state));
  }, [audio, currentSpeechId, playSpeech, playback]);

  const cycleSpeed = useCallback(() => {
    const index = BOARD_SPEEDS.indexOf(playback.state.speed);
    const next = BOARD_SPEEDS[(index + 1) % BOARD_SPEEDS.length]!;
    playback.setSpeed(next);
    const element = boardAudioElement();
    if (element) element.playbackRate = next;
    setUi(uiFrom(playback.state));
  }, [playback]);

  const replay = useCallback(() => {
    setMenuOpen(false);
    setSpoken([]);
    userScrollAtRef.current = 0;
    const viewport = viewportRef.current;
    if (viewport && typeof viewport.scrollTo === "function") viewport.scrollTo({ top: 0, left: 0 });
    setAudioRequested(true);
    handleEvents(playback.replay());
    setUi(uiFrom(playback.state));
  }, [handleEvents, playback]);

  const showAll = useCallback(() => {
    setMenuOpen(false);
    handleEvents(playback.finishNow());
    setUi(uiFrom(playback.state));
  }, [handleEvents, playback]);

  const answer = useCallback(
    (askId: string, choice: number) => {
      handleEvents(playback.answer(askId, choice));
      setUi(uiFrom(playback.state));
    },
    [handleEvents, playback],
  );

  const addToCram = useCallback(() => {
    setMenuOpen(false);
    if (!note?.prepId) return;
    void fetch(note.endpoint ?? "/api/learning/board/note", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boardId: note.boardId, prepId: note.prepId, cram: true }),
    })
      .then((response) => setNoteState(response.ok ? "cram" : "failed"))
      .catch(() => setNoteState("failed"));
  }, [note]);

  const submitFollow = (event: FormEvent) => {
    event.preventDefault();
    const text = follow.trim();
    if (!text || !onFollowUp) return;
    onFollowUp(text);
  };

  // Klavye: boşluk oynat/duraklat (yazı alanında değilken); Escape menüyü kapatır.
  useEffect(() => {
    // An interrupted board remains mounted so the drawing can resume. It must
    // not consume tutor keystrokes or restart hidden audio behind the call.
    if (suspended) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "Escape" && menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key === " " && !(target && target.tagName === "BUTTON")) {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, togglePlay, suspended]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuOpen]);

  useEffect(() => {
    if (ui.askId) askHeadingRef.current?.focus({ preventScroll: true });
  }, [ui.askId]);

  // Söylenen her altyazı dökümde bir kez (aynı satır art arda yazılmaz).
  useEffect(() => {
    const line = ui.caption;
    if (!line) return;
    setSpoken((prev) => (prev[prev.length - 1] === line ? prev : [...prev, line].slice(-40)));
  }, [ui.caption]);

  const ask = ui.askId ? findAsk(model, ui.askId) : null;
  const picks = ask ? (ui.picks[ask.id] ?? []) : [];
  const open = ask ? askOpenOptions(ask, picks) : [];
  const reacting = ui.status === "reacting";
  const ended = ui.status === "ended";
  const paused = ui.status === "paused";
  const soundOn = ui.sound && !soundBlocked;
  const caption = ended ? (returnLabel ? model.summary.at(-1) : BOARD_COPY.endLine) : ui.caption;
  const label = [model.title, ...model.summary].join(". ");
  const step = Math.min(ui.beat + 1, model.beats.length);

  return (
    <div className={`cx-board ${BOARD_FONT_CLASS}`} data-status={ui.status} data-captions={captions ? "on" : "off"}>
      <header className="cx-board-top">
        <div className="cx-board-heading">
          <p className="cx-board-title">{BOARD_COPY.title}</p>
          {demo ? <span className="cx-board-badge">{BOARD_COPY.demoKicker}</span> : null}
        </div>
        {onInterrupt && <button type="button" className="cx-board-ctl cx-board-speed" onClick={() => {
          if (!paused && !ended) togglePlay();
          onInterrupt();
        }}>Araya gir</button>}
        {onClose ? (
          <button type="button" className="cx-board-icon" aria-label={BOARD_COPY.close} onClick={onClose}>
            <X aria-hidden />
          </button>
        ) : (
          <Link href={closeHref} className="cx-board-icon" aria-label={BOARD_COPY.close}>
            <X aria-hidden />
          </Link>
        )}
      </header>

      <div className="cx-board-controls" role="toolbar" aria-label={BOARD_COPY.title}>
        {/* U4: "Hepsini göster" menüden çıktı, her zaman görünür (yazım sürerken). Dar ekranda yalnız simge. */}
        {!ended ? (
          <button type="button" className="cx-board-ctl cx-board-showall" aria-label={BOARD_COPY.showAll} title={BOARD_COPY.showAll} onClick={showAll} data-board-show-all>
            <SkipForward aria-hidden />
            <span className="cx-board-ctl-text" aria-hidden>
              {BOARD_COPY.showAll}
            </span>
          </button>
        ) : null}
        <button type="button" className="cx-board-ctl" aria-label={paused || ended ? BOARD_COPY.play : BOARD_COPY.pause} aria-pressed={!paused && !ended} onClick={togglePlay} data-board-play>
          {paused || ended ? <Play aria-hidden /> : <Pause aria-hidden />}
        </button>
        <button
          type="button"
          className="cx-board-ctl"
          aria-label={audio ? (soundOn ? BOARD_COPY.soundOff : BOARD_COPY.soundOn) : BOARD_COPY.soundMissing}
          title={audio ? undefined : BOARD_COPY.soundMissing}
          aria-pressed={soundOn}
          disabled={!audio}
          onClick={toggleSound}
          data-board-sound
        >
          {soundOn ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
        </button>
        <button type="button" className="cx-board-ctl cx-board-speed" aria-label={BOARD_COPY.speed(ui.speed)} onClick={cycleSpeed} data-board-speed>
          {ui.speed.toLocaleString("tr-TR")}×
        </button>
        <button type="button" className="cx-board-ctl" aria-label={captions ? BOARD_COPY.captionsOff : BOARD_COPY.captionsOn} aria-pressed={captions} onClick={() => setCaptions((on) => !on)} data-board-cc>
          {captions ? <Captions aria-hidden /> : <CaptionsOff aria-hidden />}
        </button>
        <div className="cx-board-more">
          <button
            ref={menuButtonRef}
            type="button"
            className="cx-board-ctl"
            aria-label={BOARD_COPY.more}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            onClick={() => setMenuOpen((on) => !on)}
            data-board-more
          >
            <MoreHorizontal aria-hidden />
          </button>
          {menuOpen ? (
            <div ref={menuRef} id={menuId} role="menu" className="cx-board-menu">
              {onOpenNotebook && (
                <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => {
                  setMenuOpen(false);
                  menuButtonRef.current?.focus();
                  if (!paused && !ended) togglePlay();
                  onOpenNotebook(playback.state.status === "ended" ? model.beats.length : playback.state.beat);
                }}>
                  <NotebookPen aria-hidden /> Matematik defteri
                </button>
              )}
              <button type="button" role="menuitem" onClick={replay} data-board-replay>
                <RotateCcw aria-hidden /> {BOARD_COPY.replay}
              </button>
              {onExport ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExport("png", model, ui.extras);
                    }}
                  >
                    <Download aria-hidden /> {BOARD_COPY.png}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExport("story", model, ui.extras);
                    }}
                  >
                    <Share2 aria-hidden /> {BOARD_COPY.share}
                  </button>
                </>
              ) : null}
              {note?.prepId ? (
                <button type="button" role="menuitem" onClick={addToCram} disabled={noteState === "cram"}>
                  <FileStack aria-hidden /> {noteState === "cram" ? BOARD_COPY.cramAdded : BOARD_COPY.cram}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {notice ? <p className="cx-board-notice">{notice}</p> : null}

      <div className="cx-board-paper">
        <div className="cx-board-lesson">
          <strong>{teacherName}</strong>
          <progress aria-label="Anlatım adımı" value={step} max={model.beats.length} />
          <span>{step} / {model.beats.length}</span>
          {demo && !audio ? <span>Sessiz örnek</span> : null}
        </div>
        <div className="cx-board-viewport" ref={viewportRef}>
          <BoardStage ref={stageRef} elements={stageElements} label={label} />
          <div ref={penRef} className={paused ? "cx-board-pen" : "cx-board-pen is-writing"} aria-hidden>
            <Pencil className="cx-board-pen-icon" strokeWidth={2.2} />
          </div>
        </div>
      </div>
      {!ended && soundBlocked ? (
        <button type="button" className="cx-board-audio-retry" onClick={toggleSound}>
          <Volume2 size={17} aria-hidden="true" /> Sesi başlat
        </button>
      ) : !ended && !demo && (!audio || missingAudio) ? (
        <p className="cx-board-notice" role="status">{audio ? "Bu adımın sesi yüklenemedi." : "Bu tahtada ses kullanılamıyor."}</p>
      ) : null}

      {transcriptOpen ? (
        <section className="cx-board-transcript" id={`${menuId}-transcript`} aria-label={BOARD_COPY.transcript}>
          {spoken.length ? (
            <ol>
              {spoken.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ol>
          ) : (
            <p>{BOARD_COPY.transcriptEmpty}</p>
          )}
        </section>
      ) : null}

      {/* Soru beklerken soru kartta yazılı: altyazı aynı cümleyi ikinci kez göstermez (tepki cümlesi yine görünür). */}
      <p className="cx-board-caption" aria-live="polite" data-board-caption hidden={!captions || !caption || ui.status === "asking"}>
        {caption}
      </p>

      <div className="cx-board-dock">
        {ask ? (
          <section className="cx-board-ask" aria-labelledby={`${menuId}-ask`} data-board-ask>
            <p className="cx-board-ask-kicker">{BOARD_COPY.askKicker}</p>
            <p id={`${menuId}-ask`} ref={askHeadingRef} tabIndex={-1} className="cx-board-ask-question">
              {ask.question}
            </p>
            <div className="cx-board-ask-options" role="group" aria-label={ask.question}>
              {ask.options.map((option, index) => {
                const wasWrong = picks.includes(index) && index !== ask.correct;
                return (
                  <button
                    key={index}
                    type="button"
                    className="cx-board-option"
                    data-state={wasWrong ? "wrong" : undefined}
                    disabled={!open[index] || reacting}
                    onClick={() => answer(ask.id, index)}
                    aria-label={wasWrong ? `${LETTERS[index]}) ${option} · ${BOARD_COPY.askWrong}` : `${LETTERS[index]}) ${option}`}
                  >
                    <span className="cx-board-option-letter" aria-hidden>
                      {LETTERS[index]}
                    </span>
                    <span className="cx-board-option-text">{option}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : ended ? (
          <div className="cx-board-end">
            {returnLabel && onClose ? <button className="cx-board-ctl" type="button" onClick={onClose}>{returnLabel}</button> : null}
            {noteState === "saved" || noteState === "cram" ? (
              <p className="cx-board-note-chip" role="status">
                <Check aria-hidden /> {noteState === "cram" ? BOARD_COPY.cramAdded : BOARD_COPY.noteSaved}
              </p>
            ) : noteState === "failed" ? (
              <p className="cx-board-note-chip" role="status" data-tone="warn">
                {BOARD_COPY.noteFailed}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="cx-board-bar">
          <button
            type="button"
            className="cx-board-icon cx-board-bar-toggle"
            aria-label={transcriptOpen ? BOARD_COPY.transcriptHide : BOARD_COPY.transcriptShow}
            aria-expanded={transcriptOpen}
            aria-controls={transcriptOpen ? `${menuId}-transcript` : undefined}
            onClick={() => setTranscriptOpen((on) => !on)}
            data-board-transcript
          >
            <ChevronUp aria-hidden />
          </button>
          {ended && onFollowUp ? (
            <form className="cx-board-follow" onSubmit={submitFollow}>
              <input
                className="cx-board-follow-input"
                value={follow}
                onChange={(event) => setFollow(event.target.value)}
                placeholder={BOARD_COPY.followPlaceholder}
                aria-label={BOARD_COPY.endLine}
                maxLength={400}
              />
              <button type="submit" className="cx-board-follow-send" aria-label={BOARD_COPY.followSend()} disabled={!follow.trim()}>
                <Send aria-hidden />
              </button>
            </form>
          ) : (
            <p className={ask ? "cx-board-input cx-board-input--ask" : "cx-board-input"} aria-hidden>
              <span>{ask ? BOARD_COPY.askInput : ended ? BOARD_COPY.endLine : BOARD_COPY.talking}</span>
              <Send aria-hidden />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
