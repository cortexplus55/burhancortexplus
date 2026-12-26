import type { LessonBoard } from "./live-board";
import type { BoardCard } from "./config";

export type QuantityDiagram =
  | { kind: "power"; base: number; exponent: number }
  | { kind: "root"; area: number; side: number };

type DiagramAsset = "turkey" | "plant" | "animal" | "leaf" | "neuron";
export type LabelledRows = {
  kind: "timeline" | "terms" | "translation";
  rows: { label: string; detail: string }[];
  asset?: DiagramAsset;
};

export type Diagram =
  | QuantityDiagram
  | LabelledRows
  | { kind: "flow"; steps: string[] }
  | { kind: "plot"; slope: number; offset: number; quadratic: boolean; label: string }
  | { kind: "force" };

const superscript = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Yalnız küçük tam sayılar. Tüm eşitlik zincirini doğrula, yanlış örneği doğruymuş gibi çizme. */
function quantity(equation: string): QuantityDiagram | null {
  const [start, ...rest] = equation.split("=");
  const power = /^([1-9]\d?)\^([2-6])$/u.exec(start);
  if (power) {
    const base = Number(power[1]), exponent = Number(power[2]);
    const value = base ** exponent;
    const valid = rest.every(term => {
      if (term === String(value)) return true;
      const factors = term.split("×");
      return factors.length === exponent && factors.every(factor => factor === String(base));
    });
    if (valid) return { kind: "power", base, exponent };
  }
  const root = /^√([1-9]\d{0,2})$/u.exec(start);
  if (root) {
    const area = Number(root[1]), side = Math.sqrt(area);
    if (Number.isInteger(side) && side <= 12 && rest.every(part => part === String(side))) return { kind: "root", area, side };
  }
  return null;
}

function formula(body: string): Diagram | null {
  const text = body.trim().replace(/^\$(.*)\$$/u, "$1")
    .replace(/\\+(?:times|cdot)(?![a-z])|[·*]/gu, "×").replace(/−/gu, "-")
    .replace(/\\+sqrt\s*\{(\d+)\}/gu, "√$1").replace(/\^\{(\d+)\}/gu, "^$1")
    .replace(/[²³⁴⁵⁶]/gu, digit => "^" + superscript.indexOf(digit)).replace(/\s+/gu, "");
  if (/^F(?:_\{net\})?=m×?a$/u.test(text)) return { kind: "force" };
  const plot = /^(y|f\(x\))=([+-]?)([1-9]?)x(\^2)?([+-]\d)?$/u.exec(text);
  if (plot) {
    const slope = (plot[2] === "-" ? -1 : 1) * Number(plot[3] || 1);
    return {
      kind: "plot", slope, offset: Number(plot[5] ?? 0), quadratic: !!plot[4],
      label: text.replace("^2", "²").replace(/-/gu, "−").replace("=", " = "),
    };
  }
  return quantity(text);
}

const names = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
function digit(token: string) {
  return /^\d+$/u.test(token) ? token : String(names.indexOf(token));
}

// Kart genellikle son cümlede gelir. Öncesinde yalnızca öğretmenin gerçekten söylediği,
// tek başına bir üs veya karekökü göster. Öğrencinin sorusundan sonuç türetme.
function spokenQuantity(spoken: string): QuantityDiagram | null {
  const text = spoken.toLocaleLowerCase("tr").trim();
  if (!text || /(?:eksi|negatif|[−+*/><-]|virgül|bölü|ondalık|\d[.,]\d)/u.test(text)) return null;
  const match = /(?:^|[\s:“])([\p{L}\d]+) (?:üzeri|üssü) ([\p{L}\d]+)(?=$|[\s.,?!’'])/u.exec(text);
  if (match) {
    // "On iki üzeri üç" ifadesinin sonunu "iki üzeri üç" diye okuma.
    const prefix = text.slice(0, match.index).trimEnd();
    if (/(?:^| )(?:on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|bin|milyon|milyar|\d+)$/u.test(prefix)) return null;
    return quantity(digit(match[1]) + "^" + digit(match[2]));
  }
  const root = /(?:^|[\s:“])karekök ([\p{L}\d]+)(?=$|[\s.,?!’'])/u.exec(text);
  if (root) return quantity("√" + digit(root[1]));
  const literal = /(?:^|[\s:“])([1-9]\d?(?:\^[2-6]|[²³⁴⁵⁶])|√\d{1,3})(?=$|[\s.,?!’'])/u.exec(text);
  return literal ? quantity(literal[1].replace(/[²³⁴⁵⁶]/gu, d => "^" + superscript.indexOf(d))) : null;
}

function drawingFor(title: string): DiagramAsset | undefined {
  if (/^(?:nöron|sinir hücresi)(?:un yapısı|nin yapısı| ve bölümleri)?$/u.test(title)) return "neuron";
  if (/^bitki hücresi(?:nin yapısı| ve organelleri)?$/u.test(title)) return "plant";
  if (/^hayvan hücresi(?:nin yapısı| ve organelleri)?$/u.test(title)) return "animal";
  if (/^(?:bitkilerde )?fotosentez(?:in aşamaları| süreci)?$/u.test(title)) return "leaf";
  if (/^türkiye(?:['’](?:nin|de))? (?:iklim|coğrafi bölge|bölge|harita)/u.test(title)) return "turkey";
}

function labelledRows(card: BoardCard): LabelledRows | null {
  const entries = card.body.split("\n").map(row => /^([^:]{1,38}):\s*(.+)$/u.exec(row.trim()));
  if (!entries.length || entries.length > 3 || entries.some(row => !row || !row[2].trim())) return null;
  const rows = entries.map(row => ({ label: row![1].trim(), detail: row![2].trim() }));
  const title = card.title.toLocaleLowerCase("tr");
  const asset = drawingFor(title);
  if ((rows.length < 2 && !asset) || rows.some(({ label }) => !label)) return null;
  const years = rows.every(({ label }, i) => /^[12]\d{3}$/u.test(label) && (!i || label > rows[i - 1].label));
  return { kind: years ? "timeline" : "terms", rows, asset };
}

export function lessonDiagram({ card, spoken }: LessonBoard): Diagram | null {
  if (!card) return spokenQuantity(spoken);
  if (card.kind === "formula" || (card.kind === "concept" && /^\$[^$]+\$$/u.test(card.body))) return formula(card.body);
  if (/[\\$<>]/u.test(card.body)) return null; // Zengin metin çizicisini koru.
  if (card.kind === "summary") return labelledRows(card);
  const steps = card.body.split(/\s*→\s*/u);
  if (steps.length >= 2 && steps.length <= 5 && steps.every(step => step.length && step.length <= 56)) {
    return { kind: "flow", steps };
  }
  const pair = /^([\p{L} ’'.,?!-]{1,58}) = ([\p{L} ’'.,?!-]{1,58})$/u.exec(card.body);
  if (pair && /(?:dil|ingilizce|türkçe|çeviri|cümle|anlam|kelime|sözcük|ifade|sözlük|kalıp)/u.test(card.title.toLocaleLowerCase("tr"))) {
    return { kind: "translation", rows: [{ label: pair[1], detail: pair[2] }] };
  }
  return null;
}

/** Çıktı sesini izler; duvar saati ve henüz çalınmamış metin ilerletemez. */
export function quantityStep(board: LessonBoard, kind: QuantityDiagram["kind"]): number {
  // Kartta çözüm verilmemişse sırf bir kontrol sorusunun okunması sonucu açmasın.
  const request = board.question.toLocaleLowerCase("tr");
  const text = board.spoken.toLocaleLowerCase("tr");
  if (/(?:ipucu|(?:sonucu|cevabı|yanıtı) (?:söyleme|verme|yazma|gösterme)|ben çözeyim)/u.test(request)) return 0;
  if (board.card && board.complete !== false) return 3;
  if (!board.card && board.complete && !/[?？]/u.test(text) && /(?:eşittir | eder| buluruz| çıkar)/u.test(text)) return 3;
  if (kind === "root") {
    if (/çarp|kere|×|alanını/u.test(text)) return 2;
    if (/sıra|satır|kenar/u.test(text)) return 1;
  } else {
    if (/grup|ikişer|çift|ilk iki|son iki/u.test(text)) return 2;
    if (/çarp|tane|yan yana|kere|×/u.test(text)) return 1;
  }
  return 0;
}

export function writtenSteps(board: LessonBoard, labels: string[]) {
  if (board.complete !== false) return labels.length;
  const heard = board.spoken.toLocaleLowerCase("tr");
  for (let i = labels.length - 1; i > 0; i--) {
    if (heard.includes(labels[i].toLocaleLowerCase("tr"))) return i + 1;
  }
  return 1;
}
