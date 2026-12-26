"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useState, type ReactNode } from "react";
import { ArrowDown, Pencil } from "lucide-react";
import { TURKEY_MAP_ASSET } from "@/lib/board/assets/maps";
import { CELL_ASSET, LEAF_ASSET } from "@/lib/board/assets/science";
import { circlePath, rectPath, polylinePath } from "@/lib/board/geometry";
import type { AssetDrawing } from "@/lib/board/assets/types";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";
import {
  lessonDiagram, quantityStep, writtenSteps,
  type Diagram, type LabelledRows, type QuantityDiagram,
} from "@/lib/tutor/realtime/lesson-visual";

type Props = { board: LessonBoard; onPoint?: (step: string) => void; selected?: string | null };
type Mark = { selected: string; point?: (step: string) => void };

export function hasLessonVisual(board: LessonBoard) {
  return lessonDiagram(board) !== null;
}

function Line({ mark, label, children }: { mark: Mark; label: string; children: ReactNode }) {
  if (!mark.point) return <span className="cx-lv-line">{children}</span>;
  return (
    <button type="button" className="cx-lv-line" aria-label={`İşaretle · ${label}`}
      aria-pressed={mark.selected === label.trim().slice(0, 160)} onClick={() => mark.point?.(label)}>
      {children}
    </button>
  );
}

function Power({ base, exponent, step, mark }: Extract<QuantityDiagram, { kind: "power" }> & { step: number; mark: Mark }) {
  const groups = Array.from({ length: Math.ceil(exponent / 2) }, (_, i) => i * 2 + 1 < exponent ? [base, base] : [base]);
  const factors = groups.flat().join(" × ");
  const reduced = groups.map(pair => pair.length > 1 ? base * base : base).join(" × ");
  const expression = `${base} üzeri ${exponent}`;
  const inset = base >= 10 ? 26 : 0;
  return (
    <>
      <Line mark={mark} label={`${expression}, taban ${base}, üs ${exponent}`}>
        <svg className="cx-lv-diagram" role="img" aria-label={`Taban ${base}, üs ${exponent}`} viewBox="0 0 328 140">
          <g fill="none" strokeWidth={2} strokeLinecap="round">
            <path stroke="var(--lv-blue)" pathLength="1" d="M75 105 Q95 76 116 79 M106 72 L116 79 L105 85" />
            <path stroke="var(--lv-gold)" transform={`translate(${inset} 0)`} pathLength="1" d="M236 39 Q207 23 188 42 M193 31 L188 42 L201 43" />
          </g>
          <text className="cx-lv-number" fill="var(--lv-blue)" x={123} y={102} fontSize={60}>{base}</text>
          <text className="cx-lv-number" fill="var(--lv-gold)" x={161 + inset} y={57} fontSize={36}>{exponent}</text>
          <text x={24} y={126} fill="var(--lv-blue)">taban</text>
          <text x={244 + inset} y={45} fill="var(--lv-gold)">üs</text>
        </svg>
      </Line>
      {step >= 1 && (
        <Line mark={mark} label={factors}>
          <span className="cx-lv-factors" data-long={factors.length > 17}>
            {groups.map((pair, i) => (
              <span key={i}>{i > 0 && " × "}<span className={step > 1 && pair.length > 1 ? "cx-lv-pair" : undefined}>{pair.join(" × ")}</span></span>
            ))}
          </span>
          {step === 1 && factors.length <= 17 && <Pencil className="cx-lv-pencil" aria-hidden="true" size={17} />}
        </Line>
      )}
      {step >= 2 && exponent > 2 && <Line mark={mark} label={reduced}><span className="cx-lv-blue">{reduced}</span>
        {step === 2 && <Pencil className="cx-lv-pencil" aria-hidden="true" size={17} />}
      </Line>}
      {step === 3 && <Line mark={mark} label={`${expression} = ${base ** exponent}`}>
        <span className="cx-lv-result" data-long={String(base ** exponent).length > 7}>{base}<sup>{exponent}</sup> = {base ** exponent}</span>
      </Line>}
    </>
  );
}

function Square({ area, side, step, mark }: Extract<QuantityDiagram, { kind: "root" }> & { step: number; mark: Mark }) {
  const tile = 108 / side;
  return (
    <>
      <Line mark={mark} label={`Alanı ${area} birimkare olan kare`}>
        <svg className="cx-lv-diagram" role="img" aria-label={`${area} birimkareden oluşan kare`} viewBox="0 0 328 148">
          {Array.from({ length: area }, (_, index) => (
            <rect key={index} x={111 + index % side * tile} y={34 + Math.floor(index / side) * tile}
              width={tile - 2} height={tile - 2} rx={Math.min(tile / 6, 3)} strokeWidth={1.45}
              color={step && index < side ? "var(--lv-gold)" : "var(--lv-blue)"} fill="currentColor" fillOpacity={0.14} stroke="currentColor" />
          ))}
          <text fill="var(--lv-gold)" x={164} y={25} textAnchor="middle">{step ? side : "?"}</text>
          <text fill="var(--lv-blue)" x={87} y={94} textAnchor="middle">{step >= 2 ? side : "?"}</text>
        </svg>
      </Line>
      {step >= 1 && <Line mark={mark} label={`Bir sırada ${side} kare`}><span className="cx-lv-note">Bir sırada {side} kare</span></Line>}
      {step >= 2 && <Line mark={mark} label={`${side} × ${side} = ${area}`}>
        <span><span className="cx-lv-gold">{side}</span> × <span className="cx-lv-blue">{side}</span> = {area}</span>
      </Line>}
      {step === 3 && <Line mark={mark} label={`√${area} = ${side}`}><span className="cx-lv-result">√{area} = {side}</span></Line>}
    </>
  );
}

/** Yalnız açıkça verilmiş doğrusal veya ikinci dereceden fonksiyon. Ölçek her iki eksende etiketlenir. */
function Plot({ slope, offset, quadratic, label, mark }: Extract<Diagram, { kind: "plot" }> & { mark: Mark }) {
  const value = (x: number) => slope * (quadratic ? x * x : x) + offset;
  const extent = Math.max(Math.abs(value(-2)), Math.abs(value(2)), Math.abs(offset), 1);
  const y = (n: number) => 104 - n * 73 / extent;
  const start = `M40 ${y(value(-2))}`;
  const end = `288 ${y(value(2))}`;
  const path = quadratic ? `${start} Q164 ${2 * y(offset) - y(value(-2))} ${end}` : `${start} L${end}`;
  const points = [-2, 0, 2].map(n => ({ x: (n + 2) * 62 + 40, y: y(value(n)), label: `(${n}, ${value(n)})` }));
  return (
    <>
      <Line mark={mark} label={label}><span className="cx-lv-gold">{label}</span></Line>
      <svg className="cx-lv-diagram cx-lv-plot" role="img" aria-label={`${label} grafiği`} viewBox="0 0 328 206">
        <g fill="none" strokeWidth={1.5} stroke="currentColor" strokeLinecap="round">
          <path opacity={0.35} strokeDasharray="3 5" d="M40 31H288 M40 177H288 M40 31V177 M288 31V177" />
          <path d="M21 104H309l-7 -4m7 4l-7 4M164 192V10l-4 7m4 -7l4 7" />
          <path pathLength="1" strokeWidth={3.5} d={path} stroke="var(--lv-blue)" />
        </g>
        {points.map(p => <circle key={p.x} cx={p.x} cy={p.y} r={mark.selected === p.label ? 8 : 4.5} fill="var(--lv-gold)" />)}
        <g textAnchor="middle" fill="currentColor" fontSize={19}>
          <text x={317} y={109}>x</text><text x={181} y={16}>y</text>
          <text x={39} y={124}>−2</text><text x={288} y={124}>2</text>
          <text x={151} y={124}>0</text>
          <text x={150} y={35} textAnchor="end">{extent}</text>
          <text x={150} y={181} textAnchor="end">−{extent}</text>
        </g>
      </svg>
      <div className="cx-lv-points">{points.map(p => <Line mark={mark} key={p.x} label={p.label}>{p.label}</Line>)}</div>
    </>
  );
}

function Force({ mark }: { mark: Mark }) {
  return (
    <>
      <Line mark={mark} label="Net kuvvet ve ivme aynı yönde">
        <svg className="cx-lv-diagram" role="img" aria-label="Net kuvvet ve ivme sağa doğru" viewBox="0 0 328 149">
          <rect x={38} y={60} width={83} height={66} rx={5} fill="var(--lv-blue)" fillOpacity={0.12} stroke="currentColor" strokeWidth={2} />
          <text x={69} y={101} fill="currentColor">m</text>
          <g fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path pathLength="1" stroke="var(--lv-blue)" d="M79 41H184 M173 34L184 41L173 48" />
            <path pathLength="1" stroke="var(--lv-gold)" d="M121 93H292 M280 85L292 93L280 101" />
          </g>
          <text x={109} y={25} fill="var(--lv-blue)" fontSize={23}>ivme</text>
          <text x={146} y={81} fill="var(--lv-gold)" fontSize={23}>net kuvvet</text>
        </svg>
      </Line>
      <Line mark={mark} label="F net = m × a"><span className="cx-lv-result">F<sub>net</sub> = m × a</span></Line>
    </>
  );
}

// Yalnız uygulamanın kendi şemaları. Model SVG, renk, koordinat veya yol belirlemez.
/** Miyelinli çok kutuplu bir nöron. Ok yönü, sinaps veya hastalık süreci varsayılmaz. */
function neuron(): AssetDrawing {
  const stroke = (...points: [number, number][]) => polylinePath(points.map(([x, y]) => ({ x, y })));
  const branches = [
    stroke([92, 96], [57, 69], [39, 34], [14, 40]),
    stroke([39, 34], [48, 11]), stroke([57, 69], [17, 65]),
    stroke([96, 85], [79, 44], [87, 17]), stroke([79, 44], [61, 27]),
    stroke([108, 87], [124, 46], [150, 32]), stroke([124, 46], [120, 16]),
    stroke([90, 110], [42, 111], [8, 88]), stroke([42, 111], [13, 126]),
    stroke([82, 129], [50, 145], [39, 185]), stroke([50, 145], [14, 152]),
    stroke([99, 135], [85, 171], [100, 191]), stroke([85, 171], [66, 187]),
    stroke([120, 127], [140, 158], [134, 182]), stroke([140, 158], [166, 163]),
    stroke([130, 108], [382, 108], [419, 73], [450, 66]),
    stroke([419, 73], [420, 47]), stroke([382, 108], [450, 110]),
    stroke([382, 108], [404, 144], [448, 156]), stroke([404, 144], [404, 174]),
  ];
  return {
    w: 465, h: 205,
    paths: [
      ...branches.map(path => ({ ...path, color: "indigo" as const })),
      { ...circlePath(105, 108, 31), fill: true, tint: .19, color: "indigo" },
      { ...circlePath(105, 108, 12), fill: true, tint: .48, color: "red" },
      ...[161, 218, 275, 332].map(x => ({ ...rectPath(x, 96, 43, 24, 10), color: "green" as const, fill: true, tint: .34 })),
      ...[[450, 66], [420, 47], [450, 110], [448, 156], [404, 174]].map(([x, y]) => ({ ...circlePath(x, y, 4), color: "red" as const, fill: true })),
    ],
    anchors: {
      dendrite: { x: 39, y: 34, label: "Dendrit" }, soma: { x: 101, y: 134, label: "Hücre gövdesi" },
      nucleus: { x: 105, y: 108, label: "Çekirdek" }, axon: { x: 210, y: 108, label: "Akson" },
      myelin: { x: 295, y: 108, label: "Miyelin kılıf" }, end: { x: 450, y: 110, label: "Akson ucu" },
    },
  };
}

function drawing(asset: NonNullable<LabelledRows["asset"]>) {
  if (asset === "neuron") return neuron();
  if (asset === "turkey") return TURKEY_MAP_ASSET.build({});
  if (asset === "leaf") return LEAF_ASSET.build({});
  return CELL_ASSET.build({ type: asset });
}

function Illustration({ image, names }: { image: AssetDrawing; names: string[] }) {
  const normalize = (s: string) => s.toLocaleLowerCase("tr").replace(/ bölgesi$/u, "")
    .replace(/^dendritler$/u, "dendrit").replace(/^(?:soma|gövde)$/u, "hücre gövdesi").replace(/^akson uçları$/u, "akson ucu");
  const points = names.map(name => Object.values(image.anchors).find(anchor => normalize(anchor.label) === normalize(name)));
  return (
    <svg className="cx-lv-diagram cx-lv-asset" viewBox={`-8 -8 ${image.w + 16} ${image.h + 16}`} role="img" aria-label={`Şema · ${names.join(", ")}`}>
      {image.paths.map((line, i) => (
        <path key={i} d={line.d} stroke="currentColor" data-ink={line.color} strokeWidth={line.width ?? 4}
          fill={line.fill ? "currentColor" : "none"} fillOpacity={line.tint ?? 1} pathLength={line.dashed ? undefined : 1}
          strokeDasharray={line.dashed ? "6 6" : undefined} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {points.map((p, i) => p && (
        <g key={i} transform={`translate(${p.x} ${p.y})`}>
          <circle r={16} fill="var(--lv-gold)" stroke="#1c1a20" strokeWidth={2} />
          <text className="cx-lv-number" fill="#1c1a20" textAnchor="middle" y={8} fontSize={23}>{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

function Rows({ diagram, board, mark }: { diagram: LabelledRows; board: LessonBoard; mark: Mark }) {
  const { asset, rows, kind } = diagram;
  const count = writtenSteps(board, rows.map(row => row.label));
  const visible = rows.slice(0, count);
  const image = asset && drawing(asset);
  return (
    <>
      {image && <Illustration image={image} names={visible.map(row => row.label)} />}
      <ol className="cx-lv-rows" data-compact={kind === "terms" && rows.every(row => row.label.length <= 13)} aria-label={kind === "timeline" ? "Zaman çizelgesi" : "Açıklamalar"}>
        {visible.map(({ label, detail }, i) => (
          <li key={i}>
            <Line mark={mark} label={`${label} · ${detail}`}>
              <span className="cx-lv-term">{image && <span className="cx-lv-index">{i + 1}</span>}{label}</span>
              <span className="cx-lv-detail">{detail}</span>
            </Line>
          </li>
        ))}
      </ol>
    </>
  );
}

function VisualSteps({ diagram, board, onPoint, selected }: Props & { diagram: Diagram }) {
  const [local, select] = useState("");
  const mark: Mark = {
    selected: selected === undefined ? local : selected ?? "",
    point: onPoint && (label => { if (selected === undefined) select(label.trim().slice(0, 160)); onPoint(label); }),
  };
  const step = diagram.kind === "root" || diagram.kind === "power" ? quantityStep(board, diagram.kind) : 0;
  switch (diagram.kind) {
    case "power": return <Power {...diagram} mark={mark} step={step} />;
    case "root": return <Square {...diagram} mark={mark} step={step} />;
    case "plot": return <Plot {...diagram} mark={mark} />;
    case "force": return <Force mark={mark} />;
    case "flow": return (
      <ol className="cx-call-flow cx-lv-flow" aria-label="Akış">
        {diagram.steps.slice(0, writtenSteps(board, diagram.steps)).map((step, i) => (
          <li key={i}>
            {i > 0 && <ArrowDown size={22} aria-hidden="true" />}
            <Line mark={mark} label={step}>{step}</Line>
          </li>
        ))}
      </ol>
    );
    default: return <Rows diagram={diagram} board={board} mark={mark} />;
  }
}

export function LessonVisual({ board, onPoint, selected }: Props) {
  const diagram = lessonDiagram(board);
  if (!diagram) return null;
  return (
    <div {...studioScreen(diagram.kind === "flow" || diagram.kind === "power" || diagram.kind === "root" ? 20 : 19)} className="cx-lv" data-visual={diagram.kind} data-writing={board.complete === false}>
      <VisualSteps key={board.key} board={board} diagram={diagram} onPoint={onPoint} selected={selected} />
    </div>
  );
}
