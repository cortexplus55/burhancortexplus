"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useMemo } from "react";
import { ChevronDown, NotebookPen, AudioLines } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { lessonNotebook } from "@/lib/tutor/realtime/lesson-notebook";
import "@/styles/lesson-notebook.css";

export function LessonNotebook({ messages, onResume }: {
  messages: Parameters<typeof lessonNotebook>[0]; onResume?: () => void;
}) {
  const notes = useMemo(() => lessonNotebook(messages), [messages]);
  const latest = notes.at(-1);
  if (!latest) return null;
  return (
    <details {...studioScreen(145)} className="cx-lesson-book">
      <summary>
        <NotebookPen size={22} aria-hidden="true" />
        <span><strong>Ders defterim</strong><small>{notes.length} adım · Kaldığın yer</small><span className="cx-book-latest">{latest.question}</span></span>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <p className="cx-book-intro" aria-hidden="true">Bir <em>ara soru.</em></p>
      <ol>
        {notes.map((note, index) => (
          <li key={index}>
            {note.revisit && <small>Tekrar bak</small>}
            <h4>{note.question}</h4>
            {note.answer && <p><RichBody text={note.answer} inline /></p>}
            {note.steps.map((step, n) => <p className="cx-book-step" key={n}><RichBody text={step} inline /></p>)}
          </li>
        ))}
      </ol>
      {onResume && <button type="button" onClick={onResume}><AudioLines size={18} /> Sesli derse devam et</button>}
    </details>
  );
}
