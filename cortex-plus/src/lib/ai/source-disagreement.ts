// K087. Yalnız sunucunun öğrenci için bulduğu sayfalardaki tek değerli,
// aynı başlıklı ve aynı birimli iki satırı karşılaştır. Matematiksel
// eşdeğerlik, birim dönüşümü veya hangi kaynağın doğru olduğu çıkarılmaz.
type Page = { documentId?: string; documentName: string; pageNumber: number | null; content: string };
const key = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}]+/gu, " ").trim();
const measurement = /^([\p{L}][\p{L} ]{3,64}?)\s*(?:[:=]\s*| +)(%?[-−+]?\d{1,6}(?:[,.]\d{1,4})?)\s*(%|°[CF]|cm|mm|km|m|kg|mg|g|s|sn|dk|saat|dakika|gün|hafta|ay|yıl|km\/sa|m\/s|kPa|Pa|puan|kişi|oy)?(?:['’]?(?:dir|dır|dur|dür|tir|tır|tur|tür))?[.!]?$/iu;

export function sourceDisagreement<T extends Page>(question: string, pages: readonly T[]) {
  if (pages.length < 2) return null;
  const query = " " + key(question) + " ";
  const found = new Map<string, { page: T; value: string; amount: number }>();
  for (const page of pages) {
    if (!page.documentId || !page.pageNumber || !Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1) continue;
    for (const part of page.content.slice(0, 80000).split(/\n|(?<=[.!?])\s+/u)) {
      if (part.length > 120) continue;
      const match = measurement.exec(part.trim().replace(/[ \t]+/gu, " "));
      if (!match) continue;
      const label = key(match[1]);
      if (!label.includes(" ") || !query.includes(" " + label + " ")) continue;
      const literal = match[2];
      if (literal.startsWith("%") && match[3]) continue;
      const unit = literal.startsWith("%") ? "%" : match[3] ?? "";
      const amount = Number(literal.replace("%", "").replace("−", "-").replace(",", "."));
      const field = label + "|" + unit;
      const current = { page, value: literal + (match[3] ? " " + match[3] : ""), amount };
      const prior = found.get(field);
      if (!prior) found.set(field, current);
      else if (prior.page.documentId !== page.documentId && prior.amount !== amount) {
        return { first: prior, second: current };
      }
    }
  }
  return null;
}

export const CONFLICT_NOTICE = "İki kaynakta farklı değerler var. Bu notlara dayanarak hangisinin doğru olduğunu söyleyemem.";
