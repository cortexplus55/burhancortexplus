type SourcePage = { page: number; text: string };

/** İlk derste yalnızca belgedeki ilk okunabilir sayfalardan bir kesit.
 * Girdi sayfa sırasındadır. Boş sayfalar ve aralık seçimi numaraları kaydırmaz. */
export function pdfIntroPages(source: SourcePage[]) {
  const pages: SourcePage[] = [];
  let remaining = 12_000;
  let partial = false;
  for (const row of source) {
    if (!Number.isSafeInteger(row.page) || row.page < 1 || !row.text.trim()) continue;
    if (pages.length === 5) break;
    if (row.text.length > remaining) {
      if (!pages.length) {
        const text = row.text.trim().slice(0, remaining).replace(/[\ud800-\udbff]$/, "");
        pages.push({ page: row.page, text });
        partial = true;
      }
      break;
    }
    pages.push(row);
    remaining -= row.text.length;
  }
  if (!pages.length) return null;
  const labels = pages.map(row => "s." + row.page).join(", ");
  const note = partial
    ? "Bu derste yalnızca bir sayfanın başlangıcını kullanıyoruz (" + labels + ")."
    : "Bu derste PDF’nin yalnızca seçili bölümünü kullanıyoruz (" + labels + ").";
  return { pages, note };
}
