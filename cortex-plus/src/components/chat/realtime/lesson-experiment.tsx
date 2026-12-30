"use client";

import { ExternalAnchor } from "@/components/ui/external-anchor";
import { CellCube } from "./cell-cube";
import { useLightLab } from "./light-lab";

import { useState } from "react";
import { experiments, observe, type Experiment } from "@/lib/lab/lesson-experiment";

function Model({kind,value}:{kind:Experiment;value:number}) {
  const ink = "var(--call-ink-blue,#7160ca)";
  if (kind === "interest") {
    const point = observe(kind, value);
    const x = 40 + value * 18;
    const y = 94 - point.result * 0.6;
    return <svg viewBox="0 0 280 134" className="max-h-40 w-full" role="img"
      aria-label={`Yıllık oran %${value} iken bir yıllık faiz ${point.label}. Her puan 10 TL.`}>
      <path d="M40 18V94H265" stroke="currentColor" fill="none"/>
      <path d="M40 94L256 22" stroke={ink} strokeWidth={2.5}/>
      <path d={`M40 ${y}H${x}V94`} stroke="currentColor" strokeDasharray="3 3" fill="none"/>
      <circle cx={x} cy={y} r="5" fill={ink}/>
      <g fill="currentColor" fontSize="13">
        <text x="4" y="13">Faiz (TL)</text><text x="262" y="130" textAnchor="end">Yıllık oran (%)</text>
        {[0,4,8,12].map(rate => <g key={rate}>
          <text x={40+18*rate} y="110" textAnchor="middle">{rate}</text>
          <text x="34" y={98-6*rate} textAnchor="end">{rate*10}</text>
        </g>)}
      </g>
    </svg>;
  }
  if (kind === "quadratic") return <svg viewBox="0 0 280 118" aria-hidden="true" className="max-h-40 w-full">
    <path d="M18 6V100H264" stroke="currentColor" fill="none"/>
    <path d="M18 100Q129 100 240 10" fill="none" stroke={ink} strokeWidth={2.5}/>
    <path d={`M18 ${100-value*value*2.5}H${18+value*37}V100`} stroke="currentColor" strokeDasharray="2 3" fill="none"/>
    <circle cx={18+value*37} cy={100-value*value*2.5} r="5" fill={ink}/>
    <g fill="currentColor" fontSize="13">
      <text x="26" y="20">{`(${value}, ${value*value})`}</text><text x="260" y="115">x</text>
      {[1,2,3,4,5,6].map(x=><text key={x} x={14+x*37} y={115}>{x}</text>)}
    </g>
  </svg>;
  if (kind === "light") return <svg viewBox="0 0 280 100" aria-hidden="true" className="max-h-36 w-full">
    <path d={`M22 50L${22+38*value} ${50-value*7}v${14*value}Z`} fill="#e8b346" fillOpacity=".22" stroke="#c28d29"/>
    <circle cx="22" cy="50" r="8" fill="#e8b346"/>
    <path d={`M${22+38*value} 5v90`} stroke={ink} strokeWidth={3}/>
    <text fill="currentColor" x="40" y="24">{value} m</text>
  </svg>;
  if (kind === "circuit") return <svg viewBox="0 0 280 100" aria-hidden="true" className="max-h-36 w-full">
    <path d="M123 84H40V28H96m88 0H240V84H136 M123 68v30 M136 76v16" stroke="currentColor" strokeWidth="2" fill="none" />
    <rect x={96} y={16} width={88} height={24} stroke={ink} fill="none" strokeWidth={2}/>
    <text fill="currentColor" x="140" y="33" textAnchor="middle">{value} Ω</text>
    <text fill="currentColor" x="128" y="61" textAnchor="middle">12 V</text>
  </svg>;
  return null;
}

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
  const inputLabel = kind === "interest" ? "%" + value : value + " " + spec.unit;
  const changed = value !== spec.base;
  const feedback = !prediction ? "" : (prediction === (output.result > previous.result ? "up" : "down")
    ? "Tahminin tuttu. " : "Sonuç tahmininden farklı. ");
  return <div className="cx-lab-experiment">
    {toggle}
    <p>{spec.constant} · {spec.formula}</p>
    {kind === "interest" && <p>Her 1 puanlık artış, yıllık faize 10 TL ekler.{" "}
      <ExternalAnchor className="underline" href="https://acikders.ankara.edu.tr/pluginfile.php/9319/mod_resource/content/2/Faiz%20Hesaplar%C4%B1%201.pdf#page=5">Ankara Üniversitesi · Basit faiz, s. 5</ExternalAnchor>
    </p>}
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
    {!light && <Model kind={kind} value={value}/>}
    {kind === "cell" && <CellCube edge={value} light={light} />}
    {light ? <p aria-live="polite">{output.summary}</p> : <div className="cx-experiment-bars" role="img" aria-label={output.summary}>
      {[previous,output].map((row,index) => <div key={index}>
        <span>{index === 0 ? "Başlangıç" : "Şimdi"}</span>
        <i style={{width: (row.ratio * 100) + "%"}} />
        <b>{row.label}</b>
      </div>)}
    </div>}
    <label>{spec.variable} · {inputLabel}
      <input type="range" aria-label={spec.variable} aria-valuetext={inputLabel + " · " + spec.result + " " + output.label} min={1} max={spec.max} step="1" value={value}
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
