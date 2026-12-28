"use client";
import { useState } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { chambers, heartIndex } from "@/lib/lab/heart-atlas";
import { useReducedEffects } from "@/components/settings/motion-preference";
import styles from "./heart-atlas.module.css";

const zones = [
  "M70 88 Q55 30 101 43 Q128 45 121 83 Q97 101 70 88Z",
  "M70 97 Q99 105 125 91 Q137 123 161 176 Q109 172 76 128 Q65 109 70 97Z",
  "M155 80 Q146 46 180 39 Q226 30 215 85 Q184 96 155 80Z",
  "M140 91 Q183 106 212 95 Q215 157 174 179 Q146 142 140 91Z",
];
// İki yol da yalnızca şemadaki odacıklar ile kılcal yataklar arasındaki sırayı anlatır.
const paths = ["M32 104 C28 46 48 52 94 71 L112 127 Q142 135 133 59 Q125 10 245 79",
  "M248 104 Q255 55 187 70 L174 140 Q146 164 147 59 Q152 10 40 125"];
export function HeartAtlas({topic,onPoint}:{topic:string;onPoint:(step:string)=>void}) {
  const [index, setIndex] = useState(()=>heartIndex(topic));
  const [lang,setLang] = useState(0);
  const [vessels,setVessels] = useState(true);
  const [zoom,setZoom] = useState(false);
  const [paused,setPaused] = useState(false);
  const reduced = useReducedEffects();
  const selected = chambers[index];
  function choose(i:number) {
    setIndex(i);
    onPoint(chambers[i].name[0] + " · " + chambers[i].tip);
  }
  return <div className="cx-lab-experiment">
    <div className={styles.paper}>
      <svg className={styles.diagram} role="group" aria-label="Önden görünüm, hastanın sağı solda. Şematik dolaşım."
        viewBox={zoom ? [selected.x-76,selected.y-53,152,106].join(" ") : "0 0 280 206"}>
        <g className={paused||reduced?"":styles.pulse}>
          <path fill="#d98087" d="M61 93 C30 19 102 13 136 44 Q225 -5 229 77 Q236 152 175 194 Q80 176 61 93Z"/>
          {zones.map((path,i)=><path key={path} d={path} fill={i<2?"#d9eaff":"#ffe3d7"} stroke={i===index?"#32215e":"#ffffff"} strokeWidth={i===index?3:1}/>)}
        </g>
        {vessels && <g fill="none" strokeWidth="3" strokeLinecap="round">
          {paths.map((d,i)=><g key={d} stroke={i?"#ad3853":"#2166b5"}>
            <path d={d} opacity=".3" />
            <path d={d} strokeDasharray="3 13" className={paused||reduced?"":styles.flow} />
          </g>)}
          <g fill="currentColor"><text x={27} y={148}>Vücut</text><text x={247} y={125}>Akciğer</text></g>
        </g>}
        {chambers.map(({x,y,name},i)=><g key={name[0]} role="button" tabIndex={0} aria-pressed={index===i}
          aria-label={name[lang]} onClick={()=>choose(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault(); choose(i);}}}>
          <circle cx={x} cy={y} r="25" fill="transparent"/>
          <circle cx={x} cy={y} r="13" fill={index===i?"#372561":"white"}/>
          <text x={x} y={y+4} fill={index===i?"white":"#362354"}>{i+1}</text>
        </g>)}
      </svg>
      <div className={styles.tools}>
        <button type="button" aria-pressed={vessels} onClick={()=>setVessels(!vessels)}>Kan akışı</button>
        <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?"Tümü":"Yakınlaştır"}</button>
        {!reduced && <button type="button" onClick={()=>setPaused(!paused)}>{paused?"Oynat":"Durdur"}</button>}
      </div>
    </div>
    <div className="flex gap-1">
      <select aria-label="Terim dili" value={lang} style={{width:86}} onChange={e=>setLang(+e.target.value)}>
        <option value={0}>TR</option><option value={1}>EN</option><option value={2}>LAT</option>
      </select>
      <select aria-label="Odacık" value={index} onChange={e=>choose(+e.target.value)}>
        {chambers.map((c,i)=><option key={c.name[0]} value={i}>{i+1} · {c.name[lang]}</option>)}
      </select>
    </div>
    <p aria-live="polite">{selected.tip}</p>
    <small>Önden görünüm · Akış sırasını gösteren şema, ölçeksiz. <ExternalAnchor className="underline" href="https://www.nhlbi.nih.gov/health/heart/blood-flow">NHLBI</ExternalAnchor></small>
  </div>;
}
