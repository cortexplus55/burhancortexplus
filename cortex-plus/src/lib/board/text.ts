import { academicPlainText } from "@/lib/learning/academic-text";
import { BOARD_SAY_MAX, BOARD_WRITE_MAX } from "@/lib/board/script";

/**
 * Tahtaya yazılan ve altyazıda görünen metnin tek süzgeci (11 Aralık 2026).
 *
 * Akademik metin hattından geçer (`academicPlainText`: öğrenci süzgeci, değişken adları, formül → okunur Unicode:
 * `x^2` → `x²`, `v_0` → `v₀`, `\frac{a}{b}` → `a/b`). Ardından ekranda ham işaret kalmasın diye son bir temizlik:
 * `$`, ters bölü, kalan `_` ve `^`, Markdown vurgu işaretleri (`**`, `==`, `__`) düşer. Tahtada formül ayrı adımdır
 * (`formula`, KaTeX ile çizilir); yazı adımına sızan formül okunur hâle gelir.
 *
 * Süslü ayraç: yalnız LaTeX GRUP ayracı silinir (bir komutun, `^` ya da `_`'nin hemen ardındaki `{…}`: `\textbf{a}` →
 * `a`, `x^{2}` → `x2`). Kümenin ayracı yazının kendisidir ve kalır: `A = {1, 2, 3}`, `\{x\}` → `{x}`.
 */
const OPEN = "\uE000";
const CLOSE = "\uE001";

export function boardText(raw: string, topicHint = ""): string {
  const plain = academicPlainText(String(raw ?? ""), topicHint);
  return plain
    .replace(/\\\{/g, OPEN)
    .replace(/\\\}/g, CLOSE)
    .replace(/\*\*|==|__/g, "")
    .replace(/\$/g, "")
    .replace(/\\[a-zA-Z]+\s*((?:\{[^{}]*\}\s*)*)/g, (_match, groups: string) => groups.replace(/[{}]/g, ""))
    .replace(/([_^])\{([^{}]*)\}/g, "$1$2")
    .replace(/\\/g, "")
    .replace(/(\S)_(\S)/g, "$1 $2")
    .replace(/[_^]/g, "")
    .replace(new RegExp(OPEN, "g"), "{")
    .replace(new RegExp(CLOSE, "g"), "}")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

/** Tahtaya yazılacak kısa satır: uzun cümle kesilmez, sona doğru en yakın sözcük sınırında biter. */
export function boardWriteText(raw: string, max = BOARD_WRITE_MAX): string {
  const text = boardText(raw);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "")}…`;
}

/** Altyazı ve seslendirme metni. */
export function boardSayText(raw: string): string {
  const text = boardText(raw);
  if (text.length <= BOARD_SAY_MAX) return text;
  const cut = text.slice(0, BOARD_SAY_MAX);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > BOARD_SAY_MAX * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).trim()}…`;
}

/** Ekranda ham işaret kaldı mı (bekçi ve doğrulayıcı). */
export function hasRawMarkup(text: string): boolean {
  return /[$\\^_]|\*\*|==/.test(text);
}

/** Karşılaştırma anahtarı: büyük/küçük harf, noktalama ve boşluk farkı yok sayılır. */
export function boardCompareKey(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
