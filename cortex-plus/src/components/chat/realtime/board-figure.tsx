import { arrowHead, polylinePath, smoothPath } from "@/lib/board/geometry";
import { boardItems } from "@/lib/tutor/realtime/call-screen";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

const blue = "var(--call-ink-blue, #98acff)";
const gold = "var(--call-ink-gold, #ffd271)";

// Yalnız görünür kartın doğruladığı bağıntıyı çiz. Sorudan veya henüz
// okunmamış yanıttan kenar adlarını tahmin etme.
function triangleSides({ card }: LessonBoard) {
  if (!card || card.kind === "concept") return null;
  const title = card.title.trim().toLocaleLowerCase("tr");
  if (!/^(?:dik üçgende )?pisagor(?: teoremi| bağıntısı| eşitliği| kuralı)?$/u.test(title)) return null;
  const rows = card.kind === "summary" ? boardItems(card) : [card.body];
  const [equation, another] = rows.filter(row => row.includes("="));
  if (!equation || another) return null;
  const formula = equation.replace(/\s|\$/gu, "").replace(/\^(?:2|\{2\})/gu, "²");
  const [lhs, rhs, extra] = formula.split("=");
  if (!lhs || !rhs || extra !== undefined) return null;
  const [sum, square] = lhs.includes("+") ? [lhs, rhs] : [rhs, lhs];
  const legs = /^([a-z])²\+([a-z])²$/u.exec(sum);
  const long = /^([a-z])²$/u.exec(square);
  if (!legs || !long) return null;
  const a = legs[1]!, b = legs[2]!, c = long[1]!;
  if (new Set([a, b, c]).size !== 3) return null;

  for (const row of rows) {
    if (row === equation) continue;
    const label = row.replace(/[:$.]/gu, "").replace(/\s+/gu, " ").trim().toLocaleLowerCase("tr");
    if (label !== `dik kenarlar ${a} ve ${b}` && label !== `dik kenarlar ${b} ve ${a}` && label !== `hipotenüs ${c}`) return null;
  }
  return { a, b, c };
}

const top = { x: 63, y: 12 }, corner = { x: 63, y: 122 }, right = { x: 263, y: 122 };
const legPath = polylinePath([top, corner, right]);
const hypotenuse = smoothPath([top, { x: 124, y: 46 }, { x: 211, y: 93 }, right]);
const bend = { x: 251, y: 62 }, tip = { x: 211, y: 83 };
const pointer = smoothPath([{ x: 257, y: 42 }, bend, { x: 233, y: 76 }, tip]);

export function BoardFigure({ board }: { board: LessonBoard }) {
  const sides = triangleSides(board);
  if (!sides) return null;
  const { a, b, c } = sides;
  return (
    <svg className="cx-call-figure" role="img" viewBox="0 0 320 157"
      aria-label={`Dik üçgen. Dik kenarlar ${a} ve ${b}, hipotenüs ${c}. Dik açı 90 derece.`}>
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path pathLength="1" d={legPath.d} fill={blue} fillOpacity={0.055} stroke={blue} strokeWidth={2.6} />
        <path d="M63 106 H79 V122" stroke="currentColor" strokeWidth={1.8} />
        <path pathLength="1" d={hypotenuse.d} stroke={gold} strokeWidth={3} />
        <path pathLength="1" d={pointer.d + " " + arrowHead(bend, tip, 8).d} stroke={gold} strokeWidth={1.6} />
      </g>
      <g fontSize={26} textAnchor="middle" fill={blue}>
        <text x="45" y="74">{a}</text>
        <text x="163" y="147">{b}</text>
        <text x="167" y="56" fill={gold}>{c}</text>
        <text x="255" y="33" fill={gold} fontSize={20}>Hipotenüs</text>
        <text x="104" y="111" fill="currentColor" fontSize={18}>90°</text>
      </g>
    </svg>
  );
}
