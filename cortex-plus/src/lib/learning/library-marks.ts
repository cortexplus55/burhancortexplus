export type LibraryMark = { pinned?: boolean; folder?: string };
export type LibraryMarks = Map<string, LibraryMark>;
export const markKey = (scope: string) => "cp:library:1:" + scope;

// Only the item id and the chosen label are persisted. Never cache notes, search
// queries, titles, links or transcripts. A removed item cannot be opened by id.
export function readMarks(scope: string): LibraryMarks {
  const marks: LibraryMarks = new Map();
  if (!scope) return marks;
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(markKey(scope)) || "[]");
    if (!Array.isArray(rows)) return marks;
    for (const row of rows) {
      if (!Array.isArray(row) || typeof row[0] !== "string") continue;
      const [id, value] = row;
      const folder = typeof value?.folder === "string" ? value.folder.trim().slice(0, 36) : "";
      const pinned = value?.pinned === true;
      if (folder || pinned) marks.set(id, { folder, pinned });
    }
  } catch { /* Storage is optional. */ }
  return marks;
}

export function updateMark(scope: string, key: string, change: LibraryMark): LibraryMarks | null {
  if (!scope) return null;
  const next = readMarks(scope);
  const mark = { ...next.get(key), ...change };
  if (mark.folder || mark.pinned) next.set(key, mark);
  else next.delete(key);
  try {
    if (next.size) localStorage.setItem(markKey(scope), JSON.stringify(Array.from(next)));
    else localStorage.removeItem(markKey(scope));
    return next;
  } catch { return null; }
}
