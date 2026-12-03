/**
 * Matematik yazımının normalizasyonu (29 Ekim 2026, Paket H; 6 Kasım 2026'da `source-contradictions.ts`'ten ayrıldı).
 * Saf ve bağımlılıksız: istemci de okur (sınav sabahı kâğıdı aynı formülü iki yazımla iki kez basmasın).
 * Aynı ifadenin farklı yazımları aynı anahtara iner: `×`/`·`/`*`, Unicode alt ve üst simge (`ₖ` = `k`, `²` = `^2`),
 * LaTeX (`\frac`, `\cdot`, `x_{k}`), ondalık virgül, boşluk, büyük harf, Türkçe harf.
 */

/** Fold Turkish letters so ASCII-ish regexes match KAPAK / İÇİNDEKİLER. */
export function foldTr(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .replace(/[ğĞ]/g, "g")
    .replace(/[üÜ]/g, "u")
    .replace(/[şŞ]/g, "s")
    .replace(/[öÖ]/g, "o")
    .replace(/[çÇ]/g, "c")
    .toLowerCase();
}

export const SUPERSCRIPT: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
};

export function unfoldSuperscripts(text: string): string {
  return text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) =>
    `^${[...run].map((char) => SUPERSCRIPT[char] ?? "").join("")}`,
  );
}

/** `≠` gibi işleçler NFKD'de "=" + birleşik işarete ayrışır; foldTr işareti atınca `a≠0` `a=0` olurdu. Önce ASCII. */
const UNICODE_OPERATORS: [RegExp, string][] = [
  [/≠/g, "!="],
  [/≤/g, "<="],
  [/≥/g, ">="],
  [/[×·∗⋅]/g, "*"],
  [/[−–—]/g, "-"],
  [/÷/g, "/"],
  [/≈/g, "~"],
];

const LATEX: [RegExp, string][] = [
  [/\\(?:left|right)\b/g, ""],
  [/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2"],
  [/\\(?:cdot|times)\b/g, "*"],
  [/\\(?:neq|ne)\b/g, "!="],
  [/\\(?:leq|le)\b/g, "<="],
  [/\\(?:geq|ge)\b/g, ">="],
  [/\\pm\b/g, "+-"],
  [/\\(?:mathrm|text|textrm|operatorname)\{([^{}]*)\}/g, "$1"],
];

/** Boşlukları koruyan ortak normalizasyon; parçalama ve kök çıkarma bunun üstünde çalışır. */
export function mathNormalizeLoose(text: string): string {
  let out = unfoldSuperscripts(text);
  for (const [pattern, replacement] of UNICODE_OPERATORS) out = out.replace(pattern, replacement);
  out = out.normalize("NFKC");
  for (const [pattern, replacement] of LATEX) out = out.replace(pattern, replacement);
  out = out.replace(/[\\$]/g, "");
  out = out.replace(/(\d),(\d)/g, "$1.$2");
  out = foldTr(out);
  return out.replace(/\s+/g, " ").trim();
}

/** Boşluksuz parça: açık çarpım harfin önünde düşer (`m*a` = `ma`), koşul ayracı virgül olur. */
export function denseNormalize(dense: string): string {
  let out = dense.replace(/\s+/g, "").replace(/;/g, ",");
  out = out.replace(/\*(?=[a-z(])/g, "");
  out = out.replace(/\(([^()]*(?:!=|<=|>=|=|<|>)[^()]*)\)/g, ",$1");
  out = out.replace(/[.,:]+$/g, "").replace(/,+/g, ",").replace(/^,/, "");
  return out;
}

/**
 * `mathNormalize("f(x) = ax + b (a ≠ 0)") === mathNormalize("f(x) = ax + b, a ≠ 0")`.
 * NFKC, Unicode işleçler ASCII, ondalık virgül nokta, boşluk / ters bölü / $ yok, `\frac{a}{b}` → a/b,
 * `\cdot` → *, üst simge → ^n, koşul ayracı virgül, küçük harf.
 */
export function mathNormalize(expression: string): string {
  return denseNormalize(mathNormalizeLoose(expression));
}

/** LaTeX Yunan harfi komutları (`\Delta` = `Δ`): "\frac{\Delta x}{\Delta t}" ile "Δx / Δt" aynı anahtara insin. */
const LATEX_GREEK: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "θ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "π",
  rho: "ρ",
  varrho: "ρ",
  sigma: "σ",
  varsigma: "σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
};

/** Ayraç dışındaki (en üst düzeydeki) içerik: "(a+b)/c" → "/". */
function topLevel(text: string): string {
  let depth = 0;
  let out = "";
  for (const char of text) {
    if (char === "(" || char === "{" || char === "[") depth += 1;
    else if (char === ")" || char === "}" || char === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += char;
  }
  return out;
}

/** Kesrin payı yalnız en üst düzeyde toplama/çıkarma taşıyorsa ayraca alınır; paydası her işleçte. */
function fracPart(part: string, denominator: boolean): string {
  const top = topLevel(part).trim();
  const needs = denominator ? /[+\-−*/·×]|\\(?:cdot|times|div)\b/.test(top) : /.[+\-−]/.test(top);
  return needs ? `(${part})` : part;
}

/**
 * LaTeX'in yapısal komutları düz yazıma iner (1 Aralık 2026): `\frac{F}{A}` = `F/A`, `\frac{a+b}{c}` = `(a+b)/c`,
 * `\sqrt{x}` = `√(x)`, `x^{n+1}` = `x^(n+1)`, Yunan komutları Unicode harf, boşluk komutları boşluk. İç içe yapı en içten
 * dışa doğru çözülür.
 */
function expandLatex(text: string): string {
  let out = text
    .replace(/\\[dt]frac(?![A-Za-z])/g, "\\frac")
    .replace(/\\(?:q?quad)(?![A-Za-z])|\\[,;:! ]/g, " ")
    .replace(/\\(?:left|right)(?![A-Za-z])/g, "")
    .replace(/\\div(?![A-Za-z])/g, "/")
    .replace(/\\approx(?![A-Za-z])/g, "≈")
    .replace(/\\propto(?![A-Za-z])/g, "∝")
    .replace(/\\ast(?![A-Za-z])/g, "*")
    .replace(/\\%/g, "%")
    .replace(/\\([A-Za-z]+)(?![A-Za-z])/g, (whole, name: string) => LATEX_GREEK[name] ?? whole);
  for (let round = 0; round < 8; round += 1) {
    const before = out;
    out = out
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_match, num: string, den: string) => `${fracPart(num, false)}/${fracPart(den, true)}`)
      .replace(/\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g, "√[$1]($2)")
      .replace(/\\sqrt\{([^{}]*)\}/g, "√($1)")
      .replace(/\\(?:mathrm|text|textrm|textbf|mathbf|mathit|boldsymbol|operatorname|vec|bar|hat|overline)\{([^{}]*)\}/g, "$1")
      .replace(/\^\{([^{}]*)\}/g, (_match, power: string) => (/^[\p{L}\p{N}]+$/u.test(power) ? `^${power}` : `^(${power})`))
      .replace(/_\{([^{}]*)\}/g, "$1");
    if (out === before) break;
  }
  return out.replace(/[{}]/g, "");
}

/** Karşılaştırma işleçleri (anahtarın sol ve sağ yanını ayıran). */
const COMPARISON_TOKEN = /^(?:!=|<=|>=|=|<|>|~|∝)$/;
/** Sağ ve sol yanın içindeki işleçler. */
const OPERATOR_TOKEN = /^[+\-*/^]$/;
/**
 * Bağıntıyı çevreleyen cümlenin bağlaçları (genel Türkçe, ders bağımsız; `foldTr` biçiminde): bağıntı bunlarda biter
 * ("P = F / A ile hesaplanır" → "P = F / A").
 */
const PROSE_STOP = new Set([
  "ve",
  "veya",
  "ile",
  "ise",
  "ya",
  "da",
  "de",
  "ki",
  "mi",
  "bu",
  "su",
  "en",
  "ne",
  "icin",
  "gibi",
  "olur",
  "olarak",
  "yani",
  "ama",
  "fakat",
  "cunku",
  "ancak",
  "iken",
]);
/** Matematik işlevleri: harf sayısı uzun olsa da bağıntının parçasıdır. */
const MATH_FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "tg",
  "cot",
  "cotg",
  "sec",
  "csc",
  "log",
  "ln",
  "exp",
  "lim",
  "max",
  "min",
  "mod",
  "sqrt",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
]);

const NUMBER_TOKEN = /^-?\d+(?:\.\d+)?$/;

/** Bağıntının parçası olabilecek simge: rakam, ayraç, Yunan harfi, en çok iki harf ya da matematik işlevi. */
function mathToken(token: string): boolean {
  if (PROSE_STOP.has(token)) return false;
  if (/[\d()[\]|√∛∜%!]/u.test(token)) return true;
  if (/[Ͱ-Ͽ]/u.test(token)) return true;
  const letters = token.replace(/[^\p{L}]/gu, "");
  return letters.length <= 2 || MATH_FUNCTIONS.has(letters);
}

/** Sayının ardındaki birim sözcüğü ("1 atm", "2 mol"): sayıyla birlikte değerin parçası. */
function unitAfterNumber(previous: string, token: string): boolean {
  return NUMBER_TOKEN.test(previous) && /^\p{L}{1,8}$/u.test(token) && !PROSE_STOP.has(token);
}

/** Bağıntının sonundaki ayrık birim notu ("v = Δx / Δt (m/s)"): anahtara girmez. */
const UNIT_NOTE = /^\((?:\p{L}+(?:\s*[/^]\s*[\p{L}\p{N}]+)*)\)$/u;

/** Gereksiz çarpı ve tek simgeyi saran ayraç düşer: `√(x)` = `√x`, `2*π*r` = `2πr`. */
function tidyKey(key: string): string {
  let out = key.replace(/\*(?=[\p{L}√(])/gu, "");
  let previous = "";
  while (out !== previous) {
    previous = out;
    out = out.replace(/(?<![\p{L}\p{N}_)\]])\((\p{L}\p{N}*|\p{N}+(?:\.\p{N}+)?)\)/gu, "$1");
  }
  return out;
}

/** Bir formül satırının çekirdek bağıntısı: anahtar ve sağ yanın yalnız sayı (veri ya da koşul) olup olmadığı. */
export type FormulaRelation = { key: string; value: boolean };

/** Satırın çekirdek bağıntıları ve bağıntıların dışında kalan düz sözcükleri (`foldTr` biçiminde, en az 4 harf). */
export type FormulaCore = { relations: FormulaRelation[]; prose: string[] };

function prepareFormula(raw: string): string {
  return (
    expandLatex(raw)
      // LaTeX alt simge düz yazılır (`x_{k}` = `x_k` = `xₖ`).
      .replace(/_([\p{L}\p{N}])/gu, "$1")
      // Harfli üst simge (`xⁿ`) NFKC'de düz harfe iner ve üs olduğu kaybolurdu: `^n` yazılır.
      .replace(/[ⁱⁿᵃ-ᵡʰ-ʸ]/gu, (char) => `^${char.normalize("NFKC")}`)
      // Artış işareti (∆, U+2206) Yunan deltasıdır.
      .replace(/∆/g, "Δ")
      // Kesme işaretli Türkçe ek bağıntıya girmez ("F/A'dır" = "F/A"); türev işareti (`f'(x)`) kalır.
      .replace(/['’]\p{L}+/gu, "")
  );
}

function tokensOf(loose: string): string[] {
  return loose
    .replace(/(!=|<=|>=|=|<|>|~|∝)/g, " $1 ")
    .replace(/([+*/^]|-)/g, " $1 ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Cümle sonu taşıyan sözcük ("artar." "hesaplanır;"); ondalık sayı değil. */
const endsSentence = (token: string) => /[.;:!?]$/.test(token) && !NUMBER_TOKEN.test(token);

/**
 * Satırın çekirdek bağıntıları (1 Aralık 2026, sınav sabahı kâğıdı tekilleştirmesi; ders bağımsız, modelsiz). Aynı formül
 * çevreleyen cümleden, boşluktan, noktalamadan, büyük harften ve yazım biçiminden (LaTeX `\frac{F}{A}` / düz `F/A`, `×` /
 * `·` / `*`, Unicode alt/üst simge / `_` / `^`) bağımsız aynı anahtara iner:
 *   - Sol yan karşılaştırma işlecinden geriye, işleçle bağlı simgeler ve kısa simgeler ("P V") boyunca; düz sözcükte biter
 *     ("Basınç P = …" → "p").
 *   - Sağ yan ileriye, işleçle bağlı simgeler, kısa simgeler, sayının birimi ve bir sonraki işlecin önündeki sözcük
 *     ("toplam yol / hız") boyunca; bağlaçta ("ile", "ve") ya da cümle sonunda biter. Sondaki ayrık birim notu ("(m/s)")
 *     anahtara girmez.
 *   - Bir satırda birden çok bağıntı ayrı anahtar olur ("A = πr² ve Ç = 2πr"); zincir ("F = m·a = 10 N") tek anahtardır.
 * Bağıntının dışındaki düz sözcükler (`prose`) çağırana kalır: iki satır aynı bağıntıyı taşısa da ayrı bir çıkarım
 * yazıyorsa ayrı kalsın.
 */
export function formulaCore(expression: string): FormulaCore {
  const relations: FormulaRelation[] = [];
  const prose: string[] = [];
  // Uzun tire (" — ") açıklamayı ayırır; eksi işareti değildir.
  for (const raw of expression.split(/;|\n|\s—\s/)) {
    const tokens = tokensOf(mathNormalizeLoose(prepareFormula(raw)));
    const used = new Array<boolean>(tokens.length).fill(false);
    let resume = 0;
    for (let at = 0; at < tokens.length; at += 1) {
      if (at < resume || !COMPARISON_TOKEN.test(tokens[at]!)) continue;
      // Sol yan.
      let start = at - 1;
      const head = tokens[start];
      if (!head || start < resume || COMPARISON_TOKEN.test(head) || OPERATOR_TOKEN.test(head) || PROSE_STOP.has(head) || endsSentence(head)) continue;
      while (start - 1 >= resume) {
        const previous = tokens[start - 1]!;
        const current = tokens[start]!;
        if (COMPARISON_TOKEN.test(previous) || endsSentence(previous) || /,$/.test(previous)) break;
        if (OPERATOR_TOKEN.test(previous) || OPERATOR_TOKEN.test(current)) {
          start -= 1;
          continue;
        }
        if (PROSE_STOP.has(previous) || NUMBER_TOKEN.test(previous) || !mathToken(previous)) break;
        start -= 1;
      }
      // Sağ yan.
      const first = tokens[at + 1];
      if (!first || PROSE_STOP.has(first) || COMPARISON_TOKEN.test(first)) continue;
      let end = at + 1;
      while (end + 1 < tokens.length) {
        const current = tokens[end]!;
        const next = tokens[end + 1]!;
        if (endsSentence(current) && !OPERATOR_TOKEN.test(next)) break;
        if (OPERATOR_TOKEN.test(current) || COMPARISON_TOKEN.test(current) || OPERATOR_TOKEN.test(next) || COMPARISON_TOKEN.test(next)) {
          end += 1;
          continue;
        }
        if (PROSE_STOP.has(next)) break;
        if (mathToken(next) || unitAfterNumber(current, next)) {
          end += 1;
          continue;
        }
        // Bir sonraki işlecin önündeki sözcük o işlecin işlenenidir ("toplam yol / hız").
        if (end + 2 < tokens.length && OPERATOR_TOKEN.test(tokens[end + 2]!)) {
          end += 1;
          continue;
        }
        break;
      }
      while (end > at && (OPERATOR_TOKEN.test(tokens[end]!) || COMPARISON_TOKEN.test(tokens[end]!))) end -= 1;
      if (end <= at) continue;
      // Sondaki ayrık birim notu.
      // Not cümlenin sonundaysa ardındaki noktalama ("(mol/L).") nota dahil değildir.
      if (/\)[.,;:!?]*$/.test(tokens[end]!)) {
        let depth = 0;
        for (let open = end; open > at + 1; open -= 1) {
          const token = tokens[open]!;
          depth += (token.match(/\)/g) ?? []).length - (token.match(/\(/g) ?? []).length;
          if (depth <= 0 && token.startsWith("(")) {
            const before = tokens[open - 1]!;
            const note = tokens.slice(open, end + 1).join(" ").replace(/[.,;:!?]+$/, "");
            if (!OPERATOR_TOKEN.test(before) && !COMPARISON_TOKEN.test(before) && UNIT_NOTE.test(note)) {
              end = open - 1;
            }
            break;
          }
        }
      }
      const key = tidyKey(denseNormalize(tokens.slice(start, end + 1).join(" ")));
      const rightSide = tidyKey(denseNormalize(tokens.slice(at + 1, end + 1).join(" ")));
      for (let index = start; index <= end; index += 1) used[index] = true;
      resume = end + 1;
      if (key && !relations.some((relation) => relation.key === key)) {
        relations.push({ key, value: NUMBER_TOKEN.test(rightSide) });
      }
    }
    tokens.forEach((token, index) => {
      if (used[index]) return;
      const word = token.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (word.length >= 4 && /^\p{L}+$/u.test(word) && !PROSE_STOP.has(word)) prose.push(word);
    });
  }
  return { relations, prose };
}

/**
 * Bir formül satırının bağıntı anahtarları (6 Kasım 2026, sınav sabahı kâğıdı; 1 Aralık 2026'dan beri `formulaCore`).
 * Satır `;` ile ayrılmış birden çok bağıntı taşıyabilir; her biri ayrı anahtar olur. Bağıntıyı çevreleyen düz metin
 * ("şu durumda N = … ile hesaplanır") anahtara girmez. LaTeX alt simgesi (`x_{k}`, `x_k`) Unicode alt simgeyle (`xₖ`),
 * `\frac{a}{b}` düz `a/b` ile aynı anahtara iner. Karşılaştırma işleci taşımayan parça anahtar vermez.
 */
export function formulaRelationKeys(expression: string): string[] {
  return formulaCore(expression).relations.map((relation) => relation.key);
}
