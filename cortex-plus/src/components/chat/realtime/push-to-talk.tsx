"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, LockKeyhole, Mic, SendHorizontal, X } from "lucide-react";
import { CAPTURE_MAX_SEGMENT_MS } from "@/lib/tutor/realtime/voice-capture";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import "@/styles/push-to-talk.css";

export const PTT_HOLD_LABEL = "Basılı tut ve konuş";
const SECONDS = Math.floor(CAPTURE_MAX_SEGMENT_MS / 1000);

type Controller = Pick<RealtimeTutorController, "talkHeld" | "holdToTalk" | "releaseTalk" | "cancelTalk" | "readLevels">;
type Press = { source: "pointer" | "keyboard" | "toggle"; id?: number; x: number; y: number; locked: boolean };

function RecordingTime() {
  const [left, setLeft] = useState(SECONDS);
  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => setLeft(Math.max(0, SECONDS - Math.floor((Date.now() - start) / 1000))), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="cx-ptt-remaining" aria-live="off">{left} sn</span>;
}

/** The same microphone gesture is used on the board, in chat and on desktop.
 * Only a completed hold or an intentional second press may submit.
 * Lost capture, leaving the call, and browser interruptions always discard. */
export function PushToTalk({ tutor, disabled, compact = false }: {
  tutor: Controller; disabled: boolean; compact?: boolean;
}) {
  const hint = useId();
  const press = useRef<Press | null>(null);
  const sendPress = useRef(false);
  const cancel = useRef(tutor.cancelTalk);
  cancel.current = tutor.cancelTalk;
  const [locked, setLocked] = useState(false);
  const holding = tutor.talkHeld && !disabled;

  function finish(send: boolean) {
    if (!press.current) return;
    press.current = null;
    setLocked(false);
    if (send) tutor.releaseTalk();
    else cancel.current?.();
  }

  useEffect(() => {
    // Window blur is different from moving focus between the locked controls.
    const discard = () => {
      if (!press.current) return;
      press.current = null;
      setLocked(false);
      cancel.current?.();
    };
    const visibility = () => { if (document.hidden) discard(); };
    const escape = (event: KeyboardEvent) => {
      if (!press.current || event.key !== "Escape") return;
      event.preventDefault();
      discard();
    };
    window.addEventListener("blur", discard);
    window.addEventListener("pagehide", discard);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("blur", discard);
      window.removeEventListener("pagehide", discard);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("keydown", escape, true);
      if (press.current) cancel.current?.();
      press.current = null;
    };
  }, []);

  useEffect(() => {
    if (holding) return;
    if (disabled && press.current) cancel.current?.();
    press.current = null;
    setLocked(false);
  }, [disabled, holding]);

  function start(source: Press["source"], x = 0, y = 0, id?: number) {
    if (disabled || press.current) return;
    const toggle = source === "toggle";
    press.current = { source, x, y, id, locked: toggle };
    setLocked(toggle);
    tutor.holdToTalk();
  }

  const label = locked ? "Soruyu gönder" : PTT_HOLD_LABEL;
  const icon = locked ? <SendHorizontal aria-hidden="true" />
    : holding ? <MicBars readLevels={tutor.readLevels} /> : <Mic aria-hidden="true" />;
  return (
    <div className="cx-ptt" data-compact={compact} data-recording={holding} data-locked={locked}>
      <span id={hint} className="sr-only">
        Bırakınca gönderilir. İptal için sola, kilitlemek için yukarı kaydır.
        Boşluk tuşunu basılı tut veya Enter ile başlatıp tekrar Enter ile gönder. Escape iptal eder.
        En fazla {SECONDS} saniye sonra gönderilir.
      </span>
      {holding && (
        <div className="cx-ptt-actions">
          {locked ? (
            <>
              <button type="button" onClick={() => finish(false)} aria-label="Kaydı iptal et"><X size={17} /> İptal</button>
              <span role="status"><LockKeyhole size={15} /> Kayıt açık</span>
            </>
          ) : (
            <>
              <span><ArrowLeft size={16} /> İptal</span>
              <span><ArrowUp size={16} /> Kilitle</span>
            </>
          )}
          <RecordingTime />
        </div>
      )}
      <button
        type="button"
        className={compact ? "cx-rv-ptt" : "cx-call-action cx-call-action--mic"}
        data-held={holding || undefined}
        aria-pressed={holding}
        aria-label={label}
        aria-describedby={hint}
        disabled={disabled}
        onPointerDown={(event) => {
          if (event.isPrimary === false || event.button > 0) return;
          sendPress.current = press.current?.source === "toggle";
          if (press.current) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          start("pointer", event.clientX, event.clientY, event.pointerId);
        }}
        onPointerMove={(event) => {
          const current = press.current;
          if (!current || current.source !== "pointer" || current.id !== event.pointerId || current.locked) return;
          const left = current.x - event.clientX;
          const up = current.y - event.clientY;
          if (left >= 60 && left >= Math.abs(up)) finish(false);
          else if (up >= 54 && up > Math.abs(left)) {
            current.locked = true;
            setLocked(true);
          }
        }}
        onPointerUp={(event) => {
          const current = press.current;
          if (current?.source !== "pointer" || current.id !== event.pointerId) return;
          // After a swipe the browser also sends lostpointercapture and possibly click.
          if (current.locked) current.source = "toggle";
          else finish(true);
        }}
        onPointerCancel={(event) => {
          if (press.current?.id === event.pointerId) finish(false);
        }}
        onLostPointerCapture={(event) => {
          if (press.current?.source === "pointer" && press.current.id === event.pointerId) finish(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== " " && event.key !== "Enter") return;
          event.preventDefault();
          if (event.repeat) return;
          if (press.current?.locked) finish(true);
          else start(event.key === " " ? "keyboard" : "toggle");
        }}
        onKeyUp={(event) => {
          if (event.key === " " && press.current?.source === "keyboard") {
            event.preventDefault();
            finish(true);
          }
        }}
        onClick={(event) => {
          // A screen reader may dispatch a click without any pointer or key events.
          if (sendPress.current && press.current?.locked) finish(true);
          else if (!event.detail) {
            if (press.current?.locked) finish(true);
            else start("toggle");
          }
        }}
        onBlur={() => { if (!press.current?.locked) finish(false); }}
        onContextMenu={event => event.preventDefault()}
      >
        {compact ? <>{icon}{locked ? "Gönder" : holding ? "Bırakınca gönder" : label}</> : <>
          <span className="cx-call-action-btn" aria-hidden="true">{icon}</span>
          <span className="cx-call-action-label">{locked ? "Gönder" : holding ? "Bırak" : "Basılı tut"}</span>
        </>}
      </button>
    </div>
  );
}

/** Gerçek mikrofon düzeyine tepki veren çubuklar (hareket azaltmada sabit). */
export function MicBars({ readLevels }: { readLevels: () => { input: number; output: number } }) {
  const ref = useRef<HTMLSpanElement>(null);
  const readRef = useRef(readLevels);
  readRef.current = readLevels;
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof window === "undefined") return;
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
  }, []);
  return (
    <span ref={ref} className="cx-call-bars" aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => (
        <span key={index} />
      ))}
    </span>
  );
}
