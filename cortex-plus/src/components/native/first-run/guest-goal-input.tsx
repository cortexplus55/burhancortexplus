"use client";

import { useState } from "react";
import { LessonDictation } from "@/components/parity/lesson-dictation";

export function GuestGoalInput({ onChoose, topic = false }: { onChoose: (text: string) => boolean; topic?: boolean }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  function edit(value: string) {
    setDraft(value);
    setError(false);
  }
  const id = topic ? "fr-topic-text" : "fr-goal-text";
  return <form className="fl2 mt-4" onSubmit={event => {
    event.preventDefault();
    setError(!onChoose(draft));
  }}>
    <label className="mono" htmlFor={id}>{topic ? "Ya da konunu anlat" : "Ya da hedefini anlat"}</label>
    <input id={id} type="text" className="fi" autoComplete="off" maxLength={600}
      value={draft} onChange={event => edit(event.target.value)} placeholder={topic ? "Kesirler, doğru orantı, matrisin rankı…" : "10. sınıf fizik yazılıma çalışıyorum"} />
    <LessonDictation draft={draft} edit={edit} />
    {error && <small role="alert">{topic ? "Bu konu için doğrulanmış bir örnek bulamadım. Konuyu düzelt veya yukarıdan bir ders seç." : "Sınavını netleştiremedim. Bir sınav adı yaz veya yukarıdan seç."}</small>}
    {draft.trim() && <button type="submit" className="cta mo">{topic ? "Örneği aç" : "Hedefimle devam et"}</button>}
  </form>;
}
