import type { BoardTrack } from "@/lib/board/audio-loader";
import type { InlineBoard } from "@/lib/learning/local-practice/types";

// The drawing and the return action are still usable with a broken voice clip.
export function practiceAudio(clips: InlineBoard["clips"]) {
  const tracks: Record<string, BoardTrack> = {};
  try {
    for (const [id, clip] of Object.entries(clips)) {
      const bytes = Uint8Array.from(atob(clip.mp3), (c) => c.charCodeAt(0));
      if (!bytes.length || !Number.isFinite(clip.durationMs) || clip.durationMs <= 0) throw new Error("invalid_clip");
      tracks[id] = { durationMs: clip.durationMs, url: URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" })) };
    }
    return Object.keys(tracks).length ? { tracks } : null;
  } catch {
    Object.values(tracks).forEach(track => URL.revokeObjectURL(track.url));
    return null;
  }
}
