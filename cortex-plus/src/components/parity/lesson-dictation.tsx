"use client";

import { useEffect, useRef, useState } from "react";

// Only an already-installed on-device Turkish recognizer. No cloud fallback,
// language pack installation, voice session or automatic answer submission.
type Recognition = {
  lang: string; processLocally: boolean; start(): void; abort(): void;
  onresult?: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void;
  onerror?: () => void; onend?: () => void;
};
type LocalSpeech = {
  new(): Recognition;
  available(options: { langs: string[]; processLocally: true }): Promise<string>;
};

export function LessonDictation({ draft, edit, search = false }: { draft: string; edit: (text: string) => void; search?: boolean }) {
  const turn = useRef<Recognition | null>(null);
  const deadline = useRef<number | undefined>(undefined);
  const [hint, setHint] = useState("");
  const [active, setActive] = useState(false);
  const changed = useRef(draft);
  useEffect(() => { changed.current = draft; }, [draft]);
  function stop() {
    const previous = turn.current;
    turn.current = null;
    window.clearTimeout(deadline.current);
    // Some engines throw if abort is called before pack detection completes.
    try { previous?.abort(); } catch { /* Late callbacks no longer own the draft. */ }
  }
  useEffect(() => {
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
      stop();
      setActive(false);
      setHint("");
      return;
    }
    const unavailable = search ? "Cihazda Türkçe dikte açılamadı. Sınav adını yazabilirsin." : "Cihazda Türkçe dikte açılamadı. Yanıtını yazabilirsin.";
    const Speech = (window as Window & { SpeechRecognition?: LocalSpeech }).SpeechRecognition;
    if (!Speech?.available || !Speech.prototype || !("processLocally" in Speech.prototype)) return setHint(unavailable);
    let rec: Recognition;
    try { rec = new Speech(); } catch { return setHint(unavailable); }
    turn.current = rec;
    setActive(true);
    setHint(search ? "Sınavın adını söyle." : "Dinliyorum. Dökümü kontrol etmeden göndermeyeceğim.");
    function finish(message: string) {
      if (turn.current !== rec) return;
      window.clearTimeout(deadline.current);
      turn.current = null;
      setActive(false);
      setHint(message);
    }
    function expire() {
      if (turn.current !== rec) return;
      stop();
      setActive(false);
      setHint("Dikte durdu. Yazın korundu.");
    }
    deadline.current = window.setTimeout(expire, 10_000);
    try {
      // Some engines expose SpeechRecognition even without any audio input.
      // Do not open the speech service in that case. No recording or permission prompt.
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (turn.current !== rec) return;
        if (document.hidden || changed.current !== draft) return expire();
        if (!devices.some(device => device.kind === "audioinput")) return finish(unavailable);
      }
      if (await Speech.available({ langs: ["tr-TR"], processLocally: true }) !== "available") return finish(unavailable);
      if (turn.current !== rec) return;
      // An availability promise can settle before visibilitychange is dispatched.
      // Do not start recording after the student left or switched to typing.
      if (document.hidden || changed.current !== draft) return expire();
      window.clearTimeout(deadline.current);
      deadline.current = window.setTimeout(expire, 90_000);
      rec.lang = "tr-TR";
      rec.processLocally = true;
      if (!rec.processLocally) return finish(unavailable);
      rec.onresult = e => {
        if (turn.current !== rec) return;
        if (document.hidden) return expire();
        // One event can contain several segments. Losing the last one can invert
        // the student's claim ("… değil"). Each segment's other entries are alternatives.
        const segments = Array.from(e.results ?? []);
        if (segments.some(segment => segment.isFinal === false)) return;
        const parts = segments.map(segment => segment[0]?.transcript?.trim());
        const words = parts.every(Boolean) ? parts.join(" ") : "";
        const merged = [draft, words].filter(Boolean).join(" ");
        if (!words || changed.current !== draft || merged.length > 600) return finish("Yazını korudum. Duyamadığım kısmı yazar mısın?");
        edit(merged);
        finish(search ? "Duyduğumu yazdım. Sınavı listeden seçebilirsin." : "Duyduğumu yazdım. Düzeltip kendin gönderebilirsin.");
      };
      rec.onerror = () => finish(unavailable);
      rec.onend = () => finish("Net duyamadım. Yazabilir veya yeniden deneyebilirsin.");
      rec.start();
    } catch { finish(unavailable); }
  }
  return <>
    <button className="als-secondary min-h-11" type="button" onClick={dictate}>{active ? "Dikteyi iptal et" : search ? "Sesle ara · cihazda" : "Sesle yaz · cihazda"}</button>
    {hint && <small role="status">{hint}</small>}
  </>;
}
