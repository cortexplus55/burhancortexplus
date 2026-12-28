import { validSketch } from "@/lib/learning/mock-exam/sketch";

export type NotebookDraft = {
  question: string;
  text: string;
  pen: string;
  mode: "pen" | "type";
  note: string;
  // A restored checked submission cannot be billed again without an edit.
  checked: "pen" | "type" | null;
};

export function notebookKey(scope?: string, prep?: string | null) {
  return scope ? "cp:math:1:" + scope + ":" + (prep || "general") : "";
}

function valid(data: NotebookDraft) {
  return data && typeof data.question === "string" && data.question.trim().length >= 2 && data.question.length <= 400
    && typeof data.text === "string" && data.text.length <= 2800 && (data.pen === "" || validSketch(data.pen))
    && (data.mode === "pen" || data.mode === "type") && typeof data.note === "string" && data.note.length <= 4000
    && (data.checked === "pen" || data.checked === "type" || data.checked === null);
}

// Only explicit saves. One page per preparation in this tab, no uploaded
// photo, billing data, board token or full model response.
export function saveNotebook(key: string, data: NotebookDraft | null) {
  if (!key) return false;
  try {
    if (!data) sessionStorage.removeItem(key);
    else if (valid(data)) sessionStorage.setItem(key, JSON.stringify({ data, time: Date.now() }));
    else return false;
    return true;
  } catch { return false; }
}

export function readNotebook(key: string): NotebookDraft | null {
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const { data, time } = JSON.parse(raw);
    const age = Date.now() - time;
    if (Number.isSafeInteger(time) && age >= 0 && age < 2 * 60 * 60 * 1000 && valid(data)) return data;
  } catch { /* Ignore corrupted or unavailable tab storage. */ }
  saveNotebook(key, null);
  return null;
}

// A shared device may keep the same tab open between two sign-ins.
export function clearNotebookDrafts() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith("cp:math:1:")) sessionStorage.removeItem(key);
    }
  } catch { /* Storage may be unavailable even when the logout form works. */ }
}
