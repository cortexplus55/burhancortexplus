"use client";

import { useEffect, useState } from "react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import {
  describeWork, measuredChange, type LabWork, LAB_RECORD_EVENT, labKinds, labQuestions, labScope, readLab, writeLab, type LabKind, type LabRecord,
} from "@/lib/lab/review";

export function LabComparison({work}:{work:LabWork}) {
  const measure = measuredChange(work);
  if (!measure) return null;
  const {name,unit,from,to} = measure;
  const fmt = (value:number) => value.toLocaleString("tr",{maximumFractionDigits:2})+" "+unit;
  return <div className="cx-experiment-bars text-sm" role="img" aria-label={name+". Başlangıç "+fmt(from)+". Şimdi "+fmt(to)}>
    {[from,to].map((value,index)=><div key={index}>
      <span>{index ? "Şimdi" : "Başlangıç"}</span>
      <i style={{width:value/Math.max(from,to)*100+"%"}}/>
      <b>{fmt(value)}</b>
    </div>)}
  </div>;
}

export function LabCheck({ kind, solved }: { kind: LabKind; solved: () => void }) {
  const [hint, setHint] = useState(false);
  const check = labQuestions[kind];
  return <div className="grid gap-2">
    <p>{check.question}</p>
    <div className="flex flex-wrap gap-2">
      {check.choices.map((choice, i) => <button type="button" key={choice}
        className="min-h-11 rounded-xl border px-3 text-sm" onClick={() => {
          if (i === check.answer) solved();
          else setHint(true);
        }}>{choice}</button>)}
    </div>
    {hint && <p role="status">{check.clue}</p>}
  </div>;
}

export function LabReviewList({ prepId }: { prepId: string }) {
  const scope = labScope(useStudentShellAccount()?.draftScope, prepId);
  const [pending, setPending] = useState<{scope: string; rows: LabRecord[]}>({scope:"",rows:[]});
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!scope) return;
    const refresh = () => {
      const rows = labKinds.map(kind => readLab(scope,kind)).filter((row): row is LabRecord => !!row?.review);
      rows.sort((a,b) => b.time-a.time);
      setPending({scope,rows});
    };
    refresh();
    window.addEventListener(LAB_RECORD_EVENT,refresh);
    window.addEventListener("storage",refresh);
    return () => {
      window.removeEventListener(LAB_RECORD_EVENT,refresh);
      window.removeEventListener("storage",refresh);
    };
  }, [scope]);
  if (pending.scope !== scope || !pending.rows.length) return null;
  const row = pending.rows[0];
  return <section className="cp-prep-last" aria-label="Deney tekrarı">
    <div className="grid gap-2">
      <strong>Deneyden kısa tekrar · {pending.rows.length}</strong>
      <p>{describeWork(row.work)}</p>
      <LabCheck key={row.work.kind} kind={row.work.kind} solved={() => {
        const current = readLab(scope,row.work.kind);
        if (current?.time !== row.time) {
          window.dispatchEvent(new Event(LAB_RECORD_EVENT));
          return;
        }
        setError(!writeLab(scope,row.work,false));
      }}/>
      {error && <p role="alert">Doğru yanıt. İlerleme bu cihaza kaydedilemedi.</p>}
      <small>Bu cihazdaki deneyine göre · Ücretsiz ve isteğe bağlı</small>
    </div>
  </section>;
}
