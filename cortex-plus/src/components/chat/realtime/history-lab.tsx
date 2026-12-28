"use client";

import { useState } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { historyScene, historySources, initialHistory, milestones, type HistoryState } from "@/lib/lab/history-lab";
import css from "./history-lab.module.css";

export function HistoryLab({ onPoint, topic }: { onPoint: (s: string) => void; topic: string }) {
  const [state, setState] = useState(() => initialHistory(topic));
  const { fact, feature, crossing, open, summary } = historyScene(state);
  const berlin = state.city === "Berlin";
  function change(patch: Partial<HistoryState>) {
    const next = { ...state, ...patch };
    setState(next);
    onPoint(historyScene(next).summary);
  }
  return <section className={css.lab} aria-label="Berlin Duvarı ve Potsdam">
    <div className={css.header}>
      <strong>{fact.date}</strong>
      <button type="button" aria-pressed={state.climate}
        onClick={() => change({ climate: !state.climate })}>İklim</button>
    </div>
    <div className={css.map}>
      <svg viewBox="0 0 300 155" preserveAspectRatio="none" role="img" aria-label={summary}>
        {fact.boundary && <path d="M84 122 Q72 108 98 84 L95 49 Q126 29 166 46 L197 42 L211 66 L195 96 L198 115 Q168 135 130 120Z"
          fill="#daebfa" stroke="#74537b" strokeWidth="2.4" strokeDasharray={state.step === 0?"3 3":undefined} />}
        <g fill="none" strokeWidth="3" strokeLinecap="round">
          <path d="M49 123 L139 61" stroke={fact.bridge ? "#156d62" : "#806f7b"} strokeDasharray={fact.bridge?undefined:"3 6"} />
          <path d="M161 70 L195 95 L248 66" stroke={fact.bornholmer ? "#156d62" : "#806f7b"} strokeDasharray={fact.bornholmer?undefined:"3 6"} />
        </g>
        {state.climate && <g stroke="#336388" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M19 23 L101 39 l-5 -8 M101 39 l-8 5 M286 34 L220 37 l7 -7 M220 37 l8 6" />
        </g>}
        <circle cx={berlin?195:89} cy={95} r="11" fill="white" stroke="#6754be" strokeWidth="2" />
        <path transform={berlin?"translate(195 95)":"translate(89 95)"} d={open?"M-5 0l3 3 7-7":"M-4-4l8 8m0-8l-8 8"}
          stroke={open?"#156d62":"#a83a30"} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      </svg>
      {state.climate && <span className={css.air}>Atlantik etkisi · Karasal etki</span>}
      <button type="button" aria-pressed={berlin} onClick={() => change({city:"Berlin"})}>
        {fact.boundary ? "Batı Berlin" : "Berlin"}
      </button>
      {fact.boundary && <span className={css.east}>Doğu<br/>Berlin</span>}
      <button type="button" aria-pressed={!berlin} onClick={() => change({city:"Potsdam"})}>Potsdam</button>
    </div>
    <div className={css.status} role="status">{feature} · {crossing}</div>
    <label className={css.timeline}>
      <input type="range" aria-label="Olay tarihi" aria-valuetext={fact.date} min={0} max={milestones.length-1}
        step={1} value={state.step} onChange={e => change({step:Number(e.target.value)})} />
      <span aria-hidden="true">1961</span><span aria-hidden="true">9 Kas.</span>
      <span aria-hidden="true">10 Kas.</span><span aria-hidden="true">1990</span>
    </label>
    <p>{fact.event}</p>
    {state.climate && <p>Berlin’de batıdan gelen Atlantik havası ile doğudan gelen kuru kara havası etkili olur. Oklar genel iklimi gösterir.</p>}
    <small>Ölçeksiz şema · Geçişler temsili</small>
    <details>
      <summary>Kaynaklar ve sınırlar</summary>
      <p>{fact.note} Çizgiler iki geçiş noktasını gösterir. Kesin güzergâh ve uzaklık bu çizimden çıkarılamaz.</p>
      <ExternalAnchor href={fact.source}>Berlin Belediyesi · {fact.date}</ExternalAnchor>
      {state.step === 0 && <ExternalAnchor href={historySources.movement}>Berlin’in bölünmesi · PDF</ExternalAnchor>}
      {!berlin && <ExternalAnchor href={historySources.potsdam}>Potsdam · Köprünün tarihi</ExternalAnchor>}
      {state.climate && <ExternalAnchor href={historySources.climate}>Berlin Çevre Atlası · İklim</ExternalAnchor>}
    </details>
  </section>;
}
