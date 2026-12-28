// Only position and playback rate, never the title, text or media URL.
export const PODCAST_POSITION_EVENT = "cp:podcast-position";
export const podcastPositionKey = (scope:string, episode:string) =>
  "cp-pod-pos:" + (scope ? scope + ":" : "") + episode;

export function podcastPosition(scope:string, episode?:string, legacy?:string) {
  if (!episode || typeof window==="undefined") return 0;
  try {
    const read = (name:string) => window.localStorage.getItem(podcastPositionKey(scope,name)) ??
      window.localStorage.getItem(podcastPositionKey("",name));
    const value = Number(read(episode) ?? (legacy ? read(legacy) : null));
    return Number.isSafeInteger(value) && value>0 && value<=86400000 ? value : 0;
  } catch { return 0; }
}

export function savePodcastPosition(scope:string, episode:string, ms:number) {
  if (!Number.isFinite(ms) || ms<0) return;
  try {
    const key = podcastPositionKey(scope,episode);
    const next = String(Math.round(ms));
    if (window.localStorage.getItem(key)===next) return;
    window.localStorage.setItem(key,next);
    window.dispatchEvent(new CustomEvent(PODCAST_POSITION_EVENT,{detail:key}));
  } catch { /* The audio must keep playing if browser storage is disabled. */ }
}
