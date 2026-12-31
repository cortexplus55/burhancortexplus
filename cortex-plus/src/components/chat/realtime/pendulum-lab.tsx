"use client";

import { useLightLab } from "./light-lab";

import { useLayoutEffect, useRef, useState } from "react";
import { useReducedEffects } from "@/components/settings/motion-preference";
import { pendulumAt, period } from "@/lib/lab/pendulum";

export type Swing = { length: number; g: number; prediction: string };
const base = { length: 50, g: 9.81, prediction: "" };
function label(v: Swing) {
  return "İp " + v.length + " cm, yer çekimi " + v.g.toLocaleString("tr") +
    " m/s², periyot " + period(v.length, v.g).toFixed(2).replace(".",",") + " sn. Başlangıçta 9° açıdan serbest bırakılır.";
}
export function PendulumLab({draft, onSave, onPoint}: {
  draft: Swing | null; onSave:(s:Swing|null)=>void; onPoint:(s:string)=>void;
}) {
  const { light, toggle } = useLightLab();
  const value = draft ?? base;
  const cycle = period(value.length, value.g);
  const line = useRef<SVGGElement>(null);
  const elapsed = useRef(0);
  const [paused, setPaused] = useState<boolean | null>(null);
  const reduced = useReducedEffects();
  const stopped = paused ?? reduced;
  useLayoutEffect(() => {
    const node = line.current;
    if (!node || typeof requestAnimationFrame === "undefined") return;
    // Phase belongs to this run. Do not slow the simulation down on sparse frames.
    let last: number | null = null;
    let frame = 0;
    function draw(now:number) {
      if (last !== null) elapsed.current += (now - last) / 1000 / cycle;
      last = now;
      node?.setAttribute("transform", "rotate(" + pendulumAt(elapsed.current, 1) + " 100 8)");
      if (!stopped) frame = requestAnimationFrame(draw);
    }
    function suspend() { last = null; }
    node.setAttribute("transform", "rotate(" + pendulumAt(elapsed.current, 1) + " 100 8)");
    if (stopped) return;
    frame = requestAnimationFrame(draw);
    document.addEventListener("visibilitychange", suspend);
    return () => {
      document.removeEventListener("visibilitychange", suspend);
      cancelAnimationFrame(frame);
    };
  }, [cycle, stopped, light]);
  function change(next:Swing | null) {
    if (!next) {
      elapsed.current = 0;
      line.current?.setAttribute("transform", "rotate(9 100 8)");
    }
    onSave(next);
    onPoint("Basit sarkaç. " + label(next ?? base));
  }
  const len = value.length * 0.5;
  return <div className="cx-lab-experiment">
    {toggle}
    {!draft && <label>İpi iki kat uzatırsan periyot nasıl değişir?
      <select value="" onChange={e => e.target.value && change({ ...base, length: 100, prediction:e.target.value })}>
        <option value="">Tahmin et veya sürükle</option>
        <option value="up">Artar</option><option value="equal">Değişmez</option><option value="down">Azalır</option>
      </select>
    </label>}
    {light ? <div><p aria-live="polite">{label(value)}</p><p>Küçük açı yaklaşımı · T ≈ 2π√(L/g)</p></div> : <div className="flex items-center gap-2">
      <svg width="74" height="126" viewBox="63 0 74 126" role="img" aria-label={label(value)}>
        <path d="M75 7H125" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
        <path d="M100 8V112" stroke="currentColor" opacity=".34" strokeDasharray="3 3" />
        <g ref={line} transform="rotate(9 100 8)">
          <path d={"M100 8v"+len} stroke="currentColor" strokeWidth={1.5} />
          <circle cx={100} cy={8+len} r={9} fill="var(--call-ink-blue,#6558c4)" />
        </g>
      </svg>
      <div><strong>{cycle.toFixed(2).replace(".",",")} sn</strong> · Tam salınım
        <p>Küçük açı yaklaşımı · İlk açı 9°</p><p>T ≈ 2π√(L/g)</p>
        <button type="button" className="cx-call-chip min-h-11" onClick={()=>setPaused(!stopped)}>{stopped?"Oynat":"Duraklat"}</button>
      </div>
    </div>}
    <label>İp uzunluğu · {value.length} cm
      <input type="range" aria-valuetext={label(value)} min={25} max={200} step={5} value={value.length}
        onChange={e=>change({...value,length:Number(e.target.value),prediction:""})} />
    </label>
    <label>Yer çekimi · m/s²
      <select value={value.g} onChange={e=>change({...value,g:Number(e.target.value),prediction:""})}>
        <option value={9.81}>Dünya · 9,81</option><option value={1.62}>Ay · 1,62</option><option value={3.71}>Mars · 3,71</option>
      </select>
    </label>
    <output aria-live="polite">{value.prediction ? (value.prediction==="up"?"Tahminin tuttu. ":"Periyot artar. ")+
      "Uzunluk iki katına çıkınca periyot yaklaşık 1,41 katına çıkar." :
      "Diğer değişken sabitken uzun ip salınımı yavaşlatır. Daha güçlü yer çekimi ise hızlandırır."}</output>
    {draft && <button type="button" className="cx-call-chip min-h-11" onClick={()=>change(null)}>Tekrar dene</button>}
  </div>;
}
