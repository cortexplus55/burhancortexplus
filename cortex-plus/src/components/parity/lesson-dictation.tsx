"use client";

import { useEffect, useRef, useState } from "react";

// Only an already-installed on-device Turkish recognizer. No cloud fallback,
// language pack installation, voice session or automatic answer submission.
type Recognition = {
  lang: string; processLocally: boolean; start(): void; abort(): void;
  onresult?: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror?: () => void; onend?: () => void;
};
type LocalSpeech = {
  new(): Recognition;
  available(options: { langs: string[]; processLocally: true }): Promise<string>;
};

export function LessonDictation({ draft, edit }: { draft: string; edit: (text: string) => void }) {
  const turn = useRef<Recognition | null>(null);
  const [hint, setHint] = useState("");
  const [active, setActive] = useState(false);
  const changed = useRef(draft);
  useEffect(() => { changed.current = draft; }, [draft]);
  useEffect(() => {
    const stop = () => {
      const previous = turn.current;
      turn.current = null;
      previous?.abort();
    };
    const background = () => {
      if (!document.hidden || !turn.current) return;
      stop();
      setActive(false);
      setHint("Dikte durdu. Yazın korundu.");
    };
    document.addEventListener("visibilitychange", background);
    return () => {
      document.removeEventListener("visibilitychange", background);
      stop();
    };
  }, []);
  async function dictate() {
    if (turn.current) {
      const previous = turn.current;
      turn.current = null;
      previous.abort();
      setActive(false);
      setHint("");
      return;
    }
    const unavailable = "Cihazda Türkçe dikte açılamadı. Yanıtını yazabilirsin.";
    const Speech = (window as Window & { SpeechRecognition?: LocalSpeech }).SpeechRecognition;
    if (!Speech?.available || !("processLocally" in Speech.prototype)) return setHint(unavailable);
    let rec: Recognition;
    try { rec = new Speech(); } catch { return setHint(unavailable); }
    turn.current = rec;
    setActive(true);
    setHint("Dinliyorum. Dökümü kontrol etmeden göndermeyeceğim.");
    function finish(message: string) {
      if (turn.current !== rec) return;
      turn.current = null;
      setActive(false);
      setHint(message);
    }
    try {
      if (await Speech.available({ langs: ["tr-TR"], processLocally: true }) !== "available") return finish(unavailable);
      if (turn.current !== rec) return;
      rec.lang = "tr-TR";
      rec.processLocally = true;
      if (!rec.processLocally) return finish(unavailable);
      rec.onresult = e => {
        if (turn.current !== rec) return;
        const words = e.results[0]?.[0]?.transcript.trim();
        const merged = [draft, words].filter(Boolean).join(" ");
        if (!words || changed.current !== draft || merged.length > 600) return finish("Yazını korudum. Duyamadığım kısmı yazar mısın?");
        edit(merged);
        finish("Duyduğumu yazdım. Düzeltip kendin gönderebilirsin.");
      };
      rec.onerror = () => finish(unavailable);
      rec.onend = () => finish("Net duyamadım. Yazabilir veya yeniden deneyebilirsin.");
      rec.start();
    } catch { finish(unavailable); }
  }
  return <>
    <button className="als-secondary min-h-11" type="button" onClick={dictate}>{active ? "Dikteyi iptal et" : "Sesle yaz · cihazda"}</button>
    {hint && <small role="status">{hint}</small>}
  </>;
}
