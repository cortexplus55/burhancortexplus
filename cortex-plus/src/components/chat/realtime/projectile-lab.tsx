"use client";

import { useLightLab } from "./light-lab";

import { projectile } from "@/lib/lab/projectile";

export type Flight = { angle: number; prediction?: string };
export function ProjectileLab({ draft, onSave, onPoint }: {
  draft: Flight | null; onSave: (value: Flight | null) => void; onPoint: (step: string) => void;
}) {
  const { light, toggle } = useLightLab();
  const angle = draft?.angle ?? 30;
  const shot = projectile(angle);
  function change(value: Flight | null) {
    onSave(value);
    onPoint(projectile(value?.angle ?? 30).summary);
  }
  function arc(degrees: number) {
    const { distance, height } = projectile(degrees);
    return "M8 152 q" + distance * 3.5 + " " + (-14 * height) + " " + 7 * distance + " 0";
  }
  return <div className="cx-lab-experiment">
    {toggle}
    {!draft && <label>Açı 30° yerine 60° olursa menzil ne olur?
      <select value="" onChange={e => e.target.value && change({ angle: 60, prediction: e.target.value })}>
        <option value="">Tahmin et veya sürükle</option>
        <option value="up">Artar</option><option value="same">Aynı kalır</option><option value="down">Azalır</option>
      </select>
    </label>}
    {!light && <svg viewBox="0 0 304 161" role="img" aria-label={shot.summary} style={{width:"100%",maxHeight:"28svh"}}>
      <path d="M8 4V152H300" stroke="currentColor" fill="none" opacity=".45" />
      <path d={arc(30)} stroke="currentColor" strokeWidth={2} fill="none" strokeDasharray="4 5" opacity=".55" />
      <path d={arc(angle)} stroke="var(--call-ink-blue,#6558c4)" fill="none" strokeWidth={3} />
      <circle cx={8+shot.distance*3.5} cy={152-shot.height*7} r={4} fill="currentColor" />
    </svg>}
    <label>Atış açısı · {angle}°
      <input type="range" min={5} max={85} step={1} aria-label="Atış açısı" aria-valuetext={angle + " derece"} value={angle}
        onChange={e => change({angle: Number(e.target.value)})} />
    </label>
    <output aria-live="polite">{shot.summary}</output>
    <p>{draft?.prediction && (draft.prediction === "same" ? "Tahminin tuttu. " : "Menzil değişmedi. ")}
      {angle === 45 ? "Menzil en büyük değerinde." :
        "Açıları toplamı 90° olan iki atışın menzili aynıdır." + (light ? "" : " Kesikli yay 30° atışını gösteriyor.")}</p>
    {draft && <button type="button" className="cx-call-chip min-h-11" onClick={() => change(null)}>Tekrar dene</button>}
  </div>;
}
