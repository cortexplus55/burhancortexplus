"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Loader2, Mic, Square, Timer, Volume2 } from "lucide-react";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import {
  isRecordingSupported,
  startRecording,
  transcribe,
  type Recorder,
} from "@/lib/learning/voice-recorder";
import {
  dontKnowNote,
  isDontKnow,
  type OralProbeKind,
  visibleProbe,
} from "@/lib/learning/oral-exam";
import type { OralTeacherMoodId } from "@/lib/learning/oral-exam-chrome";
import { oralDeskAnswer } from "@/lib/learning/oral-first-answer";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { cleanFeedbackText, feedbackKicker } from "@/lib/learning/feedback-copy";
import { OralReadPause, useOralQuestionSession } from "@/components/learning/oral/oral-question-session";
import { EmojiLabel } from "@/components/ui/emoji-label";

/**
 * Sözlü soru ekranı: küre + soru metni + mikrofon + yazılı yedek.
 * Mikrofon reddedilirse yazılı mod sürer.
 *
 * Okuma payı ve süre Çalışma Stüdyosu'ndaki Sözlü Sınav'la ortak oturum kancasından (1 Aralık 2026,
 * `useOralQuestionSession`): her soru açılınca 5 sn "Soruyu oku", sınav süresi o arada durur; "Cevaba başla",
 * mikrofon ya da yazmaya başlamak payı bitirir. Süre bütün sınavındır (`scope: "session"`).
 */
export function OralAnswerDesk({
  index,
  total,
  prompt,
  probeKind,
  hint,
  persona,
  minutes,
  value,
  busy,
  onChange,
  onProbe,
  onAdvance,
  onFinish,
}: {
  index: number;
  total: number;
  prompt: string;
  probeKind: OralProbeKind;
  hint?: string | null;
  persona: OralTeacherMoodId;
  minutes: number;
  value: string;
  busy?: boolean;
  onChange: (value: string) => void;
  /** Takip sorusu açılınca metni (hakem takip cevabının neye verildiğini görsün; 29 Ekim 2026). */
  onProbe?: (question: string) => void;
  /** `firstAnswer`: takip sorusu açıldıysa takipten önceki cevap (notta ayrıca değerlendirilir). */
  onAdvance: (answer: string, firstAnswer?: string) => void;
  onFinish: (answer: string, firstAnswer?: string) => void;
}) {
  const session = useOralQuestionSession({ questionKey: index, answerSeconds: minutes * 60, scope: "session" });
  const left = session.answerLeft;
  const [probe, setProbe] = useState<{ question: string; hint: string | null } | null>(null);
  const [follow, setFollow] = useState("");
  const [note, setNote] = useState("");
  const [micNote, setMicNote] = useState(
    isRecordingSupported() ? "" : "Mikrofon izni verilmedi. Cevaplarını yazarak verebilirsin.",
  );
  const [micPhase, setMicPhase] = useState<"idle" | "opening" | "recording" | "transcribing">("idle");
  const recording = micPhase === "recording";
  const [recSec, setRecSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [status, setStatus] = useState<"speaking" | "listening" | "thinking">("speaking");
  const [confirmBlank, setConfirmBlank] = useState(false);
  const capture = useRef<{ controller: AbortController; recorder: Recorder | null } | null>(null);
  const mainAnswer = useRef("");
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  const cancelInput = useCallback(() => {
    const active = capture.current;
    if (!active) return;
    capture.current = null;
    active.controller.abort();
    active.recorder?.cancel();
    setMicPhase("idle");
    setLevel(0);
    setStatus("listening");
  }, []);

  useLayoutEffect(() => {
    const onVisibility = () => { if (document.hidden) cancelInput(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", cancelInput);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", cancelInput);
      cancelInput();
    };
  }, [cancelInput, index, prompt]);

  useEffect(() => {
    setProbe(null);
    setFollow("");
    setNote("");
    setConfirmBlank(false);
    setStatus("speaking");
    let cancelled = false;
    speakTurkish(prompt, {
      cancelled: () => cancelled,
      onEnd: () => {
        if (!cancelled) setStatus("listening");
      },
      onError: () => {
        if (!cancelled) setStatus("listening");
      },
    });
    return () => {
      cancelled = true;
      stopSpeech();
    };
  }, [prompt, index]);

  useEffect(() => {
    if (!recording) {
      setRecSec(0);
      return;
    }
    const timer = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  function finishNow() {
    cancelInput();
    stopSpeech();
    const out = oralDeskAnswer({ probeOpen: Boolean(probe), firstAnswer: mainAnswer.current, follow, value });
    onFinish(out.answer, out.firstAnswer);
  }

  useEffect(() => {
    if (left === 0) finishNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || document.hidden) return;
      if (event.code === "Space") {
        // Odak bir düğmedeyse Space o düğmenin yerel tıklamasına aittir.
        const page = (target: EventTarget | null) =>
          target === window || target === document || target === document.body || target === document.documentElement;
        if (!page(event.target) || !page(document.activeElement) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (micPhase !== "idle" || left <= 0) return;
        event.preventDefault();
        void listen();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [micPhase, value, follow, probe, busy, index, prompt, left]);

  function clock(sec: number) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  async function listen() {
    if (capture.current || document.hidden || left <= 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    capture.current = { controller, recorder: null };
    stopSpeech();
    // Mikrofona basan öğrenci cevaba başlamıştır: okuma payı biter (stüdyoyla aynı kural).
    session.beginAnswer();
    setMicNote("");
    setStatus("listening");
    setMicPhase("opening");
    const next = await startRecording({
      onLevel: nextLevel => { if (!signal.aborted) setLevel(nextLevel); },
    }).catch(() => null);
    // İzin penceresi açıkken öğrenci soruyu değiştirmiş veya ekranı kapatmış olabilir.
    if (signal.aborted || document.hidden) {
      next?.cancel();
      if (!signal.aborted) cancelInput();
      return;
    }
    if (!next) {
      cancelInput();
      setMicNote("Mikrofon izni verilmedi. Cevaplarını yazarak verebilirsin.");
      return;
    }
    capture.current.recorder = next;
    setMicPhase("recording");
  }

  async function stopListen() {
    const active = capture.current;
    if (!active?.recorder || micPhase !== "recording") return;
    const { signal } = active.controller;
    setMicPhase("transcribing");
    setLevel(0);
    setStatus("thinking");
    const blob = await active.recorder.stop().catch(() => null);
    if (signal.aborted) return;
    active.recorder = null;
    const text = blob ? await transcribe(blob, signal).catch(() => null) : null;
    if (signal.aborted) return;
    capture.current = null;
    setMicPhase("idle");
    setStatus("listening");
    if (!text) {
      setMicNote("Sesini çözemedim. Tekrar konuş ya da yaz.");
      return;
    }
    if (probe) setFollow((prev) => (prev ? `${prev} ${text}` : text));
    else {
      const draft = textRef.current?.value ?? value;
      onChange(draft ? `${draft} ${text}` : text);
    }
  }

  function submit() {
    if (busy || !(probe ? follow : value).trim()) return;
    cancelInput();
    stopSpeech();
    if (probe) {
      const out = oralDeskAnswer({ probeOpen: true, firstAnswer: mainAnswer.current, follow, value });
      if (index + 1 < total) onAdvance(out.answer, out.firstAnswer);
      else onFinish(out.answer, out.firstAnswer);
      return;
    }
    if (isDontKnow(value)) {
      setNote(dontKnowNote());
      if (index + 1 < total) onAdvance(value.trim());
      else onFinish(value.trim());
      return;
    }
    const next = visibleProbe({
      answer: value,
      probeKind,
      persona,
      alreadyProbed: false,
      hint,
      question: prompt,
    });
    if (next) {
      mainAnswer.current = value.trim();
      setProbe(next);
      onProbe?.(next.question);
      setFollow("");
      setStatus("speaking");
      speakTurkish(next.question, {
        onEnd: () => setStatus("listening"),
        onError: () => setStatus("listening"),
      });
      return;
    }
    if (index + 1 < total) onAdvance(value);
    else onFinish(value);
  }

  function markDontKnow() {
    cancelInput();
    if (!confirmBlank) {
      setConfirmBlank(true);
      return;
    }
    onChange("bilmiyorum");
    if (index + 1 < total) onAdvance("bilmiyorum");
    else onFinish("bilmiyorum");
  }

  const currentValue = probe ? follow : value;
  const statusLabel = recording
    ? "🎙️ Seni dinliyorum..."
    : status === "speaking"
      ? "Öğretmen konuşuyor…"
      : status === "thinking"
        ? "Öğretmen düşünüyor…"
        : "Öğretmen dinliyor";
  const orbScale = recording ? 0.92 + Math.min(0.55, level * 1.4) : 1;

  return (
    <section {...studioScreen(95)} className="cp-oral cp-oral-desk">
      <header className="cp-oral-desk-bar">
        <span className="cp-oral-chip">Soru {index + 1}/{total}</span>
        <span
          className={`cp-oral-timer-pill${left <= 60 ? " is-urgent" : ""}${session.reading ? " is-paused" : ""}`}
          data-testid="oral-session-timer"
        >
          <Timer className="h-4 w-4" aria-hidden />
          {clock(left)}
        </span>
        {/* `busy` yalnız gönder düğmesini kilitler (30 Ekim 2026): son cevap "Gönderiliyor…"dayken de
            sınav bitirilebilir; oturum bekleme ekranına geçer, süren istek sonucu getirir. */}
        <button
          type="button"
          className="cp-oral-end-btn"
          onClick={finishNow}
        >
          Sınavı bitir
        </button>
      </header>

      <div
        className={`cp-oral-orb-wrap is-${status}${recording ? " is-recording" : ""}`}
        style={{ "--cp-oral-level": String(orbScale) } as CSSProperties}
        aria-hidden
      >
        <div className="pm-orb cp-oral-orb" />
      </div>
      <p className="cp-oral-status" aria-live="polite">
        <EmojiLabel text={micPhase === "opening" ? "Mikrofon açılıyor…" : statusLabel} />
      </p>
      {recording ? (
        <p className="cp-oral-listen-clock" aria-live="polite">
          {clock(recSec)}
        </p>
      ) : null}

      <article className="cp-oral-question-card">
        <h1>
          <RichBody text={prompt} inline />
        </h1>
        {session.reading && !probe ? (
          <OralReadPause
            left={session.readLeft}
            answerSeconds={minutes * 60}
            scope="session"
            onStart={session.beginAnswer}
            className="ls-oral-prep--desk"
          />
        ) : null}
        <button
          type="button"
          className="cp-oral-textbtn"
          onClick={() => {
            cancelInput();
            setStatus("speaking");
            speakTurkish(probe?.question || prompt, {
              onEnd: () => setStatus("listening"),
              onError: () => setStatus("listening"),
            });
          }}
        >
          <Volume2 className="h-4 w-4" aria-hidden />
          Soruyu dinle
        </button>
      </article>

      {probe ? (
        <div className="cp-oral-probe" role="status">
          <p className="cp-oral-probe-label">Öğretmen soruyor</p>
          <strong>
            <RichBody text={probe.question} inline />
          </strong>
          {cleanFeedbackText(probe.hint ?? "") ? (
            <p>
              {feedbackKicker(false)}: <RichBody text={cleanFeedbackText(probe.hint ?? "")} inline />
            </p>
          ) : null}
        </div>
      ) : null}

      {note ? <p role="status">{note}</p> : null}
      {micNote ? <p role="status" className="cp-oral-mic-banner">{micNote}</p> : null}

      <div className="cp-oral-answer-block">
        <button
          type="button"
          className={`cp-oral-mic-btn${recording ? " is-recording" : ""}`}
          aria-label={recording ? "Kaydı bitir" : "Konuşarak cevapla"}
          aria-busy={micPhase === "opening" || micPhase === "transcribing"}
          aria-disabled={micPhase === "opening" || micPhase === "transcribing"}
          onClick={() => (recording ? void stopListen() : void listen())}
        >
          {recording ? <Square className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
        </button>
        <p className="cp-oral-mic-label">
          {recording ? `Kaydı bitir · ${clock(recSec)}` : "Konuşarak cevapla"}
        </p>
        <textarea
          ref={textRef}
          className="cp-exam-oral-input"
          rows={3}
          aria-label={probe ? "Takip cevabın" : "Cevabın"}
          placeholder="Konuşarak veya yazarak yanıtla"
          value={currentValue}
          onChange={(event) => {
            // Yazmaya başlayan öğrenci cevaba başlamıştır: okuma payı biter.
            session.beginAnswer();
            if (micPhase === "opening") cancelInput();
            if (probe) setFollow(event.target.value);
            else onChange(event.target.value);
          }}
        />
      </div>

      <div className="cp-oral-desk-footer">
        <button type="button" className="cp-oral-ghost" onClick={markDontKnow}>
          {confirmBlank ? "Emin misin? Boş bırak" : "Bilmiyorum"}
        </button>
        <button
          type="button"
          className="cp-oral-cta"
          disabled={busy || (!probe && !value.trim()) || (Boolean(probe) && !follow.trim())}
          aria-busy={busy}
          onClick={submit}
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Gönderiliyor…
            </>
          ) : (
            "Cevabı gönder"
          )}
        </button>
      </div>
    </section>
  );
}
