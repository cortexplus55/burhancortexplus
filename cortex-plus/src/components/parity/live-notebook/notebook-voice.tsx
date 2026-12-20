"use client";

import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { LoaderCircle, Pause, Play, Square, Volume2 } from "lucide-react";
import type { NarrationTrack } from "./live-engine";
import { planNotebookVoice } from "./voice-plan";
import { createVoicePlayer, isLocalTurkishVoice, type VoiceRate } from "./voice-player";

const unavailable = () => false;
function subscribe(notify: () => void) {
  let synth: SpeechSynthesis;
  try {
    synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return () => {};
    synth.addEventListener?.("voiceschanged", notify);
  } catch { return () => {}; }
  // Bazı cihazlar ses listesini sonradan doldurur ancak olay göndermez.
  // İlk açılışta bir kez daha bak. Ayarlardan döndüğünde de listeyi yenile.
  const timer = localVoice() ? undefined : window.setTimeout(notify, 1_200);
  const refresh = () => { if (!document.hidden) notify(); };
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    synth.removeEventListener?.("voiceschanged", notify);
  };
}
function localVoice() {
  try {
    return typeof SpeechSynthesisUtterance !== "undefined" &&
      !!window.speechSynthesis?.getVoices().some(isLocalTurkishVoice);
  } catch { return false; }
}
const noSubscription = () => () => {};
export function useLocalNotebookVoice(enabled: boolean) {
  return useSyncExternalStore(enabled ? subscribe : noSubscription, enabled ? localVoice : unavailable, unavailable);
}

type Status = "idle" | "loading" | "playing" | "paused";
const rates: VoiceRate[] = [1, 1.25, 1.5, 0.75];

export function useNotebookVoice(
  enabled: boolean, stepKey: string, begin: () => NarrationTrack | null, position?: string,
) {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [rate, setRate] = useState<VoiceRate>(1);
  const session = useRef<{ player: ReturnType<typeof createVoicePlayer>; track: NarrationTrack } | null>(null);

  const stop = useCallback(() => {
    const previous = session.current;
    session.current = null;
    previous?.player.stop();
    previous?.track.release();
    setStatus("idle");
    setMessage("");
  }, []);

  useLayoutEffect(() => {
    if (!enabled) return;
    function hide() {
      // Ekran kilidi/uygulama değişiminde son sözcüğü koru, kendiliğinden başlatma.
      if (document.hidden && session.current) {
        session.current.player.pause();
        setStatus("paused");
      }
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [enabled, stepKey, begin, position, stop]);

  function play() {
    if (session.current || !enabled) return;
    // Okuma sırasında örneğin metni de işaretlenebilir olmalı. İlk isteği
    // dokunuşun içinde tut, kalemi yerleştirmeden önce sözcükleri çiz.
    flushSync(() => setStatus("loading"));
    const track = begin();
    if (!track) return setStatus("idle");
    const plan = planNotebookVoice(track.elements);
    if (!plan.length) {
      track.release();
      setStatus("idle");
      setMessage("Bu adımda okunacak anlatım yok.");
      return;
    }
    // Önceki cihaz okuyucusunda olduğu gibi yalnız aynı sekmedeki sıra numarası.
    let start = 0;
    if (position) {
      try {
        const saved = Number(sessionStorage.getItem(position));
        if (Number.isInteger(saved) && saved > 0 && saved < plan.length) start = saved;
      } catch { /* Kayıt olmadan da dinlenebilir. */ }
    }
    const chunks = plan.slice(start);
    let startedPhrase = -1;
    const player = createVoicePlayer(chunks, {
      onPhrase(index) {
        if (session.current?.track !== track) return;
        const indices = chunks[index].cues.map(cue => cue.unit);
        if (indices.some(i => !track.elements[i]?.isConnected)) return stop();
        if (position) {
          try { sessionStorage.setItem(position, String(start + index)); } catch { /* isteğe bağlı */ }
        }
        // Duraklatmadan dönüşte aynı satırın başına kayma.
        if (startedPhrase !== index) track.phrase(indices);
        startedPhrase = index;
        setStatus("playing");
      },
      onPhraseEnd() {
        if (session.current?.track !== track) return;
        // Sonraki parçanın başlaması gecikebilir. Eski kalem ekranda kalmasın.
        track.phrase([]);
        setStatus("loading");
      },
      onWord(unit) {
        if (session.current?.track !== track) return;
        if (!track.elements[unit]?.isConnected) return stop();
        track.word(unit);
      },
      onEnd() {
        if (session.current?.track !== track) return;
        if (position) {
          try { sessionStorage.removeItem(position); } catch { /* isteğe bağlı */ }
        }
        stop();
      },
      onError(reason) {
        if (session.current?.track !== track) return;
        stop();
        setMessage(reason === "busy" ? "Önce diğer seslendirmeyi durdur." :
          "Seslendirme kesildi. Metinden devam edebilir veya yeniden deneyebilirsin.");
      },
    });
    session.current = { player, track };
    setMessage("");
    player.setRate(rate);
    player.start();
  }

  function toggle() {
    const player = session.current?.player;
    if (!player) return play();
    if (status === "paused") {
      setStatus("loading");
      player.resume();
    } else {
      player.pause();
      setStatus("paused");
    }
  }

  function changeRate() {
    const next = rates[(rates.indexOf(rate) + 1) % rates.length];
    session.current?.player.setRate(next);
    setRate(next);
  }

  const active = enabled && status !== "idle";
  const label = !active ? "Dinle · cihaz sesi" : status === "paused" ? "Anlatıma devam et" : "Anlatımı duraklat";
  const Icon = !active ? Volume2 : status === "paused" ? Play : status === "loading" ? LoaderCircle : Pause;
  const speedLabel = "Sonraki bölümün anlatım hızı " + String(rate).replace(".", ",") + " kat. Değiştir";
  const controls = enabled ? (
    <div className="lw-voice" role="group" aria-label="Sesli anlatım">
      <button type="button" className={active ? "lw-btn lw-btn--icon lw-voice-pause" : "lw-btn lw-voice-start"}
        onClick={toggle} aria-label={label} title={label}>
        <Icon className="h-4 w-4" aria-hidden />
        {!active && <span>Dinle</span>}
      </button>
      {active && <>
        <button type="button" className="lw-btn lw-btn--speed lw-voice-rate" aria-label={speedLabel}
          title={speedLabel} onClick={changeRate}>{String(rate).replace(".", ",")}×</button>
        <button type="button" className="lw-btn lw-btn--icon lw-voice-stop" aria-label="Anlatımı bitir"
          title="Anlatımı bitir" onClick={() => {
            if (position) {
              try { sessionStorage.removeItem(position); } catch { /* isteğe bağlı */ }
            }
            stop();
          }}><Square className="h-4 w-4" aria-hidden /></button>
      </>}
    </div>
  ) : null;
  return { active, controls, message: enabled ? message : "", stop };
}
