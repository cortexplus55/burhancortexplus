"use client";

import { useEffect, useRef, useState } from "react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { practiceScenes, type languagePractice } from "@/lib/tutor/realtime/language-practice";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";
import { REALTIME_SPEED_OPTIONS } from "@/lib/tutor/realtime/config";
import { rememberWords } from "@/lib/lab/practice-words";

type Practice = NonNullable<ReturnType<typeof languagePractice>>;
export function PracticeTools({practice,lines,send,playback}: {
  practice:Practice; lines:TranscriptUpdate[]; send:(text:string)=>void;
  playback?: {speed:number; setSpeed:(value:number)=>void};
}) {
  const scope = useStudentShellAccount()?.draftScope ?? "";
  const row = lines.at(-1);
  const user = lines.findLast(line=>line.role==="user");
  const answer = row?.role==="assistant" && row.final && !row.interrupted && !row.uncertain &&
    user?.final && !user.uncertain && !user.interrupted ? row.text : "";
  const [saved,setSaved] = useState<{scope:string; count:number|null} | null>(null);
  const language = practice.language;
  const processed = useRef<string|null>(null);
  const turnId = row?.id;
  useEffect(()=>{
    // A change of account cannot claim a previous student's audible reply.
    if (!answer || !language || !turnId || processed.current===turnId) return;
    processed.current=turnId;
    if (!scope) return;
    setSaved({scope,count:rememberWords(scope,language,answer)});
  },[answer,language,scope,turnId]);
  const count = saved?.scope===scope ? saved.count : 0;
  return <>
    <select aria-label="Konuşma ortamı" className="cx-call-chip" value={practice.scene ?? ""}
      onChange={e=>send(e.target.value==="Serbest sohbet" ? "Serbest sohbete geç" : e.target.value+" rolüne geç")}>
      <option value="" disabled>Ortam seç</option>
      {Object.keys(practiceScenes).map(name=><option key={name}>{name}</option>)}
    </select>
    <select aria-label="Konuşma seviyesi" className="cx-call-chip" value={practice.level}
      onChange={e=>send(e.target.value+" seviyesinde konuşalım")}>
      <option value="" disabled>Seviye</option>
      {["A1","A2","B1","B2","C1","C2"].map(level=><option key={level}>{level}</option>)}
    </select>
    {playback && <select aria-label="Konuşma hızı" className="cx-call-chip" value={playback.speed}
      onChange={e=>playback.setSpeed(Number(e.target.value))}>
      {REALTIME_SPEED_OPTIONS.map(({label,value})=><option key={value} value={value}>{label}</option>)}
    </select>}
    <button className="cx-call-chip" type="button" onClick={()=>send("Tekrar et")}>Tekrar et</button>
    <button className="cx-call-chip" type="button" onClick={()=>send("Pratiği bitir")}>Pratiği bitir</button>
    {scope && language && <small className="flex shrink-0 items-center" role="status">
      {count===null ? "Kartlar kaydedilemedi" :
        count ? "Çalışma Kartlarım · "+count+" kelime · Bu cihazda 7 gün" :
          "Öğretilen kelimeler bu cihazda 7 gün saklanır"}
    </small>}
  </>;
}
