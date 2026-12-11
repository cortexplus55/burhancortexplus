"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Camera, ChevronDown, Keyboard, Mic, MicOff, PhoneOff } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import type { BoardCard } from "@/lib/tutor/realtime/config";
import {
  CALL_CHIPS,
  CALL_COPY,
  VOICE_BETA,
  VOICE_BETA_LABEL,
  boardItems,
  boardKicker,
  type CallLines,
} from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import "@/styles/realtime-call.css";

/*
  Tam ekran sesli görüşme (11 Aralık 2026, T-3): uygulamada ve 768 px'e kadar web'de "Konuş" bu ekranı açar; masaüstünde
  bugünkü ince çubuk. Çizim bileşeni: oturum, istekler ve durum ses çubuğunun kancasında (`useRealtimeTutor`); "Sohbete
  küçült" bu ekranı kapatır ama görüşme SÜRER (çubuk sohbette kalır, dokununca geri gelir).

  Durumlar: dinliyor (208 px kurdele halka, gerçek mikrofon düzeyi, öğrencinin son sözleri), düşünüyor (yavaş nabız),
  anlatıyor (halka 72 px'e küçülüp sol üste geçer; okunan kelimeler beyaz, gelmiş ama okunmamışlar soluk; tahta kartı;
  çipler). Halka `button` ("Sözünü kes"): anlatırken ya da düşünürken dokunmak araya girmeyi yoklamasız kesinleştirir.
  Klavyede Space / Enter. Kök `role="dialog"`, odak içeride döner, Esc küçültür.
*/

export type CallScreenProps = {
  tutor: RealtimeTutorController;
  characterName: string;
  clockLine: string;
  /** Üst satırın altındaki tek satır (yeniden bağlanma, sessizlik, son 15 sn, kısa uyarı). */
  notice: string | null;
  /** Sessizlik uyarısında "Devam et". */
  idleWarning: boolean;
  lines: CallLines;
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

/** Gerçek mikrofon düzeyine tepki veren çubuklar (hareket azaltmada sabit). */
function MicBars({ readLevels, active }: { readLevels: () => { input: number; output: number }; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const readRef = useRef(readLevels);
  readRef.current = readLevels;
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof window === "undefined" || !active) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const bars = Array.from(node.children) as HTMLElement[];
    let frame = 0;
    let smooth = 0;
    let phase = 0;
    const loop = () => {
      const level = readRef.current().input;
      smooth += (level - smooth) * (level > smooth ? 0.4 : 0.15);
      phase += 0.22;
      bars.forEach((bar, index) => {
        const wave = 0.55 + 0.45 * Math.abs(Math.sin(phase + index * 0.9));
        bar.style.transform = `scaleY(${Math.max(0.12, Math.min(1, smooth * 2.2 * wave)).toFixed(3)})`;
      });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      bars.forEach((bar) => (bar.style.transform = ""));
    };
  }, [active]);
  return (
    <div ref={ref} className="cx-call-bars" aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}

function BoardPanel({ card }: { card: BoardCard }) {
  const items = card.kind === "summary" ? boardItems(card) : [];
  return (
    <aside className="cx-call-board" data-kind={card.kind} aria-label={`${boardKicker(card.kind)}: ${card.title}`}>
      <p className="cx-call-board-kicker">{boardKicker(card.kind)}</p>
      <p className="cx-call-board-title">
        <RichBody text={card.title} inline />
      </p>
      {card.kind === "formula" ? (
        <div className="cx-call-board-formula">
          <UnicodeFormulaText text={card.body} />
        </div>
      ) : card.kind === "summary" ? (
        <ul className="cx-call-board-list">
          {items.map((item, index) => (
            <li key={index}>
              <RichBody text={item} inline />
            </li>
          ))}
        </ul>
      ) : (
        <p className="cx-call-board-body">
          <RichBody text={card.body} inline />
        </p>
      )}
    </aside>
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
  const { tutor, lines } = props;
  const mode = callMode(tutor);
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const live = !tutor.reconnecting && (tutor.status === "listening" || tutor.status === "thinking" || tutor.status === "speaking");
  const canInterrupt = mode === "speaking" || mode === "thinking";

  // Açılınca odak "Sohbete küçült"e; alt çubuk ve sayfa kaydırması gizlenir.
  useEffect(() => {
    minimizeRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    root.classList.add("cx-call-open");
    return () => root.classList.remove("cx-call-open");
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      props.onMinimize();
      return;
    }
    trapFocus(event);
  };

  const ringKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (canInterrupt) tutor.interrupt();
    }
  };

  const state = mode === "speaking" ? "speaking" : mode;
  const headline =
    mode === "thinking"
      ? tutor.researching
        ? CALL_COPY.researching
        : CALL_COPY.thinking
      : mode === "connecting"
        ? CALL_COPY.connecting
        : CALL_COPY.listening;

  const screen = (
    <div className="cx-call" role="dialog" aria-modal="true" aria-label={CALL_COPY.dialog} data-state={state} onKeyDown={onKeyDown}>
      <header className="cx-call-top">
        <button ref={minimizeRef} type="button" className="cx-call-icon" aria-label={CALL_COPY.minimize} onClick={props.onMinimize}>
          <ChevronDown aria-hidden="true" />
        </button>
        <div className="cx-call-who">
          <p className="cx-call-name">
            {props.characterName}
            {VOICE_BETA ? <span className="cx-call-beta">{VOICE_BETA_LABEL}</span> : null}
          </p>
          <p className="cx-call-clock" data-call-clock="">
            {props.clockLine}
          </p>
        </div>
        <div className="cx-call-settings">{props.settings}</div>
      </header>

      {props.notice || props.idleWarning ? (
        <div className="cx-call-notice" role="status">
          <span>{props.notice}</span>
          {props.idleWarning ? (
            <button type="button" className="cx-call-notice-action" onClick={tutor.keepAlive}>
              Devam et
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="cx-call-stage">
        <button
          type="button"
          className="cx-call-ring"
          data-mode={mode}
          aria-label={CALL_COPY.interrupt}
          aria-disabled={canInterrupt ? undefined : true}
          onClick={() => {
            if (canInterrupt) tutor.interrupt();
          }}
          onKeyDown={ringKey}
        >
          <span className="cx-call-ring-glow" aria-hidden="true" />
          <span className="cx-call-ring-band" aria-hidden="true" />
        </button>

        {mode === "speaking" ? (
          <div className="cx-call-speak">
            <p className="cx-call-speak-head">
              <span className="cx-call-speak-kicker">{CALL_COPY.speakingKicker}</span>
              <span className="cx-call-speak-hint">{CALL_COPY.speakingHint}</span>
            </p>
            {lines.teacher ? (
              <p className="cx-call-words" aria-live="off">
                <span className="cx-call-words-read">{lines.teacher.text}</span>
                {lines.teacher.upcoming ? <span className="cx-call-words-next"> {lines.teacher.upcoming}</span> : null}
              </p>
            ) : null}
            {props.card ? <BoardPanel card={props.card} /> : null}
          </div>
        ) : (
          <div className="cx-call-listen">
            <p className="cx-call-headline" aria-live="polite">
              {headline}
            </p>
            {mode === "listening" ? <MicBars readLevels={tutor.readLevels} active={!tutor.muted} /> : null}
            {mode !== "connecting" && (lines.lastUser || lines.previousUser) ? (
              <p className="cx-call-caption">
                {lines.previousUser ? <span className="cx-call-caption-old">{lines.previousUser} </span> : null}
                {lines.lastUser ? <span className="cx-call-caption-new">{lines.lastUser}</span> : null}
              </p>
            ) : null}
            {mode === "listening" ? <p className="cx-call-hint">{CALL_COPY.listenHint}</p> : null}
          </div>
        )}

        {live && mode !== "thinking" && lines.teacher?.text ? (
          <div className="cx-call-chips" role="group" aria-label="Hızlı istekler">
            {CALL_CHIPS.map((chip) => (
              <button key={chip} type="button" className="cx-call-chip" onClick={() => tutor.sendText(chip)}>
                {chip}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <footer className="cx-call-actions">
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
        </button>

        {tutor.pushToTalk ? (
          <button
            type="button"
            className="cx-call-action cx-call-action--mic"
            data-held={tutor.talkHeld ? "true" : undefined}
            aria-pressed={tutor.talkHeld}
            aria-label={CALL_COPY.micHold}
            disabled={!live}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              tutor.holdToTalk();
            }}
            onPointerUp={tutor.releaseTalk}
            onPointerCancel={tutor.releaseTalk}
            onLostPointerCapture={tutor.releaseTalk}
            onKeyDown={(event) => {
              if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                event.preventDefault();
                tutor.holdToTalk();
              }
            }}
            onKeyUp={(event) => {
              if (event.key === " " || event.key === "Enter") {
                event.preventDefault();
                tutor.releaseTalk();
              }
            }}
            onBlur={tutor.releaseTalk}
            onContextMenu={(event) => event.preventDefault()}
          >
            <span className="cx-call-action-btn" aria-hidden="true">
              <Mic />
            </span>
            <span className="cx-call-action-label">{CALL_COPY.micHold}</span>
          </button>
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

        <button type="button" className="cx-call-action" aria-label={CALL_COPY.typeLabel} disabled={!live} onClick={props.onType}>
          <span className="cx-call-action-btn" aria-hidden="true">
            <Keyboard />
          </span>
          <span className="cx-call-action-label">{CALL_COPY.type}</span>
        </button>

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
