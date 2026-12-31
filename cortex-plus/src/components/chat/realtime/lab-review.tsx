"use client";

import { useEffect, useState } from "react";
import { labPlan, loadLabPlan, PLAN_CHANGED, retryLabs, submitLab } from "@/lib/lab/plan";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import {
  describeWork, measuredChange, type LabWork, LAB_RECORD_EVENT, labKinds, labQuestions, labScope, readLab, writeLab, type LabKind, type LabRecord, type PlanLab,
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

export function LabCheck({ kind, solved }: { kind: LabKind; solved: (choice: number) => void }) {
  const [hint, setHint] = useState(false);
  const check = labQuestions[kind];
  return <div className="grid gap-2">
    <p>{check.question}</p>
    <div className="flex flex-wrap gap-2">
      {check.choices.map((choice, i) => <button type="button" key={choice}
        className="min-h-11 rounded-xl border px-3 text-sm" onClick={() => {
          if (i === check.answer) solved(i);
          else setHint(true);
        }}>{choice}</button>)}
    </div>
    {hint && <p role="status">{check.clue}</p>}
  </div>;
}

export function LabReviewList({ prepId }: { prepId: string }) {
  const owner = useStudentShellAccount()?.draftScope;
  const scope = labScope(owner, prepId);
  const [remote, setRemote] = useState<{scope: string; rows: PlanLab[]}>({scope:"", rows:[]});
  useEffect(() => {
    const plan = labPlan(owner, prepId);
    if (!plan) return;
    let disposed = false;
    let seq = 0;
    const refresh = () => {
      const request = ++seq;
      void loadLabPlan(plan).then(rows => {
        if (disposed || seq !== request) return;
        // Resume this exact lesson on a second device without replacing a newer local draft.
        for (const row of rows) {
          if (!row.lessonAttemptId) continue;
          const device = scope + ":" + row.lessonAttemptId;
          const current = readLab(device, row.work.kind);
          if (!current || current.time < row.time ||
              (current.attempt === row.attempt && current.review && !row.review)) {
            writeLab(device, row.work, row.review, row.attempt, row.time);
          }
        }
        setRemote({scope, rows});
      }).catch(() => { /* Local practice remains available offline. */ });
    };
    const resume = () => { void retryLabs(plan).then(() => { if (!disposed) refresh(); }); };
    resume();
    window.addEventListener(PLAN_CHANGED, refresh);
    window.addEventListener("online", resume);
    window.addEventListener("focus", refresh);
    return () => {
      disposed = true;
      window.removeEventListener(PLAN_CHANGED, refresh);
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", refresh);
    };
  }, [owner, prepId, scope]);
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
  const synced = remote.scope === scope ? remote.rows : [];
  const local = pending.scope === scope ? pending.rows : [];
  const reviews: (LabRecord | PlanLab)[] = [...synced.filter(item => item.review),
    ...local.filter(item => !synced.some(other => other.attempt === item.attempt))];
  const row = reviews[0] ?? synced[0];
  if (!row) return null;
  const record = "topicId" in row ? row : null;
  return <section className="cp-prep-last" aria-label="Deney tekrarı">
    <div className="grid gap-2">
      <strong>{reviews.length ? "Deneyden kısa tekrar · " + reviews.length : "Son deneyin"}</strong>
      {record && <small>{record.label}</small>}
      <p>{describeWork(row.work)}</p>
      {row.review && <LabCheck key={row.attempt ?? row.work.kind} kind={row.work.kind} solved={choice => {
        const device = record?.lessonAttemptId ? scope + ":" + record.lessonAttemptId : scope;
        const current = readLab(device, row.work.kind);
        if (row.attempt ? current?.attempt === row.attempt : current?.time === row.time) {
          setError(!writeLab(device, row.work, false, row.attempt));
        } else if (!record) window.dispatchEvent(new Event(LAB_RECORD_EVENT));
        const plan = labPlan(owner, prepId);
        if (plan && row.attempt) {
          void submitLab(plan, { type: "answer", attempt: row.attempt, choice }).then(ok => setError(!ok));
        }
      }}/>}
      {error && <p role="alert">Doğru yanıt. Kayıt doğrulanamadı.</p>}
      <small>{record ? "Çalışma yolunda" : "Bu cihazdaki deneyine göre"} · Ücretsiz ve isteğe bağlı</small>
    </div>
  </section>;
}
