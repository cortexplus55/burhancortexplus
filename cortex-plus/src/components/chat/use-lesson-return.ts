"use client";

import { useEffect, useState } from "react";
import { HISTORY_ENDPOINT } from "@/lib/tutor/realtime/retention";

// The chat stays mounted. A hidden history view must not expose an obsolete
// snapshot on restore or reset the student's unfinished composer.
export function useLessonReturn(conversation:string | undefined, voice:string | null, erase:()=>void) {
  const [view,setView] = useState<"open"|"checking"|"blocked">("open");
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    if (!conversation) return;
    let reading:AbortController | undefined;
    function cover() {
      reading?.abort();
      setView("checking");
    }
    async function verify() {
      cover();
      const controller = new AbortController();
      reading = controller;
      try {
        const response = await fetch(HISTORY_ENDPOINT, {
          method:"POST", cache:"no-store", signal:controller.signal, headers:{"Content-Type":"application/json"},
          body:JSON.stringify({conversation,voice}),
        });
        if (!response.ok) throw Error();
        const result = await response.json();
        if (typeof result.voice !== "boolean") throw Error();
        if (controller.signal.aborted) return;
        if (voice && !result.voice) erase();
        setView("open");
      } catch {
        if (!controller.signal.aborted) setView("blocked");
      }
    }
    const visible = () => document.hidden ? cover() : void verify();
    const restore = (e:PageTransitionEvent) => { if (e.persisted) void verify(); };
    window.addEventListener("pagehide",cover);
    window.addEventListener("pageshow",restore);
    document.addEventListener("visibilitychange",visible);
    if (retry) void verify();
    return () => {
      reading?.abort();
      window.removeEventListener("pagehide",cover);
      window.removeEventListener("pageshow",restore);
      document.removeEventListener("visibilitychange",visible);
    };
  }, [conversation,voice,erase,retry]);
  return {view, retry:() => setRetry(n => n+1)};
}
