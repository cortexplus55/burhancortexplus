"use client";

import { forwardRef, memo } from "react";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { BoardFigure } from "@/components/board/board-figure";
import type { BoardElement, BoardTextElement } from "@/lib/board/model";
import { BOARD_H, BOARD_W } from "@/lib/board/script";
import { textWidth } from "@/lib/board/layout";
import { GENERAL_BADGE, formulaFontSize } from "@/lib/board/readability";

/**
 * Tahta sahnesi (11 Aralık 2026): 1000 × 1400 birimlik tek koordinat. SVG katmanı yazı, şema, etiket ve vurguları;
 * üstündeki HTML katmanı formülleri (KaTeX / Unicode, `UnicodeFormulaText` — sesli öğretmenin tahta kartıyla aynı
 * çizici) ve belgedeki şemayı çizer. Sahne bütünüyle ölçeklenir (`transform: scale`); çizim motoru stilleri doğrudan
 * yazar (`board-engine.ts`). Başlangıçta her öğe gizli (`data-started="0"`).
 */

export const GENERAL_BADGE_LABEL = GENERAL_BADGE.label;

const COLOR_CLASS = "cx-board-ink";

function TextElement({ element }: { element: BoardTextElement }) {
  const lineGap = element.size * element.lineHeight;
  const clipId = `clip-${element.id}`;
  return (
    <g data-board-el={element.id} data-kind="text" data-started="0" data-role={element.role ?? undefined} className={COLOR_CLASS} data-color={element.color}>
      <clipPath id={clipId}>
        {element.lines.map((line, index) => {
          const width = textWidth(line, element.size);
          const x = element.anchor === "middle" ? element.x - width / 2 - 6 : element.x - 6;
          return <rect key={index} data-clip-line={index} x={x} y={element.y + index * lineGap - element.size * 0.25} width={0} height={lineGap + element.size * 0.3} />;
        })}
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        {element.lines.map((line, index) => (
          <text
            key={index}
            data-line={index}
            x={element.x}
            y={element.y + element.size * 0.9 + index * lineGap}
            fontSize={element.size}
            textAnchor={element.anchor}
            fontStyle={element.italic ? "italic" : undefined}
          >
            {line}
          </text>
        ))}
      </g>
      {element.general ? <GeneralBadge at={element.badge ?? { x: element.box.x + element.box.w + GENERAL_BADGE.gap, y: element.box.y }} /> : null}
    </g>
  );
}

/** "Genel bilgi" etiketi: yeri yerleşimden (`badge`), yazısı en küçük tahta yazısı kadar (ekranda ≥ 11 px). */
function GeneralBadge({ at }: { at: { x: number; y: number } }) {
  const left = Math.min(at.x, BOARD_W - GENERAL_BADGE.w - 8);
  return (
    <g className="cx-board-general" aria-hidden>
      <rect x={left} y={at.y} width={GENERAL_BADGE.w} height={GENERAL_BADGE.h} rx={GENERAL_BADGE.h / 2} />
      <text x={left + GENERAL_BADGE.w / 2} y={at.y + GENERAL_BADGE.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={GENERAL_BADGE.font}>
        {GENERAL_BADGE.label}
      </text>
    </g>
  );
}

function PathElement({ element }: { element: Extract<BoardElement, { kind: "path" }> }) {
  const t = element.transform;
  return (
    <g data-board-el={element.id} data-kind="path" data-started="0">
      <g transform={t ? `translate(${t.x} ${t.y}) scale(${t.scale})` : undefined}>
        {/* İlk şemayı taslak olarak göster. Metinler, sonraki adımlar ve yanıtlar çizim saatine bağlı kalır. */}
        {t && element.beat === 0 && (
          <path className="cx-board-sketch" d={element.parts.map((part) => part.d).join(" ")} aria-hidden="true" />
        )}
        {element.parts.map((part, index) => (
          <path
            key={index}
            data-part={index}
            d={part.d}
            pathLength={1}
            className={COLOR_CLASS}
            data-color={part.color}
            data-fill={part.fill ? "1" : undefined}
            strokeWidth={part.width * 1.2}
            style={{ strokeDasharray: "1 1", strokeDashoffset: 1, opacity: 0 }}
          />
        ))}
      </g>
      {element.general ? <GeneralBadge at={element.badge ?? { x: element.box.x + element.box.w - GENERAL_BADGE.w, y: Math.max(0, element.box.y - GENERAL_BADGE.h - 8) }} /> : null}
    </g>
  );
}

/** HTML katmanındaki öğe (formül, şema): tahta birimiyle mutlak konum. */
function HtmlElement({ element }: { element: Extract<BoardElement, { kind: "formula" | "figure" }> }) {
  const style = {
    left: element.box.x,
    top: element.box.y,
    width: element.box.w,
    height: element.box.h,
    visibility: "hidden" as const,
  };
  if (element.kind === "formula") {
    return (
      <div className="cx-board-formula" data-board-el={element.id} data-kind="formula" data-started="0" style={{ ...style, fontSize: formulaFontSize(element.size) }}>
        <span className="cx-board-formula-body">
          <UnicodeFormulaText text={`$${element.tex}$`} />
        </span>
        {element.general ? <span className="cx-board-general-chip">{GENERAL_BADGE.label}</span> : null}
      </div>
    );
  }
  return (
    <div className="cx-board-figure" data-board-el={element.id} data-kind="figure" data-started="0" style={style}>
      <BoardFigure documentId={element.documentId} page={element.page} />
    </div>
  );
}

export type BoardStageProps = {
  elements: readonly BoardElement[];
  /** Ekran okuyucu için tahtanın düz özeti. */
  label: string;
};

export const BoardStage = memo(
  forwardRef<HTMLDivElement, BoardStageProps>(function BoardStage({ elements, label }, ref) {
    const drawn = elements.filter((element) => element.kind === "text" || element.kind === "path");
    const html = elements.filter((element): element is Extract<BoardElement, { kind: "formula" | "figure" }> => element.kind === "formula" || element.kind === "figure");
    return (
      <div ref={ref} className="cx-board-stage" style={{ width: BOARD_W, height: BOARD_H }} role="img" aria-label={label}>
        <svg className="cx-board-svg" viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} width={BOARD_W} height={BOARD_H} aria-hidden focusable="false">
          {drawn.map((element) =>
            element.kind === "text" ? <TextElement key={element.id} element={element} /> : element.kind === "path" ? <PathElement key={element.id} element={element} /> : null,
          )}
        </svg>
        {html.map((element) => (
          <HtmlElement key={element.id} element={element} />
        ))}
      </div>
    );
  }),
);
