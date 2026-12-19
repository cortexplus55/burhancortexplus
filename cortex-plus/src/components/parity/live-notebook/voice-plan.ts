import { verbalizeAcademicTextForTurkishSpeech } from "@/lib/speech/academic-to-turkish-speech";
import type { VoiceChunk } from "./voice-player";

// Small natural phrases also work on devices which emit only start/end events.
const WORDS = 12;
const CHARS = 80;
const PROSE = ".als-body, .als-solution-body, .als-closing-text, .als-list:not(.als-list--muted), [data-lw-narrate]";
const EXCLUDE = "[hidden], [inert], [aria-hidden=true]:not(.als-timeline .als-diagram-labels), [data-lw-skip], .sr-only, .als-check, .als-feedback, .als-option, .als-source, .als-list--muted, button, a, details:not([open]), [role=dialog]";
const ABBREVIATION = /^(?:[\p{L}]\.|(?:\p{L}\.){2,}|[IVXLCDM]+\.|\d+\.|(?:prof|dr|doç|öğr|gör|arş|uzm|sn|av|örn|ör|vb|vd|vs|bkz|yak|md|yy|sf|no|fık)\.)$/iu;

function readAtom(el: Element): string {
  // KaTeX repeats the expression in its accessible and visual trees. Prefer
  // the original source even while the lazy renderer replaces plain math.
  const source = el.getAttribute("data-lw-math") ??
    el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ??
    (el.childElementCount === 0 ? el.textContent : "");
  if (!source || source.length > 500) return "";
  const spoken = verbalizeAcademicTextForTurkishSpeech(source);
  // Don't spell out unresolved TeX or the names of unsupported commands.
  if (/[\\${}^_]/u.test(spoken)) return "";
  for (const match of source.matchAll(/\\([A-Za-z]+)/g)) {
    if (spoken.split(/\s+/).includes(match[1]!)) return "";
  }
  return spoken;
}

/** Each offset is a UTF-16 index into the *exact* utterance, not the PDF or
 * a count of words. Every cue keeps the original narration track index. */
export function planNotebookVoice(elements: Element[]): VoiceChunk[] {
  const chunks: VoiceChunk[] = [];
  let chunk: VoiceChunk = { text: "", cues: [] };
  let count = 0;
  let line: Element | null = null;
  function flush() {
    if (chunk.cues.length) chunks.push(chunk);
    chunk = { text: "", cues: [] };
    count = 0;
  }

  elements.forEach((el, unit) => {
    const label = el.matches(".als-timeline .als-diagram-label, .als-flow-title, .als-flow-detail");
    const prose = label ? el : el.closest(PROSE);
    if (!prose || (!label && !el.matches(".lw:not(.lw-block)")) || el.closest(EXCLUDE)) {
      flush();
      return;
    }
    const parent = label ? el : el.closest("p, li") ?? prose;
    if (parent !== line) flush();
    line = parent;
    const atom = el.classList.contains("lw-atom");
    const raw = atom ? readAtom(el) : el.textContent ?? "";
    if (atom && !raw) flush();
    const words = raw.normalize("NFC").match(/\S+/gu) ?? [];
    for (const word of words) {
      const punctuation = !/[\p{L}\p{N}]/u.test(word);
      if (punctuation && !/^[.,;:!?…’”»()]+$/u.test(word)) continue;
      const attach = /^[.,;:!?…’”»)]/u.test(word) || /[(“«]$/u.test(chunk.text);
      if (!punctuation && (count >= WORDS || chunk.text.length + word.length + 1 > CHARS)) flush();
      if (chunk.text && !attach) chunk.text += " ";
      if (!punctuation) {
        if (chunk.cues.at(-1)?.unit !== unit) chunk.cues.push({ offset: chunk.text.length, unit });
        count++;
      } else if (!chunk.text && word !== "(") {
        continue;
      }
      chunk.text += word;
      if (ABBREVIATION.test(word)) continue;
      if (/[.!?…;:][’”»)]*$/u.test(word) || (count >= 4 && /,$/u.test(word))) flush();
    }
  });
  flush();
  return chunks;
}
