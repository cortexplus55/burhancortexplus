"use client";

import { useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";

// The surface-to-volume experiment uses a cube, not an anatomical cell.
// Each visible grid square covers 1 µm²; keep the scale fixed as a changes.
type Vector = readonly [number, number, number];
const faces: { normal: Vector; name: string }[] = [
  {normal:[0,0,1], name:"ön"}, {normal:[1,0,0], name:"sağ"},
  {normal:[0,0,-1], name:"arka"}, {normal:[-1,0,0], name:"sol"},
  {normal:[0,1,0], name:"üst"}, {normal:[0,-1,0], name:"alt"},
];

function cubeFaces(edge: number, angle: number, below: boolean) {
  const yaw = angle * Math.PI / 180;
  const tilt = (below ? -1 : 1) * Math.PI / 7;
  const half = 8 * edge;
  // Orthographic camera. Positive depth is towards the viewer.
  function rotate([x,y,z]: Vector) {
    const right = x * Math.cos(yaw) + z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    return {
      right,
      up: y * Math.cos(tilt) - depth * Math.sin(tilt),
      depth: depth * Math.cos(tilt) + y * Math.sin(tilt),
    };
  }
  return faces.flatMap(({normal, name}) => {
    const {depth} = rotate(normal);
    if (depth < 1e-8) return [];
    const point = (u: number, v: number) => {
      const [x,y,z] = normal;
      const p = rotate(x ? [x,u,v] : y ? [u,y,v] : [u,v,z]);
      return (half * p.right).toFixed(3) + "," + (-half * p.up).toFixed(3);
    };
    const outline = [point(-1,-1),point(1,-1),point(1,1),point(-1,1)].join(" ");
    const grid = Array.from({length:edge-1},(_,i) => {
      const f = -1 + 2 * (i+1) / edge;
      return "M" + point(-1,f) + "L" + point(1,f) + "M" + point(f,-1) + "L" + point(f,1);
    }).join("");
    return [{name, depth, outline, grid}];
  });
}

export function CellCube({edge, light}: {edge: number; light: boolean}) {
  const [angle, setAngle] = useState(30);
  const [below, setBelow] = useState(false);
  const visible = light ? [] : cubeFaces(edge,angle,below);
  return <figure className="grid min-w-0 gap-1" aria-label="Küp biçimli hücre modeli">
    <figcaption>
      <strong>Küp modeli · {edge} µm</strong>
      <p>Yüzey 6 × {edge}² = {6*edge**2} µm² · Hacim {edge}³ = {edge**3} µm³</p>
    </figcaption>
    {!light && <>
      <svg aria-hidden="true" viewBox="-90 -90 180 180" style={{width:"100%", height:"clamp(124px, 26svh, 190px)"}}>
        {visible.map(face => <g key={face.name} stroke="currentColor" strokeLinejoin="round">
          <polygon points={face.outline} fill="var(--call-ink-blue,#7160ca)"
            fillOpacity={0.12 + 0.38*face.depth} strokeWidth="1.5"/>
          {face.grid && <path d={face.grid} fill="none" opacity="0.55" strokeWidth="0.85"/>}
        </g>)}
      </svg>
      <p className="text-sm" aria-live="polite">Bakış açısı {angle}° · {visible.map(face=>face.name).join(", ")} yüzler</p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Küpü döndür">
        <button type="button" className="cx-call-chip min-h-11 min-w-11" aria-label="30 derece sola döndür"
          onClick={()=>setAngle(a=>(a+330)%360)}><RotateCcw aria-hidden size={18}/></button>
        <button type="button" className="cx-call-chip min-h-11 min-w-11" aria-label="30 derece sağa döndür"
          onClick={()=>setAngle(a=>(a+30)%360)}><RotateCw aria-hidden size={18}/></button>
        <button type="button" className="cx-call-chip min-h-11" onClick={()=>setBelow(v=>!v)}>
          {below ? "Üstten bak" : "Alttan bak"}
        </button>
      </div>
      <p className="text-sm">Her kare 1 µm². Görünmeyen yüzler de toplam alana dahildir.</p>
    </>}
  </figure>;
}
