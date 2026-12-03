import { SUB_SCRIPTS, SYMBOLS, mapScript, texToUnicodeParts, type UnicodeMathPart } from "@/lib/text/unicode-math";

/**
 * Çizilemeyen formülün okunur yedeği (1 Aralık 2026, ortak simge katmanı).
 *
 * KaTeX bir formülü çizemeyince (eksik ayraç, bilinmeyen komut) eskiden kaynağı kırmızı ham metin olarak basıyordu
 * (`\frac{a`, `P_{atm`); KaTeX yüklenmeden önceki yedek de kaçışlı ham TeX'ti. Öğrenci ekranda ters bölü ve alt
 * çizgi görüyordu. Bu modül formülü okunur metne çevirir: önce yazı tipinden bağımsız Unicode (`F₁`, `x²`, `√(a)`),
 * olmazsa hoşgörülü bir çözümleyiciyle `<sub>`/`<sup>`; komut adları ve süslü ayraçlar hiçbir durumda kalmaz.
 */

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function partsSafe(tex: string): UnicodeMathPart[] | null {
  try {
    return texToUnicodeParts(tex);
  } catch {
    return null;
  }
}

function partsHtml(parts: readonly UnicodeMathPart[]): string {
  return parts
    .map((part) => {
      if (part.kind === "base") return escape(part.text);
      const mapped = mapScript(part.text, part.kind === "sup" ? undefined : SUB_SCRIPTS);
      if (mapped !== null) return escape(mapped);
      const tag = part.kind === "sup" ? "sup" : "sub";
      return `<${tag}>${escape(part.text)}</${tag}>`;
    })
    .join("");
}

const WRAPPERS = new Set([
  "text", "textrm", "textbf", "textit", "mathrm", "mathbf", "mathit", "mathsf", "mathcal", "mathbb", "operatorname",
  "boldsymbol", "bm", "vec", "hat", "bar", "overline", "underline", "overrightarrow", "dot", "ddot", "tilde", "widehat",
  "mathring", "displaystyle", "textstyle",
]);
const SIZERS = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "bigl", "bigr", "Bigl", "Bigr", "middle"]);
const FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lg", "exp", "lim", "max", "min", "det",
  "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh",
]);
const EXTRA_SYMBOLS: Record<string, string> = {
  sum: "∑", prod: "∏", int: "∫", iint: "∬", oint: "∮", partial: "∂", nabla: "∇", forall: "∀", exists: "∃", neg: "¬",
  land: "∧", lor: "∨", propto: "∝", sim: "∼", simeq: "≃", cong: "≅", perp: "⊥", parallel: "∥", angle: "∠",
  therefore: "∴", because: "∵", ell: "ℓ", hbar: "ℏ", star: "⋆", ast: "∗", bullet: "•", subseteq: "⊆", supset: "⊃",
  supseteq: "⊇", ni: "∋", varnothing: "∅", Leftarrow: "⇐", leftarrow: "←", gets: "←", longrightarrow: "⟶",
  implies: "⟹", iff: "⟺", mapsto: "↦", uparrow: "↑", downarrow: "↓", rightleftharpoons: "⇌", cdotp: "·",
  zeta: "ζ", eta: "η", iota: "ι", kappa: "κ", nu: "ν", xi: "ξ", tau: "τ", upsilon: "υ", chi: "χ", psi: "ψ",
  vartheta: "ϑ", varpi: "ϖ", varrho: "ϱ", varsigma: "ς", Gamma: "Γ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", prime: "′", triangle: "△", square: "□",
};

/** Hoşgörülü çözümleyici: eksik ayraç ve bilinmeyen komutta da durmaz; çıktı HTML (kaçışlı). */
class Lenient {
  private pos = 0;
  constructor(private readonly src: string) {}

  sequence(until: string | null): string {
    let out = "";
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos]!;
      if (until !== null && ch === until) {
        this.pos += 1;
        return out;
      }
      if (ch === "}") {
        this.pos += 1;
        continue;
      }
      if (ch === "{") {
        this.pos += 1;
        out += this.sequence("}");
        continue;
      }
      if (ch === "\\") {
        out += this.command();
        continue;
      }
      if (ch === "^" || ch === "_") {
        this.pos += 1;
        const arg = this.argument();
        if (arg) out += ch === "^" ? `<sup>${arg}</sup>` : `<sub>${arg}</sub>`;
        continue;
      }
      this.pos += 1;
      if (ch === "&" || ch === "~") out += " ";
      else if (ch === "$") continue;
      else if (ch === "-") out += "−";
      else out += escape(ch);
    }
    return out;
  }

  private argument(): string {
    while (this.src[this.pos] === " ") this.pos += 1;
    const ch = this.src[this.pos];
    if (ch === undefined) return "";
    if (ch === "{") {
      this.pos += 1;
      return this.sequence("}");
    }
    if (ch === "\\") return this.command();
    this.pos += 1;
    return escape(ch === "-" ? "−" : ch);
  }

  private command(): string {
    this.pos += 1;
    const name = /^[A-Za-z]+/.exec(this.src.slice(this.pos))?.[0];
    if (!name) {
      const ch = this.src[this.pos];
      if (ch === undefined) return "";
      this.pos += 1;
      if ("{}%$&#_|".includes(ch)) return escape(ch);
      return " ";
    }
    this.pos += name.length;
    if (name === "quad" || name === "qquad") return " ";
    if (SIZERS.has(name)) {
      while (this.src[this.pos] === " ") this.pos += 1;
      const next = this.src[this.pos];
      if (next === "\\") return this.command();
      if (next === undefined) return "";
      this.pos += 1;
      return next === "." ? "" : escape(next);
    }
    if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
      const top = this.argument();
      const bottom = this.argument();
      return `${this.wrap(top)}/${this.wrap(bottom)}`;
    }
    if (name === "sqrt") {
      let index = "";
      if (this.src[this.pos] === "[") {
        this.pos += 1;
        index = this.sequence("]");
      }
      const body = this.argument();
      return `${index ? `<sup>${index}</sup>` : ""}√${this.wrap(body)}`;
    }
    if (name === "binom") {
      const top = this.argument();
      const bottom = this.argument();
      return `C(${top}, ${bottom})`;
    }
    if (name === "ce" || name === "pu") {
      return this.argument().replace(/([A-Za-z)\]])(\d+)/g, "$1<sub>$2</sub>");
    }
    if (WRAPPERS.has(name)) return this.argument();
    if (FUNCTIONS.has(name)) return `${name} `;
    const symbol = SYMBOLS[name] ?? EXTRA_SYMBOLS[name];
    if (symbol !== undefined) return escape(symbol);
    // Bilinmeyen komut: adı düşer, ardından gelen grup içerik olarak okunur.
    return "";
  }

  /** Tek karakterden uzun pay/payda ya da kök içi ayraç alır: (a+b)/c. */
  private wrap(html: string): string {
    const plain = html.replace(/<[^>]+>/g, "");
    if (plain.length <= 1 || /^\(.*\)$/.test(plain) || /^\d+(?:[.,]\d+)?$/.test(plain)) return html;
    return `(${html})`;
  }
}

/** Formülün okunur HTML'i (KaTeX çizemeyince ya da yüklenmeden önce). Ters bölü, `_`, `^`, `{}` içermez. */
export function texToReadableHtml(tex: string, display = false): string {
  const parts = partsSafe(tex);
  const body = parts ? partsHtml(parts) : new Lenient(tex).sequence(null);
  return `<span class="cp-math-fallback${display ? " cp-math-fallback--display" : ""}">${body}</span>`;
}

/** Formülün tek satır düz metni (ekran okuyucu, `data-label`, kopya). Eşlenemeyen simge ayraç içinde. */
export function texToReadableText(tex: string): string {
  const parts = partsSafe(tex);
  const html = parts ? partsHtml(parts) : new Lenient(tex).sequence(null);
  return html
    .replace(/<(sub|sup)>([\s\S]*?)<\/\1>/g, (_all, tag: string, inner: string) => {
      const plain = inner.replace(/<[^>]+>/g, "");
      return mapScript(plain, tag === "sup" ? undefined : SUB_SCRIPTS) ?? `(${plain})`;
    })
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}
