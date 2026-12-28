"use client";

import { useState } from "react";
import { LessonDictation } from "@/components/parity/lesson-dictation";

export function GuestGoalInput({ onChoose }: { onChoose: (text: string) => boolean }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  function edit(value: string) {
    setDraft(value);
    setError(false);
  }
  return <form className="fl2 mt-4" onSubmit={event => {
    event.preventDefault();
    setError(!onChoose(draft));
  }}>
    <label className="mono" htmlFor="fr-goal-text">Ya da hedefini anlat</label>
    <input id="fr-goal-text" type="text" className="fi" autoComplete="off" maxLength={600}
      value={draft} onChange={event => edit(event.target.value)} placeholder="10. sınıf fizik yazılıma çalışıyorum" />
    <LessonDictation draft={draft} edit={edit} />
    {error && <small role="alert">Sınavını netleştiremedim. Bir sınav adı yaz veya yukarıdan seç.</small>}
    {draft.trim() && <button type="submit" className="cta mo">Hedefimle devam et</button>}
  </form>;
}
