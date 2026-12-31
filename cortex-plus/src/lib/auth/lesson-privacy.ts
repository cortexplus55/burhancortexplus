// Cross-tab invalidation only. Never store a transcript, account or session identifier.
const key = "cp:lesson-privacy";
export type PrivacyChange = "signout" | "erase" | "consent";

export function notifyLessonPrivacy(change:PrivacyChange) {
  if (change === "erase") window.dispatchEvent(new Event(key));
  try {
    localStorage.setItem(key, change);
    localStorage.removeItem(key);
  } catch { /* Storage may be disabled. Server checks remain mandatory. */ }
}

export function onLessonPrivacy(clear:(change:PrivacyChange)=>void) {
  const listener = ({key:field,newValue:change}:StorageEvent) => {
    if (field === key && (change === "signout" || change === "erase" || change === "consent")) clear(change);
  };
  window.addEventListener("storage",listener);
  return () => window.removeEventListener("storage",listener);
}

export function onVoiceErase(clear:()=>void) {
  window.addEventListener(key,clear);
  const off = onLessonPrivacy(change => { if (change === "erase") clear(); });
  return () => { off(); window.removeEventListener(key,clear); };
}
