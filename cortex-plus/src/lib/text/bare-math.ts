import { ELEMENTS } from "@/lib/text/chem-subscripts";

/**
 * Çıplak matematik yükseltici (1 Aralık 2026, ortak simge katmanı).
 *
 * Kök neden: model formülü çoğunlukla `$…$` içinde yazıyor, ama arada `F_1`, `v_0`, `x^2`, `H_2O`, `P_{atm}`, `a_{n+1}`
 * ya da `\frac{a}{b}` gibi işaretleri sınırlayıcısız da bırakıyor. Ayırıcı (`splitMath`) yalnız `$…$`, `\(…\)`, `\[…\]`
 * gördüğü için bu parçalar düz metin sayılıyor ve ekrana ham "_", "^" ve ters bölü olarak basılıyordu. Bu modül düz
 * metindeki bu kalıpları bulup formül parçası yapar; çizici (KaTeX ya da Unicode) onları alt/üst simgeli çizer.
 *
 * Kurallar bilerek tutucu (ders bağımsız, sözcük listesi yok):
 * - Kod (``` ve `…`), adres (https://, www.), e-posta, Markdown bağlantı hedefi ve Windows yolu korunur.
 * - Yazılım adı (`file_name`, `max_value`, `created_at`), `__init__`, vurgu (`_vurgu_`), boşluk doldurma (`____`) ve
 *   `5_000` gibi sayı ayracı dokunulmaz: taban 1–3 harf (Latin/Yunan), alt simge 1–3 rakam, harf sözcüğü ya da `{…}`.
 *   Taban ve alt simgenin ikisi de en az iki küçük ASCII harfse (`my_var`) yazılım adıdır.
 * - Üst simgenin tabanı harf, sayı ya da kapanan ayraç olabilir (`x^2`, `10^{-3}`, `(a+b)^2`).
 * - Element simgelerinden oluşan formül (`H_2O`, `CaCO_3`, `SO_4^{2-}`) dik yazıyla (`\mathrm{}`) çizilir.
 * - Türkçe ek (`F_1'in`) ve noktalama formülün dışında kalır.
 */

export type BareMathPiece = { type: "text"; value: string } | { type: "math"; value: string; display: false };

/** Formül tabanı olabilecek harfler: Latin, Yunan, Δ. Türkçe harf taşıyan sözcük taban değildir ("hız_1"). */
const BASE_LETTERS = /^[A-Za-zα-ωΑ-ΩΔ∆]+$/u;
const LETTER = /\p{L}/u;
const DIGIT = /\d/;
const PRIME = /['′]/;
const UNICODE_SUB = new Set("₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ");
const UNICODE_SUP = new Set("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ");

/** KaTeX'in işlev adları: düz sözcük değil, dik yazılan işlev (`\sin`). */
const FUNCTION_WORDS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lg", "exp", "lim", "max", "min", "det",
  "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh",
]);

/** Sınırlayıcısız yazıldığında da TeX sayılan komutlar. Listede olmayan komut ancak ardından `{` gelirse sayılır. */
const KNOWN_COMMANDS = new Set(
  (
    "frac dfrac tfrac cfrac sqrt text textbf textit textrm mathrm mathbf mathit mathsf mathcal mathbb operatorname " +
    "boldsymbol bm vec hat bar overline underline overrightarrow dot ddot tilde widehat mathring ce pu binom " +
    "cdot cdotp cdots ldots dots times div pm mp leq le geq ge neq ne approx sim simeq cong equiv propto infty " +
    "to rightarrow leftarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow longrightarrow implies iff gets " +
    "mapsto uparrow downarrow rightleftharpoons xrightarrow partial nabla int iint oint sum prod lim log ln lg exp " +
    "sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh max min det deg angle perp parallel cup cap subset " +
    "subseteq supset supseteq in notin ni emptyset varnothing forall exists neg land lor circ degree prime left " +
    "right big Big bigl bigr Bigl Bigr quad qquad therefore because ell hbar star ast bullet triangle square " +
    "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi omicron pi varpi " +
    "rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon " +
    "Phi Psi Omega"
  ).split(" "),
);

const OPERATORS: Record<string, string> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "=": "=",
  "*": "\\cdot ",
  "·": "\\cdot ",
  "×": "\\times ",
  "/": "/",
  "<": "<",
  ">": ">",
  "≤": "\\le ",
  "≥": "\\ge ",
  "≠": "\\ne ",
  "≈": "\\approx ",
  "±": "\\pm ",
  "→": "\\to ",
  "∞": "\\infty ",
  "|": "|",
  "!": "!",
  "%": "\\%",
  ":": ":",
  ",": ",",
  ".": ".",
};

/* ───────────── Korunan aralıklar ───────────── */

const PROTECTED: RegExp[] = [
  /```[\s\S]*?```/g,
  /`[^`\n]+`/g,
  /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /\]\([^)\s]*\)/g,
  /\b[A-Za-z]:\\[^\s]*/g,
];

function protectedRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  for (const pattern of PROTECTED) {
    const re = new RegExp(pattern.source, pattern.flags);
    for (let match = re.exec(text); match; match = re.exec(text)) {
      if (!match[0]) {
        re.lastIndex += 1;
        continue;
      }
      ranges.push([match.index, match.index + match[0].length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] < last[1]) {
      if (range[1] > last[1]) last[1] = range[1];
    } else merged.push([range[0], range[1]]);
  }
  return merged;
}

/* ───────────── Ayraç yardımcıları ───────────── */

/** `{` açılışının kapanışı (ters bölülü `\{` sayılmaz); yoksa -1. */
function matchBrace(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Kapanan `)`/`]`/`}` için açılış (geriye doğru, en çok 60 karakter); yoksa -1. */
function matchOpenBackward(src: string, close: number, floor: number): number {
  const closeCh = src[close];
  const openCh = closeCh === ")" ? "(" : closeCh === "]" ? "[" : "{";
  let depth = 0;
  for (let i = close; i >= floor && close - i <= 60; i -= 1) {
    const ch = src[i];
    if (ch === "$" || ch === "\n") return -1;
    if (ch === closeCh) depth += 1;
    else if (ch === openCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/* ───────────── Alt/üst simge argümanı ───────────── */

type Arg =
  | { kind: "group"; raw: string; end: number }
  | { kind: "digits"; raw: string; end: number }
  | { kind: "letters"; raw: string; end: number }
  | { kind: "symbol"; raw: string; end: number };

function readArg(src: string, at: number, op: "_" | "^"): Arg | null {
  const first = src[at];
  if (first === undefined) return null;
  if (first === "{") {
    const close = matchBrace(src, at);
    if (close < 0) return null;
    const raw = src.slice(at + 1, close);
    if (!raw.trim() || raw.length > 60 || raw.includes("$") || raw.includes("\n")) return null;
    return { kind: "group", raw, end: close + 1 };
  }
  const rest = src.slice(at);
  if (op === "_") {
    const digits = /^\d{1,3}(?!\d)/.exec(rest);
    if (digits) return { kind: "digits", raw: digits[0], end: at + digits[0].length };
    const word = /^\p{L}{1,24}(?![\p{L}\p{N}])/u.exec(rest);
    if (word) return { kind: "letters", raw: word[0], end: at + word[0].length };
    return null;
  }
  const number = /^[+\-−]?\d{1,4}(?:[.,]\d+)?/.exec(rest);
  if (number) return { kind: "digits", raw: number[0].replace("−", "-"), end: at + number[0].length };
  const letter = /^[+\-−]?[A-Za-zα-ωΑ-Ω](?!\p{L})/u.exec(rest);
  if (letter) return { kind: "letters", raw: letter[0].replace("−", "-"), end: at + letter[0].length };
  if (first === "*") return { kind: "symbol", raw: "*", end: at + 1 };
  if (first === "°" || first === "∘") return { kind: "symbol", raw: "\\circ", end: at + 1 };
  return null;
}

/**
 * `{…}` içindeki sözcükleri dik yazı yapar ("kritik nokta" → `\text{kritik nokta}`); komut taşıyan grup aynen. Alt
 * simgedeki sözcük her zaman etikettir (`v_{max}` → `v_{\text{max}}`); üst simgede işlev adı (`e^{\sin x}`) kalır.
 */
function groupTex(raw: string, op: "_" | "^"): string {
  const value = raw.replace(/−/g, "-");
  if (value.includes("\\")) return value;
  return value.replace(/(?<![\p{L}])\p{L}{2,}(?:[ \t]+\p{L}{2,})*/gu, (run) =>
    op === "^" && run.split(/[ \t]+/).every((word) => FUNCTION_WORDS.has(word)) ? run : `\\text{${run}}`,
  );
}

function argTex(arg: Arg, op: "_" | "^"): string {
  if (arg.kind === "group") return `{${groupTex(arg.raw, op)}}`;
  if (arg.kind === "letters") {
    const bare = arg.raw.replace(/^[+-]/, "");
    if (bare.length <= 2 && /^[A-Za-zα-ωΑ-Ω]+$/u.test(bare)) return `{${arg.raw}}`;
    return `{\\text{${arg.raw}}}`;
  }
  return `{${arg.raw}}`;
}

/** İkisi de en az iki küçük ASCII harf: yazılım adı (`my_var`, `max_val`). */
function isSnakeCase(base: string, sub: string): boolean {
  return /^[a-z]{2,}$/.test(base) && /^[a-z]{2,}$/.test(sub);
}

/* ───────────── Komut ───────────── */

function readCommand(src: string, at: number): { tex: string; end: number } | null {
  const name = /^[A-Za-z]+/.exec(src.slice(at + 1))?.[0];
  if (name) {
    const end = at + 1 + name.length;
    const next = src[end] ?? "";
    if (!KNOWN_COMMANDS.has(name) && next !== "{") return null;
    return { tex: `\\${name}${/[A-Za-z0-9]/.test(next) ? " " : ""}`, end };
  }
  const escaped = src[at + 1];
  if (escaped && /[{}%&#_,;:! ]/.test(escaped)) return { tex: `\\${escaped}`, end: at + 2 };
  return null;
}

/* ───────────── Çekirdek → TeX ───────────── */

type Last = { kind: "none" | "op" | "letters" | "digits" | "close" | "script"; text?: string; op?: string };

/**
 * Bütünüyle formül olan çekirdeği TeX'e çevirir ("x^2+y^2=r^2", "v=\sqrt{2gh}", "F_1"); izin verilmeyen karakter,
 * tabansız simge ya da yazılım adı görülürse `null`. En az bir simge ya da komut yoksa da `null` (düz sözcük).
 */
function scanCore(src: string): string | null {
  let tex = "";
  let signals = 0;
  let last: Last = { kind: "none" };
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === "_" || ch === "^") {
      if (last.kind === "none" || last.kind === "op") return null;
      if (ch === "_" && last.kind === "digits") return null;
      if (last.kind === "script" && last.op === ch) return null;
      const arg = readArg(src, i + 1, ch);
      if (!arg) return null;
      if (ch === "_" && arg.kind === "letters" && last.kind === "letters" && isSnakeCase(last.text ?? "", arg.raw)) return null;
      tex += ch + argTex(arg, ch);
      signals += 1;
      i = arg.end;
      last = { kind: "script", op: ch };
      continue;
    }
    if (ch === "\\") {
      const command = readCommand(src, i);
      if (!command) return null;
      tex += command.tex;
      signals += 1;
      i = command.end;
      last = { kind: "close" };
      continue;
    }
    if (ch === "{") {
      const close = matchBrace(src, i);
      if (close < 0) return null;
      tex += src.slice(i, close + 1);
      i = close + 1;
      last = { kind: "close" };
      continue;
    }
    if (LETTER.test(ch)) {
      let j = i;
      while (j < src.length && LETTER.test(src[j]!)) j += 1;
      const run = src.slice(i, j);
      if (!BASE_LETTERS.test(run)) return null;
      if (FUNCTION_WORDS.has(run)) tex += `\\${run} `;
      else if (run.length >= 3) tex += `\\text{${run}}`;
      else tex += run;
      last = { kind: "letters", text: run };
      i = j;
      continue;
    }
    if (DIGIT.test(ch)) {
      const run = /^\d+(?:[.,]\d+)*/.exec(src.slice(i))![0];
      tex += run;
      i += run.length;
      last = { kind: "digits" };
      continue;
    }
    if (PRIME.test(ch)) {
      tex += "'";
      i += 1;
      continue;
    }
    if (UNICODE_SUB.has(ch) || UNICODE_SUP.has(ch)) {
      tex += ch;
      i += 1;
      last = { kind: "script", op: UNICODE_SUB.has(ch) ? "_" : "^" };
      continue;
    }
    if (ch === ")" || ch === "]") {
      tex += ch;
      i += 1;
      last = { kind: "close" };
      continue;
    }
    if (ch === "(" || ch === "[") {
      tex += ch;
      i += 1;
      last = { kind: "op" };
      continue;
    }
    if (ch === "°") {
      tex += "^{\\circ}";
      i += 1;
      last = { kind: "script", op: "^" };
      continue;
    }
    const operator = OPERATORS[ch];
    if (operator === undefined) return null;
    tex += operator;
    i += 1;
    last = { kind: "op" };
  }
  return signals ? tex.trim() : null;
}

/**
 * Element simgelerinden oluşan formül (`H_2O`, `Ca(OH)_2`, `CuSO_4·5H_2O`, `SO_4^{2-}`, `Na^+`) → `\mathrm{…}`.
 * Tek elementli alt simge (`N_2`, `F_1`) fizikteki değişkenle karışır; ona dokunulmaz (genel kurala gider).
 */
function chemTex(core: string): string | null {
  if (!/[_^]/.test(core) || !/^[A-Z([]/.test(core)) return null;
  let units = 0;
  let scripts = 0;
  let charge = false;
  const stack: string[] = [];
  let i = 0;
  const readCount = () => {
    if (core[i] !== "_") return true;
    const match = /^_(?:\{(\d{1,3})\}|(\d{1,3}))(?!\d)/.exec(core.slice(i));
    if (!match) return false;
    scripts += 1;
    i += match[0].length;
    return true;
  };
  while (i < core.length) {
    if (charge) return null;
    const ch = core[i]!;
    if (ch === "(" || ch === "[") {
      stack.push(ch);
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]") {
      const open = stack.pop();
      if (open !== (ch === ")" ? "(" : "[")) return null;
      i += 1;
      if (!readCount()) return null;
      continue;
    }
    if (/[A-Z]/.test(ch)) {
      const two = core.slice(i, i + 2);
      let symbol = ch;
      if (/^[A-Z][a-z]$/.test(two)) {
        if (!ELEMENTS.has(two)) return null;
        symbol = two;
      }
      if (!ELEMENTS.has(symbol)) return null;
      units += 1;
      i += symbol.length;
      if (!readCount()) return null;
      continue;
    }
    if (ch === "·" || ch === ".") {
      i += 1;
      while (DIGIT.test(core[i] ?? "")) i += 1;
      continue;
    }
    if (ch === "^") {
      const match = /^\^(?:\{\d*[+\-−]\}|\d*[+\-−])/.exec(core.slice(i));
      if (!match || stack.length) return null;
      charge = true;
      i += match[0].length;
      continue;
    }
    return null;
  }
  if (stack.length) return null;
  if (!((units >= 2 && scripts >= 1) || (charge && units >= 1))) return null;
  return `\\mathrm{${core.replace(/−/g, "-")}}`;
}

/* ───────────── Sözcük içinde tek tek formül parçaları ───────────── */

/** Simgenin tabanının başı (geriye doğru); taban yoksa -1. */
function baseStart(core: string, at: number, floor: number, op: "_" | "^"): number {
  let j = at - 1;
  while (j >= floor && (PRIME.test(core[j]!) || UNICODE_SUB.has(core[j]!))) j -= 1;
  if (j < floor) return -1;
  const ch = core[j]!;
  if (ch === ")" || ch === "]" || ch === "}") {
    const open = matchOpenBackward(core, j, floor);
    if (open < 0) return -1;
    if (ch === "}") {
      let k = open;
      while (k - 1 >= floor && /[A-Za-z]/.test(core[k - 1]!)) k -= 1;
      if (k - 1 >= floor && core[k - 1] === "\\") return k - 1;
    }
    return open;
  }
  if (LETTER.test(ch)) {
    let k = j;
    while (k - 1 >= floor && LETTER.test(core[k - 1]!)) k -= 1;
    if (k - 1 >= floor && /[_\\]/.test(core[k - 1]!)) return -1;
    const run = core.slice(k, j + 1);
    if (!BASE_LETTERS.test(run)) return -1;
    if (run.length <= 3) return k;
    if (op === "_" && DIGIT.test(core[at + 1] ?? "")) return k;
    return -1;
  }
  if (DIGIT.test(ch) && op === "^") {
    let k = j;
    while (k - 1 >= floor && /[\d.,]/.test(core[k - 1]!)) k -= 1;
    while (k <= j && !DIGIT.test(core[k]!)) k += 1;
    if (k - 1 >= floor && /[\p{L}_]/u.test(core[k - 1]!)) return -1;
    return k;
  }
  return -1;
}

/** Simge zincirinin sonu (`x_i^2`); ilk argüman okunamazsa -1. */
function scriptChainEnd(core: string, at: number): number {
  let p = at;
  while (core[p] === "_" || core[p] === "^") {
    const arg = readArg(core, p + 1, core[p] as "_" | "^");
    if (!arg) return p > at ? p : -1;
    p = arg.end;
  }
  return p;
}

/** Komutun sonu: ad, ardından gelen `{…}`/`[…]` grupları ve simge zinciri. */
function commandEnd(core: string, at: number): number {
  const command = readCommand(core, at);
  if (!command) return -1;
  let p = command.end;
  for (;;) {
    if (core[p] === "{") {
      const close = matchBrace(core, p);
      if (close < 0) return -1;
      p = close + 1;
      continue;
    }
    if (core[p] === "[") {
      const close = core.indexOf("]", p);
      if (close < 0 || close - p > 20) break;
      p = close + 1;
      continue;
    }
    break;
  }
  if (core[p] === "_" || core[p] === "^") {
    const end = scriptChainEnd(core, p);
    if (end > p) p = end;
  }
  return p;
}

function atomize(core: string): BareMathPiece[] | null {
  const pieces: BareMathPiece[] = [];
  let cursor = 0;
  let found = false;
  let i = 0;
  const take = (start: number, end: number, tex: string) => {
    if (start > cursor) pieces.push({ type: "text", value: core.slice(cursor, start) });
    pieces.push({ type: "math", value: tex, display: false });
    cursor = end;
    found = true;
  };
  while (i < core.length) {
    const ch = core[i]!;
    if (ch === "\\") {
      const end = commandEnd(core, i);
      const tex = end > i ? scanCore(core.slice(i, end)) : null;
      if (tex) {
        take(i, end, tex);
        i = end;
        continue;
      }
    } else if (ch === "_" || ch === "^") {
      const start = baseStart(core, i, cursor, ch);
      const end = start >= 0 ? scriptChainEnd(core, i) : -1;
      if (end > i && !/[\p{L}\p{N}_]/u.test(core[end] ?? "")) {
        const atom = core.slice(start, end);
        const tex = chemTex(atom) ?? scanCore(atom);
        if (tex) {
          take(start, end, tex);
          i = end;
          continue;
        }
      }
    }
    i += 1;
  }
  if (!found) return null;
  if (cursor < core.length) pieces.push({ type: "text", value: core.slice(cursor) });
  return pieces;
}

/* ───────────── Sözcük ───────────── */

function unbalanced(text: string, open: string, close: string): number {
  let count = 0;
  for (const ch of text) {
    if (ch === open) count += 1;
    else if (ch === close) count -= 1;
  }
  return count;
}

/** İlk `(`/`[` tam sonda kapanıyor mu: "(H_2O)" evet, "(a+b)^2" ve "(a)(b)" hayır. */
function wrapsWhole(core: string): boolean {
  const open = core[0];
  const close = open === "(" ? ")" : open === "[" ? "]" : "";
  if (!close || core.length < 3 || core[core.length - 1] !== close) return false;
  let depth = 0;
  for (let i = 0; i < core.length; i += 1) {
    if (core[i] === open) depth += 1;
    else if (core[i] === close) {
      depth -= 1;
      if (depth === 0) return i === core.length - 1;
    }
  }
  return false;
}

/** Baştaki/sondaki noktalama, tırnak, `**`/`==` işareti ve Türkçe ek ("'in") formülün dışında kalır. */
function peel(token: string): { pre: string; core: string; post: string } {
  let start = 0;
  let end = token.length;
  for (let changed = true; changed && start < end; ) {
    changed = false;
    const core = token.slice(start, end);
    if (core.startsWith("**") || core.startsWith("==")) {
      start += 2;
      changed = true;
    } else if (/^["“‘«„]/.test(core)) {
      start += 1;
      changed = true;
    } else if ((core[0] === "(" && unbalanced(core, "(", ")") > 0) || (core[0] === "[" && unbalanced(core, "[", "]") > 0)) {
      start += 1;
      changed = true;
    } else if (wrapsWhole(core)) {
      // "(H_2O)" gibi bütünü saran ayraç cümlenin parçasıdır, formülün değil.
      start += 1;
      end -= 1;
      changed = true;
    }
    if (changed) continue;
    const suffix = /['’]\p{L}+$/u.exec(core);
    if (suffix && suffix.index > 0) {
      end -= suffix[0].length;
      changed = true;
    } else if (core.endsWith("**") || core.endsWith("==")) {
      end -= 2;
      changed = true;
    } else if (/[.,;:!?…"”’»]$/.test(core)) {
      end -= 1;
      changed = true;
    } else if ((core.endsWith(")") && unbalanced(core, "(", ")") < 0) || (core.endsWith("]") && unbalanced(core, "[", "]") < 0)) {
      end -= 1;
      changed = true;
    }
  }
  return { pre: token.slice(0, start), core: token.slice(start, end), post: token.slice(end) };
}

function promoteToken(token: string): BareMathPiece[] | null {
  if (!/[_^\\]/.test(token) || token.includes("$")) return null;
  const { pre, core, post } = peel(token);
  if (!core || !/[_^\\]/.test(core)) return null;
  const whole = chemTex(core) ?? scanCore(core);
  const inner: BareMathPiece[] | null = whole ? [{ type: "math", value: whole, display: false }] : atomize(core);
  if (!inner) return null;
  const pieces: BareMathPiece[] = [];
  if (pre) pieces.push({ type: "text", value: pre });
  pieces.push(...inner);
  if (post) pieces.push({ type: "text", value: post });
  return pieces;
}

/** Sözcük sonu: boşluk (süslü ayraç içindeki boşluk sözcüğü bölmez: `\frac{a + b}{c}`). */
function tokenEnd(span: string, start: number): number {
  let depth = 0;
  let i = start;
  for (; i < span.length; i += 1) {
    const ch = span[i]!;
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) break;
    if (i - start > 160) break;
  }
  if (depth > 0 || i - start > 160) {
    const space = span.slice(start).search(/\s/);
    return space < 0 ? span.length : start + space;
  }
  return Math.min(i, span.length);
}

function promoteFree(span: string, out: BareMathPiece[]): void {
  let i = 0;
  while (i < span.length) {
    let ws = i;
    while (ws < span.length && /\s/.test(span[ws]!)) ws += 1;
    if (ws > i) {
      out.push({ type: "text", value: span.slice(i, ws) });
      i = ws;
      continue;
    }
    const end = Math.max(tokenEnd(span, i), i + 1);
    const token = span.slice(i, end);
    const promoted = promoteToken(token);
    if (promoted) out.push(...promoted);
    else out.push({ type: "text", value: token });
    i = end;
  }
}

/**
 * Düz metni (içinde `$…$` olmayan parça) metin ve formül parçalarına ayırır. Yükseltilecek bir şey yoksa metin tek
 * parça döner. Parçalar birleştirildiğinde (formül `$…$` ile sarılarak) metnin anlamı değişmez; yalnız gösterim.
 */
export function bareMathSegments(text: string): BareMathPiece[] {
  if (!text) return [];
  if (!/[_^\\]/.test(text)) return [{ type: "text", value: text }];
  const raw: BareMathPiece[] = [];
  let cursor = 0;
  for (const [start, end] of protectedRanges(text)) {
    promoteFree(text.slice(cursor, start), raw);
    raw.push({ type: "text", value: text.slice(start, end) });
    cursor = end;
  }
  promoteFree(text.slice(cursor), raw);
  const merged: BareMathPiece[] = [];
  for (const piece of raw) {
    if (!piece.value) continue;
    const last = merged[merged.length - 1];
    if (piece.type === "text" && last?.type === "text") last.value += piece.value;
    else merged.push({ ...piece });
  }
  return merged;
}

/** Metinde sınırlayıcısız yazılmış (ekrana ham basılacak) bir formül parçası var mı. */
export function hasBareMath(text: string): boolean {
  if (!text || !/[_^\\]/.test(text)) return false;
  return bareMathSegments(text).some((piece) => piece.type === "math");
}
