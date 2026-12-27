export type PageRow = { page_number: number; clean_text: string | null; text_content: string | null };
export type PageDelta = { number: number; state: "changed" | "added" | "removed" | "unknown" };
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

/** Compare source text at the original page numbers. Never treat blank/OCR gaps as an unchanged page. */
export function pageChanges(oldRows: PageRow[], newRows: PageRow[], oldCount: number | null, newCount: number | null) {
  const before = pageMap(oldRows);
  const after = pageMap(newRows);
  const max = Math.max(oldCount ?? 0, newCount ?? 0, ...before.keys(), ...after.keys());
  const pages: PageDelta[] = [];
  let same = 0;
  for (let number = 1; number <= Math.min(max, 1000); number++) {
    const previous = before.get(number), current = after.get(number);
    if (previous && current && previous === current) { same++; continue; }
    const state = previous && current ? "changed"
      : current && oldCount && number > oldCount ? "added"
      : previous && newCount && number > newCount ? "removed" : "unknown";
    pages.push({ number, state });
  }
  return { same, pages, partial: max > 1000 || max === 0 || pages.some(page => page.state === "unknown") };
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
