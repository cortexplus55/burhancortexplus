"use client";

import { useEffect, useRef, useState } from "react";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";

export function Listen({ text, className = "lp-open" }: { text: string; className?: string }) {
  const active = useRef<symbol | null>(null);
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
      speakTurkish(text, {
        localOnly: true, cancelled: () => active.current !== turn,
        onEnd: () => { active.current = null; setStatus("idle"); },
        onError: () => { active.current = null; setStatus("silent"); },
      });
    }}>{status === "playing" ? "Dinlemeyi durdur" : "Dinle · cihaz sesi"}</button>
    {status === "silent" && <p role="status">Yerel Türkçe ses kullanılamıyor. Metinden devam edebilirsin.</p>}
  </>;
}
