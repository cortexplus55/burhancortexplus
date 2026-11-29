/**
 * Kaynaktaki cebirsel ifade korunur (29 Kasım 2026, canlı denetim).
 *
 * Canlı derste notun "<sayı><harf>+<sayı>" biçimli genel terim ifadesi öğrenciye "<sayı>%" olarak çıktı. Kodun hiçbir
 * gösterim ya da temizlik dönüştürücüsü bunu üretmiyor (43 metin işlevi tek tek denendi); bozulma yazan modelden
 * geliyor. Yazar ve denetçi kuralı `SOURCE_NUMBER_PRIORITY`de okur; bu modül yayımdan önce modelsiz son kapıdır:
 *
 *   derste "N%" ya da "%N" var  ∧  kaynakta N için yüzde YOK  ∧  kaynakta N ile başlayan TEK cebirsel ifade var
 *     → derste o ifadenin kaynaktaki yazımı konur.
 *
 * Başka hiçbir durumda metne dokunmaz (kaynakta gerçekten yüzde olan değer, iki farklı ifade, ifadesiz kaynak).
 * Ders bağımsız: yalnız sayı, harf ve işlem biçimine bakar. Saf modül.
 */

/** "<sayı><harf> <+|-|−> <sayı>" (aradaki boşluk serbest); harf Türkçe küçük ya da büyük. */
const EXPRESSION = /(?<![\p{L}\p{N}.,])(\d+)\s*(\p{L})\s*([+\-−])\s*(\d+)(?![\p{L}\p{N}])/gu;

/** Kaynaktaki ifadeler: baştaki sayı → ifadenin kaynaktaki yazımları. */
export function sourceAlgebraicExpressions(source: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const match of source.matchAll(EXPRESSION)) {
    const lead = match[1]!;
    const set = out.get(lead) ?? new Set<string>();
    set.add(match[0]!.replace(/\s+/g, ""));
    out.set(lead, set);
  }
  return out;
}

function sourceHasPercent(source: string, lead: string): boolean {
  const n = lead.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:%\\s*${n}(?![\\d])|(?<![\\d.,])${n}\\s*%|yüzde\\s+${n}(?![\\d]))`, "iu").test(source);
}

/** Tek bir metinde "N%" / "%N" bozulmasını kaynağın ifadesine çevirir. */
export function restoreSourceExpressions(text: string, source: string): string {
  if (!text || !text.includes("%")) return text;
  const expressions = sourceAlgebraicExpressions(source);
  if (!expressions.size) return text;
  const fix = (match: string, lead: string) => {
    const options = expressions.get(lead);
    if (!options || options.size !== 1 || sourceHasPercent(source, lead)) return match;
    return [...options][0]!;
  };
  return text
    .replace(/(?<![\p{L}\p{N}.,])(\d+)\s*%(?![\p{L}\p{N}])/gu, (match, lead: string) => fix(match, lead))
    .replace(/(?<![\p{L}\p{N}])%\s*(\d+)(?![\p{L}\p{N}.,])/gu, (match, lead: string) => fix(match, lead));
}

/** Nesnenin bütün metin alanlarında (ders ekranları, bloklar, kapanış) aynı onarım. Değişmezse aynı nesne döner. */
export function restoreSourceExpressionsDeep<T>(value: T, source: string): T {
  if (!source || !EXPRESSION.test(source)) return value;
  EXPRESSION.lastIndex = 0;
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return restoreSourceExpressions(node, source);
    if (Array.isArray(node)) {
      let changed = false;
      const next = node.map((item) => {
        const out = walk(item);
        if (out !== item) changed = true;
        return out;
      });
      return changed ? next : node;
    }
    if (node && typeof node === "object") {
      let changed = false;
      const next: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(node as Record<string, unknown>)) {
        const out = walk(item);
        if (out !== item) changed = true;
        next[key] = out;
      }
      return changed ? next : node;
    }
    return node;
  };
  return walk(value) as T;
}
