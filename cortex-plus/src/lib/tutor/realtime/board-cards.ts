import {
  BOARD_BODY_MAX,
  BOARD_TITLE_MAX,
  type BoardCard,
  type BoardCardKind,
} from "@/lib/tutor/realtime/config";

/*
  "Konuşurken tahta kartları" (21 Kasım 2026, ürün sahibinin onayı). Öğretmen sesle anlatırken ekranda görünmesi
  faydalı bir formül, kilit kavram ya da kısa özeti cevabının sonunda bir kart işaretiyle yazar (`spoken-text.ts`); EK
  MODEL ÇAĞRISI YOK. İstemci kartı canlı transkriptin akışına ekler; oturum bitince kart sohbete kaydedilen metne girer
  (geçmişte de görünür).

  Kartın içeriği modelden gelir, bu yüzden her iki uçta aynı süzgeçten geçer (`sanitizeBoardCard`): tür yalnız iki
  değerden biri, başlık ve gövde boş olamaz, sınırı aşan kısaltılır, kontrol karakteri düşer. Ekranda
  gövde KaTeX çizicisinden (`MathText`, kendi kaçışıyla) geçer; ham HTML hiçbir yerde basılmaz.
*/

// Kontrol karakterleri ve sıfır genişlikli işaretler (yeni satır hariç).
const INVISIBLE = [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x2029, 0xfeff]
  .map((code) => String.fromCharCode(code))
  .join("");
 
const CONTROL = new RegExp(`[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f${INVISIBLE}]`, "g");

// A doubled slash before a command in a one-line formula is a stray
// serialization escape. Never turn a matrix row ending or a literal escape
// into a command. The allowlist excludes TeX macros, links and HTML helpers.
function cleanMath(text: string): string {
  if (/\\(?:begin|end|substack|cr)(?![a-zA-Z])/u.test(text)) return text;
  return text.replace(/(?<!\\)\\{2}(?=(?:times|div|cdot|sqrt|d?frac|tfrac|pm|mp|sum|prod|int|sin|cos|tan|pi|alpha|beta|theta|Delta|approx|leq?|geq?|neq?|infty|lim|log|ln|vec|left|right|to|rightarrow|overline|binom)(?![a-zA-Z]))/gu, "\\");
}

function cleanLine(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const text = value.replace(CONTROL, "").replace(/\s+/g, " ").trim().replace(/\$[^$]+\$/gu, cleanMath);
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

/** TeX gövdesi: dış `$` işaretleri tekdüze `$…$` olur; içi boşsa kart yok. Kısaltma formülü bozmasın diye sınırı aşan atılır. */
function cleanFormula(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.replace(CONTROL, "").trim();
  const inner = raw.replace(/^\${1,2}/, "").replace(/\${1,2}$/, "").trim();
  if (!inner || inner.length > BOARD_BODY_MAX) return "";
  if (inner.includes("$")) return "";
  return `$${cleanMath(inner)}$`;
}

/** Özet kartı: en çok üç kısa madde (her biri ayrı satır; madde işareti düşer). */
export const SUMMARY_LINE_MAX = 3;
function cleanSummary(value: unknown): string {
  if (typeof value !== "string") return "";
  const lines = value
    .replace(CONTROL, "")
    .split(/[\r\n]+/)
    .map((line) => cleanLine(line.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, ""), 160))
    .filter(Boolean)
    .slice(0, SUMMARY_LINE_MAX);
  const text = lines.join("\n");
  return text.length <= BOARD_BODY_MAX ? text : lines.slice(0, -1).join("\n");
}

const BOARD_KINDS: readonly BoardCardKind[] = ["formula", "concept", "summary"];

export type BoardCardInput = { kind?: unknown; title?: unknown; body?: unknown };

/** Modelin cevabındaki kart işaretini ya da /end gövdesindeki kartı doğrular; geçmezse null. */
export function sanitizeBoardCard(input: BoardCardInput): Omit<BoardCard, "id"> | null {
  const kind = BOARD_KINDS.find((entry) => entry === input.kind) ?? null;
  if (!kind) return null;
  const title = cleanLine(input.title, BOARD_TITLE_MAX);
  if (!title) return null;
  const body =
    kind === "formula" ? cleanFormula(input.body) : kind === "summary" ? cleanSummary(input.body) : cleanLine(input.body, BOARD_BODY_MAX);
  if (!body) return null;
  return { kind, title, body };
}

/**
 * Sohbete kaydedilen metindeki biçim: formül kartı sohbetin formül kartı (`$$…$$`), kavram kartı kilit bilgi işareti
 * (`==…==`) ile. Böylece geçmişte aynı görsel dille çizilir.
 */
export function boardCardMarkdown(card: Omit<BoardCard, "id">): string {
  if (card.kind === "formula") {
    const tex = card.body.replace(/^\$/, "").replace(/\$$/, "");
    return `**${card.title}**\n\n$$${tex}$$`;
  }
  if (card.kind === "summary") {
    return `**${card.title}**\n\n${card.body
      .split("\n")
      .filter(Boolean)
      .map((line) => `- ${line}`)
      .join("\n")}`;
  }
  return `==${card.title}==: ${card.body}`;
}
