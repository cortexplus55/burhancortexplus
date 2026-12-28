"use client";

import { CellCube } from "./cell-cube";
import { useLightLab } from "./light-lab";

import { useState } from "react";
import { experiments, observe, type Experiment } from "@/lib/lab/lesson-experiment";

export type ExperimentDraft = { kind: Experiment; value: number; prediction: string };
export function LessonExperiment({ kind, onPoint, draft, onSave }: {
  kind: Experiment;
  onPoint: (text: string) => void;
  draft?: ExperimentDraft | null;
  onSave?: (draft: ExperimentDraft | null) => void;
}) {
  const { light, toggle } = useLightLab();
  const spec = experiments[kind];
  const saved = draft?.kind === kind ? draft : null;
  const [value, setValue] = useState<number>(saved?.value ?? spec.base);
  const [prediction, setPrediction] = useState(saved?.prediction ?? "");
  const [started, setStarted] = useState(Boolean(saved));
  const output = observe(kind, value);
  const previous = observe(kind, spec.base);
  const changed = value !== spec.base;
  const feedback = !prediction ? "" : (prediction === (output.result > previous.result ? "up" : "down")
    ? "Tahminin tuttu. " : "Sonuç tahmininden farklı. ");
  return <div className="cx-lab-experiment">
    {toggle}
    <p>{spec.constant} · {spec.formula}</p>
    {!started && <label>{spec.variable} iki katına çıkarsa {spec.result.toLocaleLowerCase("tr")} ne olur?
      <select aria-label="İsteğe bağlı tahmin" value={prediction} onChange={event => {
        setPrediction(event.target.value);
        if (event.target.value) {
          const next = 2 * spec.base;
          setValue(next);
          setStarted(true);
          onSave?.({kind, value: next, prediction: event.target.value});
          onPoint(observe(kind, next).summary);
        }
      }}>
        <option value="">Tahmin et veya sürükle</option>
        <option value="up">Artar</option><option value="same">Aynı kalır</option><option value="down">Azalır</option>
      </select>
    </label>}
    {kind === "cell" && <CellCube edge={value} light={light} />}
    {light ? <p aria-live="polite">{output.summary}</p> : <div className="cx-experiment-bars" role="img" aria-label={output.summary}>
      {[previous,output].map((row,index) => <div key={index}>
        <span>{index === 0 ? "Başlangıç" : "Şimdi"}</span>
        <i style={{width: (row.ratio * 100) + "%"}} />
        <b>{row.label}</b>
      </div>)}
    </div>}
    <label>{spec.variable} · {value} {spec.unit}
      <input type="range" aria-label={spec.variable} aria-valuetext={value + " " + spec.unit + " · " + spec.result + " " + output.label} min={1} max={spec.max} step="1" value={value}
        onChange={event => {
          const next = Number(event.target.value);
          setPrediction("");
          setStarted(true);
          setValue(next);
          onSave?.({kind, value: next, prediction: ""});
          onPoint(observe(kind, next).summary);
        }} />
    </label>
    <output aria-live="polite">{changed ? feedback + spec.reason : "Tek değişkeni sürükle ve sonucu karşılaştır."}</output>
    {started && <button type="button" className="cx-call-chip" onClick={() => {
      setValue(spec.base); setPrediction(""); setStarted(false); onSave?.(null); onPoint(previous.summary);
    }}>Tekrar dene</button>}
  </div>;
}
