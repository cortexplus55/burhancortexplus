// One navigation only. Never put a pupil's question or their notes in a URL.
const key = "cp:solve-route:v1";
type Handoff = { to:"board" | "teacher"; account:string; text:string; solution?:string; prepId?:string | null };

export function passQuestion(item:Handoff) {
  sessionStorage.removeItem(key);
  sessionStorage.setItem(key, JSON.stringify({...item, time:Date.now()}));
}

export function takeQuestion(to:Handoff["to"], account?:string, prepId?:string|null): Handoff | null {
  try {
    const value = sessionStorage.getItem(key);
    if (!value) return null;
    sessionStorage.removeItem(key);
    const item = JSON.parse(value);
    const age = Date.now() - item.time;
    if (!account || account !== item.account || item.to !== to || (prepId ?? null) !== (item.prepId ?? null) ||
        !Number.isFinite(age) || age < 0 || age > 120_000 || typeof item.text !== "string" ||
        (item.solution !== undefined && typeof item.solution !== "string")) return null;
    return item;
  } catch { return null; }
}
