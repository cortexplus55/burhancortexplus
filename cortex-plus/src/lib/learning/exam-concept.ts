import { formulaRelationKeys } from "@/lib/text/math-normalize";

/**
 * Yazılı denemede kavram tekrarı (29 Kasım 2026, canlı P1). 5 konulu, 10 soruluk denemede konu başına 2 soru planlandığı
 * hâlde 2.–5. sorunun dördü de aynı fonksiyonun aynı sabitini soruyordu: konular aynı sayfayı paylaşıyor, paralel yazılan
 * konular birbirinin sorusunu görmüyordu; mevcut tekrar ölçüsü (aynı kök, aynı cevap, aynı ara sonuç) farklı kökle sorulan
 * aynı kavramı yakalamıyordu.
 *
 * Kural (ürün sahibinin): aynı kavram ya da formül bir denemede en çok bir kez sorulur. Modelsiz ve ders bağımsız; iki
 * ölçü, yalnız soru kökünden:
 *   1. Aynı bağıntı: kökte geçen eşitlik/eşitsizlik aynı (`formulaRelationKeys`, yazım farkı yok sayılır).
 *   2. Aynı indisli sembol: kökte alt simgeli/indisli büyüklük (büyük harf + rakam: "X0", "X₀", "X_1", "Ab2") aynı. İndis,
 *      notun kendi tanımladığı bir sabitin adıdır; iki soru aynı sabiti soruyorsa aynı kavramı soruyor.
 * Kod soru yazmaz: yalnız ikinciyi kabul etmez; yerini bir sonraki dalga başka kavramla doldurur.
 */

const SUBSCRIPT_DIGITS: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
};

/**
 * Kökteki indisli semboller ("C0", "I₀", "P_1", "Ab2" → "c0", "i0", "p1", "ab2"). Sembol bir sözcüğün parçası olmamalı
 * (öncesinde ve sonrasında harf/rakam yok); büyük harfle başlar, en çok bir küçük harf, ardından tek ya da iki haneli indis.
 */
export function indexedSymbols(text: string): Set<string> {
  const out = new Set<string>();
  const normalized = text.replace(/[₀-₉]/g, (char) => SUBSCRIPT_DIGITS[char] ?? char);
  const pattern = /(?<![\p{L}\p{N}])([A-ZÇĞİÖŞÜ][a-zçğıöşü]?)(?:_\{?(\d{1,2})\}?|(\d{1,2}))(?![\p{L}\p{N}])/gu;
  for (const match of normalized.matchAll(pattern)) {
    const index = match[2] ?? match[3] ?? "";
    out.add(`${match[1]!.toLocaleLowerCase("tr")}${index}`);
  }
  return out;
}

/**
 * Kökün içindeki bağıntı parçası ("… F = m · a bağıntısında …" → "F = m · a"): sol yan bir sembol, sağ yan işleçlerle
 * bağlı sembol/sayı dizisi; ilk düz sözcükte biter. Soru cümlesinin sözcükleri bağıntıya karışmasın.
 */
const RELATION_SPAN =
  /[\p{L}\p{N}_₀-₉()]{1,12}\s*(?:=|≤|≥|<|>)\s*[\p{L}\p{N}_₀-₉().^²³]{1,12}(?:\s*[+\-−×·*/^]\s*[\p{L}\p{N}_₀-₉().^²³]{1,12})*/gu;

/** Kökteki bağıntılar (eşitlik/eşitsizlik), yazımdan bağımsız. */
export function stemFormulas(text: string): Set<string> {
  // Sağ yanı yalnız sayı olan bağıntı ("x = 5") veridir, formül değildir: sayılmaz.
  const spans = [...text.matchAll(RELATION_SPAN)].map((match) => match[0]).filter((span) => /(?:=|≤|≥|<|>)\s*\S*\p{L}/u.test(span));
  return new Set(spans.flatMap((span) => formulaRelationKeys(span)));
}

function overlaps(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  for (const item of left) if (right.has(item)) return true;
  return false;
}

/** İki deneme sorusu aynı kavramı/formülü mü soruyor (yalnız kökler). */
export function sameExamConcept(left: string, right: string): boolean {
  if (overlaps(stemFormulas(left), stemFormulas(right))) return true;
  return overlaps(indexedSymbols(left), indexedSymbols(right));
}
