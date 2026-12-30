"use client";

import { useState } from "react";
import type { FirstRunAnswers } from "@/lib/platform/first-run";
import { GUEST_SOUND_KEY, allowedSample, guestExampleSeed, guestSubjects, previewLesson, rememberGuest, SAMPLES, type GuestDraft, type SampleId } from "@/lib/platform/guest-lesson";
import { notePreview } from "@/lib/platform/sample-continuity";
import { studioScreen } from "@/lib/studio-screen";
import { GuestGoalInput } from "./guest-goal-input";
import { matchGuestSubject } from "@/lib/platform/guest-goal";
import { FirstLessonPreview } from "./first-lesson-preview";

type Props = {
  answers: FirstRunAnswers;
  closing: boolean;
  resume: GuestDraft | null;
  preferred?: SampleId;
  unmatchedTopic?: boolean;
  onSave: (draft: GuestDraft) => void;
};

function audioPreference() {
  try { return localStorage.getItem(GUEST_SOUND_KEY) === "voice"; }
  catch { return false; }
}

export function GuestLesson({ answers, closing, resume, preferred, unmatchedTopic, onSave }: Props) {
  const { goal, detail } = resume ?? answers;
  const subjects = guestSubjects({ goal, detail });
  const chosen = preferred && allowedSample(subjects, preferred, goal === "genel") ? preferred : undefined;
  // An unsupported topic must not silently start the one remaining subject's default lesson.
  const showMismatch = unmatchedTopic && (goal === "genel" || subjects.length === 1);
  const [sample, setSample] = useState<SampleId>(resume?.sample ?? chosen ?? subjects[0]);
  const [stage, setStage] = useState<"subject" | "sound" | "lesson" | "plan">(
    resume ? "plan" : !chosen && (subjects.length > 1 || showMismatch) ? "subject" : "sound",
  );
  const [audio, setAudio] = useState(audioPreference);
  const [seed] = useState(guestExampleSeed);
  const lesson = previewLesson(sample, seed);

  function select(id: SampleId) {
    setSample(id);
    setStage("sound");
  }
  function start(voice: boolean) {
    setAudio(voice);
    try { localStorage.setItem(GUEST_SOUND_KEY, voice ? "voice" : "silent"); } catch { /* In-memory only. */ }
    setStage("lesson");
  }
  if (stage === "lesson") return (
    <FirstLessonPreview closing={closing} sample={lesson} startAudio={audio} onContinue={correct => {
      notePreview({ goal, detail, sample }, correct);
      rememberGuest({ goal, detail, sample });
      setStage("plan");
    }} />
  );
  return (
    <section className="fr-preview fr-guest" {...studioScreen(stage === "plan" ? 110 : 106)}>
      <div className="mono">{stage === "plan" ? "İlk çalışma planın" : "Bilge · Ücretsiz örnek · 30 sn"}</div>
      {stage === "subject" ? <>
        <h2>{goal === "genel" ? "Ne öğrenmek istersin?" : "En çok hangi derste zorlanıyorsun?"}</h2>
        {showMismatch && <small role="status">Bu konu için doğrulanmış bir örnek bulamadım. Başka bir örnek seçebilirsin.</small>}
        <div className="fr-guest-choices">
          {subjects.map(id => <button type="button" className="opt" key={id} onClick={() => select(id)}>{showMismatch && subjects.length === 1 ? SAMPLES[id].topic : SAMPLES[id].subject}</button>)}
        </div>
        {subjects.length > 1 && <button type="button" className="lk" onClick={() => select(subjects[0])}>Bilge seçsin</button>}
        {goal === "genel" && <GuestGoalInput topic onChoose={text => {
          const id = matchGuestSubject(text, subjects, true);
          if (!id) return false;
          select(id);
          return true;
        }} />}
      </> : stage === "sound" ? <>
        <h2>{lesson.topic}</h2>
        <p>Cihazının Türkçe sesiyle dinleyebilir ya da yazıyla ilerleyebilirsin.</p>
        <div className="fr-guest-choices">
          {[audio, !audio].map(voice => <button type="button" key={String(voice)}
            className={voice === audio ? "cta mo" : "gh"} onClick={() => start(voice)}>
            {voice ? "Sesli başla" : "Sessiz başla"}
          </button>)}
        </div>
      </> : <>
        <h2>{lesson.subject}</h2>
        <ol className="fr-guest-steps">
          <li><span aria-hidden="true">1</span><div><strong>{lesson.topic}</strong><small>İlk ders · Yaklaşık {lesson.minutes} dk</small></div></li>
          {lesson.follow.map((line, i) => <li key={line}><span aria-hidden="true">{i + 2}</span>{line}</li>)}
        </ol>
        <button type="button" className="cta mo" disabled={closing}
          onClick={() => onSave({ goal, detail, sample })}>Ücretsiz planımı oluştur</button>
      </>}
    </section>
  );
}
