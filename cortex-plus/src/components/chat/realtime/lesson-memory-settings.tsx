"use client";

import { HistoryControls } from "./history-controls";
import { notifyLessonPrivacy, onLessonPrivacy } from "@/lib/auth/lesson-privacy";
import { HISTORY_REVISION, EMPTY_HISTORY, type Retention } from "@/lib/tutor/realtime/retention";
import { useCallback, useEffect, useState } from "react";
import { MEMORY_ENDPOINT, STYLES, STYLE_NAMES, type LessonMemory, type LessonStyle } from "@/lib/tutor/realtime/lesson-memory";

export function LessonMemorySettings() {
  const [revision,setRevision] = useState("");
  const [history,setHistory] = useState<Retention>(EMPTY_HISTORY);
  const [notice,setNotice] = useState("");
  const [memory, setMemory] = useState<LessonMemory | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "busy" | "saved" | "failed" | "unavailable">("loading");
  const invalidate = useCallback(() => {
    setRevision("");
    setHistory(EMPTY_HISTORY);
    setMemory(null);
    setState("unavailable");
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(MEMORY_ENDPOINT, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw Error();
        const body = await response.json();
        if (controller.signal.aborted) return;
        setRevision(body.revision ?? "");
        setHistory(body.history ?? EMPTY_HISTORY);
        setMemory(body.memory ?? null);
        setState("ready");
      }).catch(() => { if (!controller.signal.aborted) setState("unavailable"); });
    const off = onLessonPrivacy(() => { controller.abort(); invalidate(); });
    return () => { controller.abort(); off(); };
  }, [invalidate]);

  async function changeHistory(next:Retention, clearMemory = false) {
    setState("busy");
    try {
      const res = await fetch(MEMORY_ENDPOINT, { method:"PATCH", headers:{ "Content-Type":"application/json", [HISTORY_REVISION]:revision },
        body:JSON.stringify({ history:next, ...(clearMemory ? { clearMemory:true } : {}) }) });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (!result.revision) throw Error();
      setRevision(result.revision);
      notifyLessonPrivacy("consent");
      setHistory(next);
      if (clearMemory) setMemory(null);
      setNotice(clearMemory ? "Kayıt ve ders hafızası kapatıldı." : "Geçmiş tercihi güncellendi.");
      setState("saved");
    } catch { invalidate(); }
  }

  async function save(next: LessonMemory | null) {
    setNotice("");
    setState("busy");
    try {
      const response = await fetch(MEMORY_ENDPOINT, {
        method: "PATCH", headers: { "Content-Type": "application/json", [HISTORY_REVISION]:revision }, body: JSON.stringify(next),
      });
      if (!response.ok) throw Error();
      setMemory(next);
      setState("saved");
    } catch { setState("failed"); }
  }

  return (
    <fieldset className="cx-rv-settings-group cx-lesson-memory" disabled={state === "busy" || state === "loading" || state === "unavailable"}>
      <legend>Ders hafızası</legend>
      <p className="cx-rv-settings-note">
        {memory ? "Tercihler bir sonraki görüşmede uygulanır. Hafızayı silmek sohbetlerini silmez."
          : "İzin verirsen anlatım tercihin hesabına kaydedilir. Son sesli dersindeki konu ve isteklerin bir sonraki derste kullanılabilir."}
      </p>
      {memory ? <>
        <label>Anlatım
          <select value={memory.style} onChange={event => void save({ ...memory, style: event.target.value as LessonStyle })}>
            {STYLES.map(value => <option key={value} value={value}>{STYLE_NAMES[value]}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={memory.resume} onChange={event => void save({ ...memory, resume: event.target.checked })} /> Son konuyu hatırlat</label>
        <button type="button" onClick={() => void save(null)}>Hafızayı kapat ve tercihimi sil</button>
      </> : <button type="button" onClick={() => void save({ style: "auto", resume: true })}>Ders hafızasına izin ver</button>}
      <label><input type="checkbox" checked={history.transcript} onChange={e => void changeHistory({ ...history, transcript:e.target.checked })} /> Konuşma metnini sakla</label>
      <label><input type="checkbox" checked={history.board} onChange={e => void changeHistory({ ...history, board:e.target.checked })} /> Tahta özetlerini sakla</label>
      <p className="cx-rv-settings-note">Bu iki izin yalnız bu oturumdaki sonraki sesli dersler için geçerlidir. Ses dosyası sohbet geçmişine eklenmez.</p>
      {(history.transcript || history.board || memory) &&
        <button type="button" onClick={() => void changeHistory(EMPTY_HISTORY,true)}>Kayıt ve ders hafızasını kapat</button>}
      {revision && <HistoryControls revision={revision} onInvalid={invalidate} onReset={next => {
        setRevision(next);
        setHistory(EMPTY_HISTORY); setNotice("Geçmiş silindi ve yeni kayıt kapatıldı."); setState("saved");
      }} />}
      <span className="cx-rv-settings-note" role="status">
        {state === "failed" ? "Tercih kaydedilemedi. Tekrar dene." :
          state === "unavailable" ? "Oturum veya izin doğrulanamadı. Ayarları tekrar aç." :
          state === "saved" ? notice || (memory ? "Kaydedildi." : "Ders hafızası kapatıldı.") :
          state === "busy" ? "Kaydediliyor…" : ""}
      </span>
    </fieldset>
  );
}
