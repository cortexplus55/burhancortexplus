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

// Do not play a prefix while the browser is still loading or seeking a saved line.
// A superseding tap, source change or pause invalidates the caller's playback token.
export function startPodcastLine(
  audio: HTMLAudioElement, seconds: number, current: () => boolean,
  ready: () => void, unavailable: () => void,
) {
  audio.onloadedmetadata = null;
  audio.onseeked = null;
  if (!Number.isFinite(seconds) || seconds < 0) return unavailable();
  if (!seconds) {
    if (audio.readyState>=1 && audio.currentTime>0) audio.currentTime=0;
    return ready();
  }
  const seek = () => {
    if (!current()) return;
    audio.onloadedmetadata = null;
    if (!Number.isFinite(audio.duration) || seconds >= audio.duration) return unavailable();
    const confirm = () => {
      if (!current() || audio.seeking) return;
      audio.onseeked = null;
      if (!Number.isFinite(audio.currentTime) || Math.abs(audio.currentTime - seconds) > 0.15) return unavailable();
      ready();
    };
    audio.onseeked = confirm;
    try { audio.currentTime = seconds; }
    catch { audio.onseeked = null; return unavailable(); }
    if (!audio.seeking) confirm();
  };
  if (audio.readyState >= 1) seek();
  else {
    audio.onloadedmetadata = seek;
    audio.preload = "auto";
  }
}
