export type PageRow = { page_number: number; clean_text: string | null; text_content: string | null };
type FormulaDifference = { left: string; previous: string; current: string; right: string };
export type PageDelta = { formula?: FormulaDifference; number: number; state: "changed" | "added" | "removed" | "unknown" };
export type Revision = {
  identical: boolean;
  same: number;
  pages: PageDelta[];
  topics: { title: string; pages: number[]; outputs: string[] }[];
  citations: { page: number; label: string }[];
  partial: boolean;
};

function pageMap(rows: PageRow[]) {
  return new Map(rows.map(row => [row.page_number, (row.text_content?.trim() || row.clean_text?.trim() || "")
    .normalize("NFC").replace(/\r\n?/g, "\n")]));
}

// Compare a standalone equation only. Avoid excerpts of prose or neighboring
// lines. If alignment or the changed sign is ambiguous, keep page links only.
function formulaDifference(previous: string, current: string): FormulaDifference | undefined {
  const oldLines = previous.split("\n");
  const newLines = current.split("\n");
  if (oldLines.length !== newLines.length) return;
  const operators = /^[+−×÷*/-]$/u;
  const formula = /^[\p{L}\p{N}.,()+−×÷*/^=²³₀-₉-]+$/u;
  let found: FormulaDifference | undefined;
  for (let i=0; i<oldLines.length; i++) {
    if (oldLines[i] === newLines[i]) continue;
    const a = oldLines[i].replace(/\s+/gu,"");
    const b = newLines[i].replace(/\s+/gu,"");
    if (a === b) continue;
    if (found || a.length > 80 || a.length !== b.length || !formula.test(a) || !formula.test(b)
      || !/^[^=]+=[^=]+$/.test(a) || /\p{L}{5}/u.test(a)) return;
    let pos = 0;
    while (a[pos] === b[pos]) pos++;
    if (!operators.test(a[pos]) || !operators.test(b[pos]) || a.slice(pos+1) !== b.slice(pos+1)
      || a[pos].replace("−","-") === b[pos].replace("−","-")) return;
    found = {left:a.slice(0,pos), previous:a[pos], current:b[pos], right:a.slice(pos+1)};
  }
  return found;
}

/** Compare source text at the original page numbers. Never treat blank/OCR gaps as an unchanged page. */
export function pageChanges(oldRows: PageRow[], newRows: PageRow[], oldCount: number | null, newCount: number | null) {
  const before = pageMap(oldRows);
  const after = pageMap(newRows);
  const max = Math.max(oldCount ?? 0, newCount ?? 0, ...before.keys(), ...after.keys());
  const pages: PageDelta[] = [];
  let same = 0;
  // Tek bir sayfa eklenmişse ortak başlangıç ve sonun aynı sırada
  // eşleşmesi gerekir. Yinelenen sayfa birden çok konuma uyabilir.
  const complete = (map: Map<number, string>, count: number, rows: PageRow[]) =>
    count <= 1000 && map.size === count && rows.length === count &&
    [...map].every(([n, text]) => Number.isSafeInteger(n) && n > 0 && n <= count && !!text);
  const aligned = Boolean(oldCount && newCount && complete(before, oldCount, oldRows) && complete(after, newCount, newRows));
  if (oldCount && newCount && oldCount !== newCount && aligned) {
    const added = newCount > oldCount;
    const [shorter, longer] = added ? [before, after] : [after, before];
    const n = shorter.size;
    let prefix = 0, suffix = 0;
    while (prefix < n && shorter.get(prefix + 1) === longer.get(prefix + 1)) prefix++;
    while (suffix < n && shorter.get(n - suffix) === longer.get(longer.size - suffix)) suffix++;
    if (longer.size === n + 1 && prefix + suffix === n) {
      const number = prefix + 1;
      const repeated = new Set(shorter.values()).has(longer.get(number)!);
      const change: PageDelta = { number, state: repeated ? "unknown" : added ? "added" : "removed" };
      return { same: n, pages: [change], partial: repeated };
    }
    // Birden çok olası konum veya başka bir numaraya taşınan metin için
    // sayfa bazlı ek kart satma. Sondaki ek ve yerinde düzeltme ayrılabilir.
    const known = new Set(shorter.values());
    const uncertain = prefix + suffix > n ||
      [...longer].some(([i, text]) => shorter.get(i) !== text && known.has(text));
    if (uncertain) {
      return { same: prefix, pages: [{ number: Math.min(prefix + 1, longer.size), state: "unknown" as const }], partial: true };
    }
  }
  for (let number = 1; number <= Math.min(max, 1000); number++) {
    const previous = before.get(number), current = after.get(number);
    if (previous && current && previous === current) { same++; continue; }
    const state = previous && current ? "changed"
      : current && oldCount && number > oldCount ? "added"
      : previous && newCount && number > newCount ? "removed" : "unknown";
    const formula = previous && current ? formulaDifference(previous,current) : undefined;
    pages.push(formula ? { number, state, formula } : { number, state });
  }
  return { same, pages, partial: !aligned || max > 1000 || max === 0 || pages.some(page => page.state === "unknown") };
}

// A lesson can use multiple PDFs. Page numbers without their document are ambiguous.
export function linkedChanges(documentId: string, changed: Set<number>, refs: unknown, nodePages: number[]) {
  const pages = new Set<number>(nodePages);
  if (Array.isArray(refs)) {
    for (const ref of refs) {
      if (ref?.documentId !== documentId || !Array.isArray(ref.pages)) continue;
      for (const n of ref.pages) if (Number.isSafeInteger(n)) pages.add(n);
    }
  }
  return [...pages].filter(number => changed.has(number)).sort((a, b) => a - b);
}
