"use client";

import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import type { BoardCard } from "@/lib/tutor/realtime/config";
import "@/styles/realtime-voice.css";

/*
  Tahta kartı (21 Kasım 2026): öğretmenin konuşurken yazdığı formül, kilit kavram ya da kısa özet ("Formül / Özet
  Kartı", 4 Aralık 2026). Sohbetin formül kartı ve kilit bilgi diliyle aynı aile: formül indigo çerçeveli kartta, kavram
  turuncu kilit bilgi şeridiyle, özet yeşil "akılda kalsın" tonunda madde madde.

  Çizim ortak akademik metin katmanından (#766): formül `UnicodeFormulaText` (basit formül sistem yazı tipiyle Unicode,
  karmaşığı KaTeX), başlık ve gövde `RichBody` (sınırlayıcısız `x^2`, `v_0`, `H_2O` de formül olur). Ekranda ham "_", "^",
  ters bölü ya da "$" kalmaz; ham HTML basılmaz. Sohbet akışında da ses çubuğunun üstünde de bu bileşen çizilir.
*/

export const BOARD_KIND_LABEL: Record<BoardCard["kind"], string> = {
  formula: "Formül",
  concept: "Kilit kavram",
  summary: "Özet",
};

export function RealtimeBoardCard({ card, className }: { card: BoardCard; className?: string }) {
  const lines = card.kind === "summary" ? card.body.split("\n").filter((line) => line.trim()) : [];
  return (
    <aside
      className={["cx-rv-card", className].filter(Boolean).join(" ")}
      data-kind={card.kind}
      aria-label={`${BOARD_KIND_LABEL[card.kind]}: ${card.title}`}
    >
      <p className="cx-rv-card-kind">{BOARD_KIND_LABEL[card.kind]}</p>
      <p className="cx-rv-card-title">
        <RichBody text={card.title} inline />
      </p>
      {card.kind === "formula" ? (
        <div className="cx-rv-card-formula">
          <UnicodeFormulaText text={card.body} />
        </div>
      ) : card.kind === "summary" ? (
        <ul className="cx-rv-card-list">
          {lines.map((line, index) => (
            <li key={index}>
              <RichBody text={line} inline />
            </li>
          ))}
        </ul>
      ) : (
        <p className="cx-rv-card-body">
          <RichBody text={card.body} inline />
        </p>
      )}
    </aside>
  );
}
