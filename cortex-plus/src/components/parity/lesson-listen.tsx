"use client";

import { useEffect, useRef, useState } from "react";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";

export function Listen({ text, className = "als-secondary als-listen min-h-11", position }: { text: string; className?: string; position?: string }) {
  // Keep only a sentence index. Interrupted speech resumes at the unfinished sentence.
  const [resume, setResume] = useState(false);
  useEffect(() => {
    if (!position) return;
    try { setResume(!!sessionStorage.getItem(position)); } catch { /* optional */ }
  }, [position]);
  const active = useRef<symbol | null>(null);
  // Yalnız bellekte tut. Duraklatıp döndüğünde yarım kalan cümlenin sesi değişmesin.
  const localVoice = useRef<SpeechSynthesisVoice | null>(null);
  const [status, setStatus] = useState<"idle" | "playing" | "silent">("idle");
  function stop() {
    if (!active.current) return;
    active.current = null;
    stopSpeech();
    setStatus("idle");
  }
  useEffect(() => {
    function background() { if (document.hidden) stop(); }
    document.addEventListener("visibilitychange", background);
    return () => {
      document.removeEventListener("visibilitychange", background);
      if (active.current) { active.current = null; stopSpeech(); }
    };
  }, []);
  return <>
    <button className={className} type="button" onClick={() => {
      if (active.current) return stop();
      const turn = active.current = Symbol();
      setStatus("playing");
      const parts = position ? text.split(/(?<=[.!?])\s+/u).filter(Boolean) : [text];
      let index = 0;
      if (position) {
        try { index = Number(sessionStorage.getItem(position)); } catch { /* optional */ }
        if (!Number.isInteger(index) || index < 0 || index >= parts.length) index = 0;
      }
      function play() {
        if (active.current !== turn) return;
        if (position) {
          try { sessionStorage.setItem(position, String(index)); } catch { /* optional */ }
          setResume(true);
        }
        speakTurkish(parts[index], {
          localOnly: true, localVoice, cancelled: () => active.current !== turn,
          onEnd: () => {
            if (active.current !== turn) return;
            if (++index < parts.length) return play();
            if (position) {
              try { sessionStorage.removeItem(position); } catch { /* optional */ }
              setResume(false);
            }
            active.current = null;
            localVoice.current = null;
            setStatus("idle");
          },
          onInterrupted: () => {
            if (active.current !== turn) return;
            active.current = null;
            setStatus("idle");
          },
          onError: () => {
            if (active.current !== turn) return;
            active.current = null;
            localVoice.current = null;
            setStatus("silent");
          },
        });
      }
      play();
    }}>{status === "playing" ? "Dinlemeyi durdur" : resume && status !== "silent" ? "Dinlemeye devam et · cihaz sesi" : "Dinle · cihaz sesi"}</button>
    {status === "silent" && <p role="status">Yerel Türkçe ses kullanılamıyor. Metinden devam edebilirsin.</p>}
  </>;
}
