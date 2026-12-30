import { flattenLines, type PodcastChapter, type SpeakerId } from "./podcast-script";

// The generated schema permits 112 turns; sentence splitting can produce more.
export const MAX_PODCAST_AUDIO_LINES = 512;
export const MAX_PODCAST_AUDIO_CHARS = 32_000;
export const MAX_SPEECH_LINE_CHARS = 1_200;

export type PodcastAudioLine = {
  chapterIndex: number;
  speaker: SpeakerId;
  text: string;
  url: string;
  durationMs: number;
};

// Uzun bir kayıt baştan sona en çok on istek. Kısa kayıtlar eski yoldan tek seferde gelir.
export function podcastBufferEnd(total: number, from: number): number | null {
  if (!Number.isInteger(from) || from < 0 || from >= total) return null;
  if (from === 0) return total <= 12 ? total : 4;
  const step = Math.max(12, Math.ceil((total - 4) / 9));
  if (total <= 12 || from < 4 || (from - 4) % step !== 0) return null;
  return Math.min(total, from + step);
}

/** Reject incomplete or mismatched soundtracks before marking playback ready. */
export function validatePodcastAudio(
  chapters: PodcastChapter[],
  value: unknown,
): PodcastAudioLine[] | null {
  return validatePodcastPrefix(chapters, value, flattenLines(chapters).length);
}

/** Yalnız sunucuyla önceden kararlaştırılan uzunlukta, baştan itibaren kesintisiz bölüm. */
export function validatePodcastPrefix(
  chapters: PodcastChapter[],
  value: unknown,
  count: number,
): PodcastAudioLine[] | null {
  const lines = flattenLines(chapters);
  if (!Number.isInteger(count) || count < 1 || count > lines.length) return null;
  const expected = lines.slice(0, count);
  if (!expected.length || !Array.isArray(value) || value.length !== expected.length) return null;
  const valid = value.every((line: unknown, index) => {
    if (!line || typeof line !== "object") return false;
    const item = line as Partial<PodcastAudioLine>;
    const source = expected[index];
    if (item.text !== source.text || item.speaker !== source.speaker || item.chapterIndex !== source.chapterIndex) return false;
    if (typeof item.durationMs !== "number" || !Number.isFinite(item.durationMs) || item.durationMs <= 0) return false;
    if (typeof item.url !== "string") return false;
    try { return new URL(item.url).protocol === "https:"; } catch { return false; }
  });
  return valid ? value as PodcastAudioLine[] : null;
}
