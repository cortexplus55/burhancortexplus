"use client";

import Link from "next/link";
import { SAMPLE_START_OPTIONS, parseSampleStatus, sampleStartHref } from "@/lib/platform/guest-plan-transfer";
import { useState } from "react";
import { togglePlanTask } from "@/app/actions";

type Task = { id: string; title: string; completed: boolean };

export function FirstPlan({ id, title, tasks, status }: { id: string; title: string; tasks: Task[]; status?: string }) {
  const draft = status ? parseSampleStatus(status) : null;
  const [items, setItems] = useState(tasks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function toggle(item: Task) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (!(await togglePlanTask(item.id, !item.completed)).ok) throw new Error("save");
      setItems(prev => prev.map(task => task.id === item.id ? {...task, completed: !task.completed} : task));
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <section id={`plan-${id}`} className="cp-exam-active-card cp-sample-plan my-3">
    <p className="text-sm text-[var(--cp-muted)]">İlk çalışma planım · {items.filter(t => t.completed).length} / {items.length}</p>
    <h2 className="cp-exam-active-title">{title}</h2>
    {items.map(task => <label className="flex min-h-11 items-center gap-3" key={task.id}>
      <input className="size-5" type="checkbox" disabled={busy} checked={task.completed} onChange={() => void toggle(task)} />
      <span className={task.completed ? "line-through" : undefined}>{task.title}</span>
    </label>)}
    {draft && items.some(t => !t.completed) && <div className="mt-3 flex flex-col gap-2">
      {SAMPLE_START_OPTIONS.map(({key, label}) => <Link className="cp-exam-continue" key={key} prefetch={false}
        href={sampleStartHref(draft, key)}>{label}</Link>)}
    </div>}
    {error && <p role="alert">İlerleme kaydedilemedi. Yeniden deneyebilirsin.</p>}
  </section>;
}
