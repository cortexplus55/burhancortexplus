"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { finishPlanTransfer, matchingPlan, planTransfer, samplePlan, SAVED_PLAN_PATH, SAMPLE_START_OPTIONS, sampleStartHref, type SampleStart, type UnfinishedPlan } from "@/lib/platform/guest-plan-transfer";
import { SAMPLES } from "@/lib/platform/guest-lesson";

export function ChooseStudyPlan({ owner, plans, failed }: { owner: string; plans: UnfinishedPlan[]; failed: boolean }) {
  const router = useRouter();
  const [intent, setIntent] = useState<ReturnType<typeof planTransfer>>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const approved = planTransfer(owner);
    if (!approved) { router.replace("/ogretmen"); return; }
    setIntent(approved);
  }, [owner, router]);
  if (!intent || intent.owner !== owner) return null;
  const old = matchingPlan(intent.draft, plans);
  const next = samplePlan(intent.draft);
  const finish = (href: string) => {
    finishPlanTransfer(intent.id, owner);
    router.replace(href);
  };
  async function save(mode?: SampleStart) {
    if (!intent || lock.current) return;
    if (planTransfer(owner)?.id !== intent.id) {
      setError("Bu taslak değişti. Lütfen hesabındaki planları yeniden aç.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/learning/study-plan/sample", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: intent.id, draft: intent.draft, owner }),
      });
      if (!res.ok || (await res.json()).planId !== intent.id) throw new Error("save");
      finish(mode ? sampleStartHref(intent.draft, mode) : `${SAVED_PLAN_PATH}#plan-${intent.id}`);
    } catch {
      setError("Kaydı doğrulayamadım. Taslağın bu cihazda duruyor, yeniden deneyebilirsin.");
      setBusy(false);
      lock.current = false;
    }
  }
  return <div className="cp-exam-page">
    <section className="cp-exam-active-card cp-sample-plan">
      <h1 className="cp-exam-active-title">{old ? "Hangi planla devam edelim?" : "İlk çalışma planın"}</h1>
      {failed ? <>
        <p role="alert">Mevcut hazırlıklarına ulaşılamadı. Taslağın korunuyor.</p>
        <button className="cp-exam-continue" onClick={() => router.refresh()} type="button">Tekrar dene</button>
      </> : <>
        {old && <div className="my-4">
          <p className="text-sm text-[var(--cp-muted)]">Devam eden plan</p>
          <strong>{old.title}</strong>
          <p>{old.total} adımdan {old.done} tanesi tamam · %{Math.round(100 * old.done / old.total)}</p>
        </div>}
        <div className="my-4">
          <p className="text-sm text-[var(--cp-muted)]">Yeni taslak · Ücretsiz</p>
          <strong>{next.title}</strong>
          <ol className="list-decimal ps-5">
            {next.tasks.map((task, i) => <li key={task}>{task}{i === 0 && ` · ~${SAMPLES[intent.draft.sample].minutes} dk`}</li>)}
          </ol>
        </div>
        {old && <p>Yeni planı kaydetsen de mevcut ilerlemen korunur.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="mt-4 flex flex-col gap-2">
          {old && <button type="button" className="cp-exam-continue cp-exam-continue--primary" disabled={busy}
            onClick={() => finish(`/deneme-sinavlari/${old.id}`)}>Planıma devam et</button>}
          {old ? <button type="button" className="cp-exam-continue" disabled={busy}
            onClick={() => void save()}>{busy ? "Kaydediliyor…" : "Yeni planı ayrı kaydet"}</button> :
            SAMPLE_START_OPTIONS.map(({key, label}) => <button type="button" key={key} disabled={busy}
              className={key === "notlar" ? "cp-exam-continue cp-exam-continue--primary" : "cp-exam-continue"}
              onClick={() => void save(key)}>{label}</button>)}
          {!old && busy && <p role="status">Kaydediliyor…</p>}
        </div>
      </>}
    </section>
  </div>;
}
