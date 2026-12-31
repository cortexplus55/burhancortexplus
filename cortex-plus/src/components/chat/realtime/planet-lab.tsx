"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Pause, Play, ScanSearch, ZoomIn } from "lucide-react";
import { comparedRadius, daylight, earthTilt, eclipse, fmt, initialLab, planets, scene, type LabMode } from "@/lib/lab/planet-lab";
import { type StudioCache, useSaveStudio, useStudioStart, validFlag, validIndex, validNumber } from "./studio-view";
import { useLightLab } from "./light-lab";
import styles from "./planet-lab.module.css";

const labels = {orbit:"Yörüngeler",compare:"Karşılaştır",tilt:"Eksen eğikliği",eclipse:"Tutulmalar"};
const tone = "#b3fff1";
const stars = Array.from({length:44}, (_,i) => <circle key={i} cx={(i * 67 + 5) % 317} cy={(i * i * 29 + 9) % 157} r={i % 3 ? ".55" : ".94"} opacity={i % 4 ? ".35" : ".68"} />);

function Space({children, label}: {children: ReactNode; label: string}) {
  return <svg className={styles.space} viewBox="0 0 320 160" role="img" aria-label={label}>
    <g fill="white">{stars}</g>
    {children}
  </svg>;
}

function Globe({index, x, y, r, marker=false}: {index:number; x:number; y:number; r:number; marker?:boolean}) {
  const id = useId().replace(/:/g,"");
  const rings = index === 5;
  if (x < -2*r || x > 320+2*r || y < -2*r || y > 160+2*r) return null;
  const radius = Math.max(r + 5, 10);
  const giant = index === 4 || rings;
  return <g>
    <defs>
      <radialGradient id={id} cx=".28" cy=".28" r=".76">
        <stop stopColor="#fff" stopOpacity=".54" />
        <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        <stop offset=".84" stopColor="#0d1138" stopOpacity=".38" />
        <stop offset="1" stopColor="#070a23" stopOpacity=".84" />
      </radialGradient>
      <clipPath id={id+"c"}><circle r="40"/></clipPath>
    </defs>
    <g transform={`translate(${x} ${y}) scale(${r/40})`}>
      {rings && <ellipse rx="66" ry="13" transform="rotate(-17)" stroke="#e9cea2" strokeWidth="7" opacity=".8" fill="none"/>}
      <circle r="40" fill={planets[index].color} />
      {r > 4 && <g clipPath={`url(#${id}c)`}>
        {index === 2 ? <>
          <path fill="#63c99d" d="M-39 -18L-29 -33L-14 -27L-10 -17L-24 -9L-17 -2L-4 3L-5 14L-16 32L-23 9L-36 -1ZM2 -25L27 -37L40 -16L18 -9L26 4L14 24L4 8L-3 -4L11 -11Z" />
          <path d="M-32 -21Q-22 -8 -10 -16M2 18Q19 8 32 15M-14 -36L15 -36" fill="none" stroke="white" strokeWidth="5" opacity=".65"/>
        </> : giant ? <g transform="rotate(-10)">
          {[-29,-18,-9,1,7,21,26].map((top,i)=><path key={top} d={`M-44 ${top} q44 8 88 0`}
            stroke={i%2 ? "#a05c40" : "#fff4ce"} strokeWidth={i%2 ? 6 : 4} opacity=".58" fill="none"/>)}
          {!rings && <ellipse cx="16" cy="20" rx="10" ry="5" fill="#b05a40"/>}
        </g> : <path d="M-44 9Q-16 -18 22 -13T42 -30M-32 33Q-17 12 43 20" stroke="#fff" fill="none" opacity=".2" strokeWidth="7"/>}
      </g>}
      <circle r="40" fill={`url(#${id})`} />
      {rings && <path d="M-66 0A66 13 0 0 0 66 0" transform="rotate(-17)" stroke="#f4dfbb" strokeWidth="7" fill="none"/>}
    </g>
    {marker && <g stroke={tone} fill="none">
      <circle cx={x} cy={y} r={radius} strokeWidth="1.5"/>
      <path d={`M${x-4} ${y-radius-8} h8 l-4 4 Z`} fill={tone}/>
    </g>}
  </g>;
}

function Sun({x,y,r}: {x:number;y:number;r:number}) {
  return <g fill="#ffcf78">
    <circle cx={x} cy={y} r={r*1.6} opacity=".13"/>
    <circle cx={x} cy={y} r={r*1.24} opacity=".26"/>
    <circle cx={x} cy={y} r={r}/>
    <circle cx={x-r*.18} cy={y-r*.2} r={r*.69} fill="#ffe6a4"/>
  </g>;
}

function Orbit({first,days,real,zoom}: {first:number;days:number;real:boolean;zoom:number}) {
  const {bodies,sun,factor} = scene(first,days,real,zoom);
  return <Space label={`${planets[first].name} işaretli. ${fmt(days)} gün, ${fmt(factor)} kat yakınlaştırma.`}>
    {factor < 200 && bodies.map(body => <ellipse key={body.planet.name}
      cx={sun.x} cy={sun.y} rx={body.distance} ry={body.distance*.45} fill="none"
      stroke={body.active ? tone : "#d4ccff"} opacity={body.active ? ".72" : ".25"}
      strokeDasharray={body.active ? undefined : "2 2"} />)}
    {factor < 200 && <Sun x={sun.x} y={sun.y} r={sun.radius} />}
    {bodies.map((body,i) => body.active ? null : <Globe key={i} index={i} x={body.x} y={body.y} r={body.radius} />)}
    <Globe index={first} x={bodies[first].x} y={bodies[first].y} r={bodies[first].radius} marker />
  </Space>;
}

function EclipseView({lunar,offset}: {lunar:boolean;offset:number}) {
  const {sun,earth,moon,caster,target,center,umbra,penumbra,shadow} = eclipse(lunar,offset);
  const cone = (width:number) => `${caster.x},${caster.y-caster.r} ${target.x},${center-width} ${target.x},${center+width} ${caster.x},${caster.y+caster.r}`;
  const mask = useId().replace(/:/g,"");
  return <Space label={`${lunar ? "Güneş, Dünya, Ay" : "Güneş, Ay, Dünya"}. ${shadow}.`}>
    <path d="M32 80H303" stroke="#fff" opacity=".28" strokeDasharray="4 4"/>
    <path d={`M${moon.x} 14V146`} stroke={tone} opacity=".66" strokeDasharray="2 3"/>
    <polygon points={cone(penumbra)} fill="#9496c5" opacity=".3" />
    <polygon points={cone(umbra)} fill="#080820" stroke="#a4a1c1" strokeWidth=".7" />
    {[-1,1].map(dir=><path key={dir} d={`M${sun.x} ${sun.y+dir*sun.r} L${target.x} ${center+dir*umbra}`} stroke="#ffdf9a" opacity=".6"/>)}
    <Sun {...sun} />
    <Globe index={2} x={earth.x} y={earth.y} r={earth.r}/>
    <circle cx={moon.x} cy={moon.y} r={moon.r} fill="#e8e6f1"/>
    <clipPath id={mask}><circle cx={target.x} cy={target.y} r={target.r}/></clipPath>
    <g clipPath={`url(#${mask})`}>
      <circle cx={target.x} cy={center} r={penumbra} fill="#05011b" opacity=".27"/>
      <circle cx={target.x} cy={center} r={umbra} fill={lunar ? "#973e2b" : "#020214"} opacity=".9"/>
    </g>
    <g fill="#fff" textAnchor="middle" fontSize="14">
      <text x={sun.x} y="131">Güneş</text>
      <text x={earth.x} y="120">Dünya</text>
      <text x={moon.x+(lunar ? 23 : -23)} y={moon.y+5}>Ay</text>
    </g>
  </Space>;
}

function Axis({tilt,december}:{tilt:number;december:boolean}) {
  const angle = december ? tilt : -tilt;
  return <Space label={`Dünya’nın eksen eğikliği ${fmt(tilt)} derece. Işık soldan geliyor.`}>
    <Sun x={20} y={80} r={33}/>
    {[51,80,109].map(y=><path key={y} d={`M69 ${y}h54m-7 -5l7 5 -7 5`} stroke="#ffd681" strokeWidth="2" fill="none" />)}
    <Globe index={2} x={206} y={80} r={48}/>
    <path d="M206 32a48 48 0 0 1 0 96Z" fill="#06091b" opacity=".71"/>
    <path d="M206 8V152" stroke="#fff" strokeDasharray="3 4" opacity=".6"/>
    <g transform={`rotate(${angle} 206 80)`}>
      <path d="M206 16V144M158 80h96" stroke={tone} strokeWidth="1.7" />
      <circle cx="206" cy="16" r="4" fill={tone}/>
    </g>
    <text x="306" y="26" textAnchor="end" fill={tone} fontSize="15">{fmt(tilt)}°</text>
  </Space>;
}

function Pick({value,onChange,label,except}: {value:number; onChange:(index:number)=>void; label:string; except?:number}) {
  return <select aria-label={label} value={value} onChange={e=>onChange(Number(e.target.value))}>
    {planets.map((p,i)=> <option key={p.name} value={i} disabled={except===i}>{p.name}</option>)}
  </select>;
}

export function PlanetLab({onPoint,topic,cache,onPrediction}: {onPrediction?:(prediction:string)=>void;cache?:StudioCache;onPoint:(text:string)=>void; topic?: string}) {
  const { light, toggle } = useLightLab();
  const initial = initialLab(topic);
  const key = ["sky",initial.mode,initial.first,initial.second,+initial.lunar].join("-");
  const start = useStudioStart(cache,key,{...initial,real:false,zoom:0,days:0,speed:7,tilt:earthTilt,december:false,offset:0,prediction:""}, {
    prediction:v=>["","12","16"].includes(v), mode:mode=>Object.hasOwn(labels,mode),first:validIndex(7),second:validIndex(7),lunar:validFlag,real:validFlag,
    zoom:validIndex(100),days:validNumber(0,1e8),speed:v=>[1,7,30].includes(v),tilt:validNumber(0,45),december:validFlag,offset:validNumber(-56,56),
  });
  const [prediction,setPrediction] = useState<string>(start.prediction);
  const [mode, setMode] = useState<LabMode>(start.mode);
  const [first, setFirst] = useState(start.first);
  const [second, setSecond] = useState(start.second === start.first ? (start.first+1)%planets.length : start.second);
  const [real, setReal] = useState<boolean>(start.real);
  const [zoom, setZoom] = useState(start.zoom);
  const [days, setDays] = useState(start.days);
  const [speed, setSpeed] = useState(start.speed);
  const [running, setRunning] = useState(false);
  const [tilt, setTilt] = useState(start.tilt);
  const [december, setDecember] = useState<boolean>(start.december);
  const [lunar, setLunar] = useState(start.lunar);
  const [offset, setOffset] = useState(start.offset);
  const a = planets[first], b = planets[second];
  const orbit = mode === "orbit", compare = mode === "compare", axis = mode === "tilt";
  const largest = Math.max(a.radius,b.radius);
  const minutes = daylight(tilt,december);
  const {shadow} = eclipse(lunar,offset);

  useEffect(() => {
    if (!running) return;
    const stop = () => { if (document.hidden) setRunning(false); };
    document.addEventListener("visibilitychange",stop);
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(light ? .75 : .25, (now-last)/1000);
      last = now;
      if (document.hidden) return;
      if (mode === "orbit") setDays(value=>value+dt*speed);
      else if (mode === "eclipse") setOffset(value=>value >= 56 ? -56 : Math.min(56,value+dt*20));
    }, light ? 500 : 50);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange",stop); };
  }, [running, speed, mode, light]);

  const scale = real ? "Gerçek ölçek" : "Öğretim ölçeği";
  const note = orbit ? `${a.name} · ${fmt(a.au,2)} AB · Bir tur ${fmt(a.years*365.25)} gün.` :
    compare ? `Ortalama çap · ${a.name} ${fmt(2*a.radius,0)} km, ${b.name} ${fmt(2*b.radius,0)} km.` :
    axis ? `${december?"Aralık":"Haziran"} gündönümünde ${fmt(tilt)}° eğimle 40° kuzeyde gündüz yaklaşık ${Math.floor(minutes/60)} sa ${minutes%60} dk.` :
    `${lunar?"Dünya’nın Ay üzerindeki":"Ay’ın Dünya üzerindeki"} gölgesi · ${shadow}.`;
  const observation = orbit ? `${scale}. ${note} Modelde ${fmt(days)} gün geçti.` :
    compare ? `${scale}. ${note}` : note;

  useSaveStudio(cache,key,{mode,first,second,real,zoom,days,speed,tilt,december,lunar,offset,prediction},observation,running);

  return <section className={styles.lab} aria-label="Gezegen laboratuvarı">
    <div className={styles.row}>
      <select value={mode} aria-label="Deney" onChange={e=>{
        setRunning(false);
        setMode(e.target.value as LabMode);
      }}>
        {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      {orbit || compare ? <select value={real?"real":"demo"} aria-label="Ölçek" onChange={e=>{
        setReal(e.target.value==="real"); setZoom(0);
      }}><option value="demo">Öğretim ölçeği</option><option value="real">Gerçek ölçek</option></select>
        : axis ? <select aria-label="Gündönümü" value={december?"dec":"jun"} onChange={e=>setDecember(e.target.value==="dec")}>
          <option value="jun">Haziran</option><option value="dec">Aralık</option>
        </select> : <select aria-label="Tutulma türü" value={lunar?"moon":"sun"} onChange={e=>{
          setRunning(false);setOffset(0);setLunar(e.target.value==="moon");
        }}><option value="sun">Güneş</option><option value="moon">Ay</option></select>}
    </div>
    {axis && (!prediction ? <label className={styles.note}>Eksen eğikliği sıfır olsa 40° kuzeyde haziran gündönümünde gündüz kaç saat sürer?
      <select aria-label="Gündüz süresi tahmini" value="" onChange={e=>{
        const answer=e.target.value;
        if (!answer) return;
        setPrediction(answer);
        onPrediction?.(answer);
        setTilt(0);setDecember(false);
      }}>
        <option value="">Tahmin et veya eğimi değiştir</option>
        <option value="12">12 saat</option>
        <option value="16">16 saat</option>
      </select>
    </label> : <div className={styles.row}>
      <p aria-live="polite">{prediction==="12"?"Tahminin tuttu. ":""}0° eğimde gündüz 12 saat.</p>
      <button type="button" onClick={()=>setPrediction("")}>Tekrar dene</button>
    </div>)}
    {light ? <p className={styles.note}>{orbit ? scale+" · "+fmt(days)+" gün" : compare ? scale : labels[mode]}</p> : orbit ? <Orbit first={first} real={real} days={days} zoom={zoom} /> :
      compare ? <Space label={note}>
        {[first,second].map((i,k)=><g key={i}>
          <Globe index={i} x={80+160*k} y={67} r={comparedRadius(planets[i],largest,real)}/>
          <text x={80+160*k} y="136" textAnchor="middle" fill="#fff" fontSize="15">{planets[i].name}</text>
        </g>)}
      </Space> : axis ? <Axis tilt={tilt} december={december}/> : <EclipseView lunar={lunar} offset={offset}/>}
    <div className={styles.row}>
      {orbit || compare ? <>
        <Pick label="Gezegen" value={first} onChange={value=>{
          if (value===second) setSecond(first);
          setFirst(value);
        }} />
        {compare ? <Pick label="İkinci gezegen" value={second} except={first} onChange={setSecond}/> :
          <label><ZoomIn size={18} aria-hidden="true"/><input aria-label="Yakınlaştırma" type="range" min="0" max="100" value={zoom}
            onChange={e=>setZoom(Number(e.target.value))}/></label>}
      </> : axis ? <label>Eğim <input aria-label="Eksen eğikliği" type="range" min="0" max="45" step=".1" value={tilt}
          onChange={e=>setTilt(Number(e.target.value))}/>{fmt(tilt)}°</label> :
        <label>Ay’ın konumu <input aria-label="Ay’ın konumu" type="range" min="-56" max="56" step="any" value={offset}
          onChange={e=>{setRunning(false);setOffset(Number(e.target.value));}}/></label>}
    </div>
    {orbit && <div className={styles.row}>
      <select aria-label="Zaman ölçeği" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
        {[1,7,30].map(value=><option key={value} value={value}>{value} gün/sn</option>)}
      </select>
      <span>{fmt(days)} gün</span>
      <Run running={running} onToggle={()=>setRunning(!running)} />
    </div>}
    <p className={styles.note}>{note}</p>
    <p className={styles.hint}>{orbit ? real ? "Çaplar ve uzaklıklar orantılı. Halka işaretçidir. Gezegen için yakınlaştır." :
      "Cisimler büyütüldü. Dairesel yörüngeler ve başlangıç konumları temsili." :
      compare ? real ? "Çaplar aynı oranda küçültüldü." : "Küçük gezegenler görünürlük için büyütüldü." :
      axis ? "Öğretim modeli · Dünya’nın eğikliği yaklaşık 23,4°. Işık soldan geliyor." :
      "Öğretim modeli · Ay’ın yörüngesi eğik olduğu için her ay tutulma olmaz."}</p>
    <div className={styles.row}>
      {toggle}
      {mode==="eclipse" && <Run running={running} onToggle={()=>{
        if (!running && offset===0) setOffset(-56);
        setRunning(!running);
      }}/>}
      <button type="button" className={styles.share} onClick={()=>{setRunning(false);onPoint(observation);}}>
        <ScanSearch aria-hidden="true" size={17}/> Bilge’ye göster
      </button>
    </div>
  </section>;
}

function Run({running,onToggle}:{running:boolean;onToggle:()=>void}) {
  return <button type="button" aria-label={running?"Zamanı durdur":"Zamanı başlat"} onClick={onToggle}>
    {running ? <Pause aria-hidden="true" size={17}/> : <Play aria-hidden="true" size={17}/>}
    {running?"Dur":"Oynat"}
  </button>;
}
