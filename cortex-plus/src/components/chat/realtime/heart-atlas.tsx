"use client";
import { useId, useMemo, useRef, useState } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { chambers, heartIndex, valveIndex, valves } from "@/lib/lab/heart-atlas";
import { useReducedEffects } from "@/components/settings/motion-preference";
import { heartModel } from "@/lib/lab/heart-model";
import { useLightLab } from "./light-lab";
import { type StudioCache, useSaveStudio, useStudioStart, validFlag, validIndex, validNumber } from "./studio-view";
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
export function HeartAtlas({topic,onPoint,cache,onPrediction}:{onPrediction?:(prediction:string)=>void;topic:string;onPoint:(step:string)=>void;cache?:StudioCache}) {
  const { light, toggle } = useLightLab();
  const arrow = useId();
  const outlet = valveIndex(topic);
  const key = (outlet < 0 ? "heart-" : "valve-") + heartIndex(topic);
  const start = useStudioStart(cache && outlet >= 0 ? {...cache,explicitStart:true} : cache, key, {index:heartIndex(topic),lang:0,vessels:true,zoom:false,paused:false,angle:0,wall:true,prediction:""},
    {index:validIndex(3),lang:validIndex(2),vessels:validFlag,zoom:validFlag,paused:validFlag,angle:validNumber(-180,180),wall:validFlag,prediction:v=>["","aorta","pulmonary"].includes(v)});
  const [prediction,setPrediction] = useState<string>(start.prediction);
  const [index, setIndex] = useState(start.index);
  const [lang,setLang] = useState(start.lang);
  const [vessels,setVessels] = useState<boolean>(start.vessels);
  const [zoom,setZoom] = useState<boolean>(start.zoom);
  const [paused,setPaused] = useState<boolean>(start.paused);
  const [angle,setAngle] = useState(start.angle);
  const [wall,setWall] = useState<boolean>(start.wall);
  const drag = useRef<{x:number; angle:number} | null>(null);
  const reduced = useReducedEffects();
  const selected = chambers[index];
  const model = useMemo(()=>light ? null : heartModel(angle),[light,angle]);
  const focus = model?.centers[index] ?? selected;
  const summary = selected.name[lang] + " · " + selected.tip;
  useSaveStudio(cache,key,{index,lang,vessels,zoom,paused,angle,wall,prediction},summary);
  function choose(i:number) {
    setIndex(i);
    onPoint(chambers[i].name[0] + " · " + chambers[i].tip);
  }
  return <div className="cx-lab-experiment">
    {toggle}
    {!prediction ? <label>Sol karıncıktan kan hangi damara geçer?
      <select aria-label="Dolaşım tahmini" value="" onChange={e=>{
        const answer=e.target.value;
        if (!answer) return;
        setPrediction(answer);
        onPrediction?.(answer);
        setVessels(true);
        choose(3);
      }}>
        <option value="">Tahmin et veya modeli incele</option>
        <option value="pulmonary">Akciğer atardamarı</option>
        <option value="aorta">Aort</option>
      </select>
    </label> : <div>
      <p aria-live="polite">{prediction==="aorta" ? "Tahminin tuttu. " : ""}Sol karıncıktan çıkan kan aorta geçer.</p>
      <button className="cx-call-chip" type="button" onClick={()=>setPrediction("")}>Tekrar dene</button>
    </div>}
    <div className={styles.paper}>
      <p aria-live="polite">{index+1} · {selected.name[lang]} → {valves[index][lang]}</p>
      <svg className={styles.diagram} role="group" aria-label={model ? "Şematik kalp modeli, dönüş " + angle + " derece" : "Önden görünüm, hastanın sağı solda. Şematik dolaşım."}
        style={{touchAction:model?"pan-y":"auto"}}
        onPointerDown={e=>{
          if (!model || !e.isPrimary || (e.target as Element).closest('[role="button"]')) return;
          drag.current = {x:e.clientX,angle};
        }}
        onPointerMove={e=>{
          if (!drag.current || !e.isPrimary) return;
          if (Math.abs(e.clientX-drag.current.x)<3) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const next = drag.current.angle + (e.clientX-drag.current.x)*180 / (e.currentTarget.clientWidth || 280);
          setAngle(Math.round(((next+180)%360+360)%360-180));
        }}
        onLostPointerCapture={()=>{drag.current=null;}}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
        viewBox={zoom ? [focus.x-76,focus.y-53,152,106].join(" ") : "0 0 280 206"}>
        <g className={paused||reduced?"":styles.pulse}>
          {model ? <>
            {model.faces.filter(face=>face.zone!==4).map(face=>
              <polygon key={face.key} points={face.points} fill={face.fill} stroke={face.fill} strokeWidth=".6"
                opacity={face.zone===index?1:.82} onClick={()=>choose(face.zone)}/>)}
            {wall && <g opacity=".32" pointerEvents="none">
              {model.faces.filter(face=>face.zone===4).map(face=>
                <polygon key={face.key} points={face.points} fill={face.fill} stroke={face.fill} strokeWidth=".6"/>)}
            </g>}
          </> : <>
          <path fill="#d98087" d="M61 93 C30 19 102 13 136 44 Q225 -5 229 77 Q236 152 175 194 Q80 176 61 93Z"/>
          {zones.map((path,i)=><path key={path} d={path} fill={i<2?"#d9eaff":"#ffe3d7"} stroke={i===index?"#32215e":"#ffffff"} strokeWidth={i===index?3:1}/>)}
          </>}
        </g>
        {vessels && <g fill="none" strokeWidth="3" strokeLinecap="round">
          {(model?.paths ?? paths).map((d,i)=><g key={d} stroke={i?"#ad3853":"#2166b5"}>
            <defs>
              <marker id={arrow+i} markerWidth="5" markerHeight="5" orient="auto" refX="4" refY="2.5">
                <path d="M0 0L5 2.5L0 5Z" fill={i?"#ad3853":"#2166b5"} stroke="none"/>
              </marker>
            </defs>
            <path d={d} opacity=".3" />
            <path d={d} markerEnd={"url(#"+arrow+i+")"} strokeDasharray="3 13" className={paused||reduced?"":styles.flow} />
          </g>)}
          <g fill="currentColor"><text x={27} y={148}>Vücut</text><text x={247} y={125}>Akciğer</text></g>
        </g>}
        {chambers.map(({name},i)=>{
          const {x,y} = model?.labels[i] ?? chambers[i];
          return <g key={name[0]} role="button" tabIndex={0} aria-pressed={index===i}
          aria-label={name[lang]} onClick={()=>choose(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault(); choose(i);}}}>
          {model && <line x1={x} y1={y} x2={model.centers[i].x} y2={model.centers[i].y} stroke="#372561" strokeWidth="2"/>}
          <circle cx={x} cy={y} r="23" fill="transparent"/>
          <circle cx={x} cy={y} r="13" fill={index===i?"#372561":"white"}/>
          <text x={x} y={y+4} fill={index===i?"white":"#362354"}>{i+1}</text>
        </g>;
        })}
      </svg>
      {model && <label className={styles.turn}>Döndür
        <input type="range" aria-label="Kalbi döndür" min="-180" max="180" value={angle}
          aria-valuetext={angle+" derece"} onChange={e=>setAngle(Number(e.target.value))}/>
        <span>{angle}°</span>
      </label>}
      <div className={styles.tools}>
        {model && <button type="button" aria-pressed={wall} onClick={()=>setWall(!wall)}>Dış duvar</button>}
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
    <small>{model?"3B öğretim modeli · Sıfır derecede önden görünüm":"Önden görünüm"} · Akış sırasını gösteren şema, ölçeksiz. Numaralar odacıkları gösterir. Kapak konumları çizilmedi. <ExternalAnchor className="underline" href="https://www.nhlbi.nih.gov/health/heart/blood-flow">NHLBI</ExternalAnchor></small>
  </div>;
}
