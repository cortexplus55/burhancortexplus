/** Sayfa numaraları belgenin aslındandır. Aralık seçildiyse payda yalnız o aralıktır. */
export type PageIssue = { first: number; pages: number[]; readable: number; replacements?: string[] };
export function pageIssue(failed: unknown, last: number | null, first = 1): PageIssue | undefined {
  if (!Array.isArray(failed) || !Number.isSafeInteger(last) || last == null || !Number.isSafeInteger(first) || first < 1 || last < first) return;
  const pages = [...new Set(failed.filter((n): n is number => Number.isSafeInteger(n) && n >= first && n <= last))].sort((a,b) => a - b);
  if (!pages.length) return;
  return { first, pages, readable: last - first + 1 - pages.length };
}

type Material = { id: string; issue?: PageIssue; pageCount: number | null };
export function needsRepair(material: Material, materials: Material[]) {
  const issue = material.issue;
  if (!issue) return false;
  const ids = new Set(issue.replacements);
  const available = materials.filter(m => m.id !== material.id && ids.has(m.id) && !m.issue);
  return !available.length || available.reduce((n, m) => n + (m.pageCount ?? 1), 0) !== issue.pages.length;
}

/** Onay yalnız bu belgenin ekranda gösterilmiş sayfaları için geçerli. */
export function gapKey(material: Material) {
  return JSON.stringify([material.id, material.issue?.first, material.issue?.pages, material.issue?.readable]);
}

export function unconfirmedGaps<T extends Material>(materials: T[], accepted: string[]) {
  return materials.filter(item => needsRepair(item, materials) && !accepted.includes(gapKey(item)));
}

export function offerPlan(step: string, readyFor: string | null, documentKey: string, topics: number, retry: boolean) {
  return !!documentKey && documentKey === readyFor && topics > 0 && !retry &&
    ["date", "target", "language", "modality", "familiarity"].includes(step);
}
