import { signQuestion } from "./lesson-point";
import type { BoardCard } from "./config";
import type { CallLines } from "./call-screen";
import { lessonBoard, type LessonBoard } from "./live-board";
import { readBoardCommand } from "./board-command";
import type { TranscriptUpdate } from "./voice-types";

// Page history is confined to one live call. Keep what was actually spoken, never queued text.
export type BoardPages = { previous?: LessonBoard[]; pinned?: LessonBoard; cleared?: boolean };

export function isContinuation(text: string) {
  const cue = text.trim().toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "");
  return /^(?:neden|niçin|nasıl yani|anlamadım|tekrar(?:la| et| anlat)?|devam(?: et)?|dur|bekle|daha (?:basit|yavaş) anlat|bir daha anlat|başka (?:bir )?yöntemle çöz|bu nasıl bir ekran ya|(?:biraz )?yavaş (?:konuş|anlat))$/u.test(cue)
    || /^(?:bu adımı anlamadım|burayı|bunu anlamadım|şuradaki|buradaki|bu adımda|aynı işlemi|bu işlemi|bu satır|bu formül|bu örneği|ekranı düzelt)/u.test(cue)
    || /^(?:peki )?[\d.]+ (?:nereden geldi|nasıl çıktı|neden oldu)$/u.test(cue);
}

export function visibleLesson(lines: CallLines, card: BoardCard | null) {
  if (lines.cleared) return null;
  if (lines.pinned) return lines.pinned;
  return lessonBoard(lines, card);
}

/** Only a confirmed utterance changes pages. A half-heard topic is never a command. */
export function changePage(lines: CallLines, update: TranscriptUpdate): BoardPages {
  const lesson = visibleLesson(lines, lines.currentCard ?? null);
  const previous = lines.previous ?? [];
  if (update.uncertain && readBoardCommand(update.text)) return { pinned: lesson ?? undefined, previous, cleared: lines.cleared };
  const command = readBoardCommand(update.text);
  if (command === "clear") return { cleared: true, pinned: undefined, previous: [] };
  if (command === "previous") {
    const pinned = previous.at(-1) ?? lesson ?? undefined;
    return { cleared: !pinned, pinned, previous: previous.slice(0, -1) };
  }
  const resume = lines.focus && /^devam(?: et)?[.!? ]*$/iu.test(update.text.trim());
  if (lesson && !resume && (isContinuation(update.text) || (!update.uncertain && signQuestion(update.text)))) {
    return { pinned: lesson, previous, cleared: false };
  }
  const store = lesson && (lesson.spoken || lesson.card) && previous.at(-1)?.key !== lesson.key;
  return { pinned: undefined, cleared: false, previous: store ? [...previous, lesson].slice(-8) : previous };
}

export function receiveBoardCard(lines: CallLines, card: BoardCard): CallLines {
  if (lines.cleared) return lines;
  const active = visibleLesson(lines, lines.currentCard ?? null);
  if (lines.pinned) return lines;
  const previous = active?.card && active.card.id !== card.id
    ? [...(lines.previous ?? []), { ...active, key: active.card.id }].slice(-8)
    : lines.previous;
  return { ...lines, currentCard: card, previous };
}

// Show the last short phrase at the playback cursor. Full sentences remain in Chat.
// Use word boundaries so a formula or a number is not cut halfway.
export function currentPhrase(spoken: string, maxChars = 44) {
  const value = spoken.trim().replace(/\s+/gu, " ");
  const last = value.split(/(?<=[!?…]|\p{L}\.)\s+(?=\p{Lu}|\d)/u).at(-1) ?? "";
  let line = "";
  for (const word of last.split(" ")) {
    if (line && line.length + word.length >= maxChars) line = "";
    line += (line ? " " : "") + word;
  }
  // Do not leave a single stranded word after a long sentence finishes.
  if (line.length < 15 && last.length > line.length && /[.!?…]$/u.test(last)) {
    const tail = last.split(" ").slice(-4);
    while (tail.length > 1 && tail.join(" ").length > Math.min(maxChars, 34)) tail.shift();
    if (tail.join(" ").length > line.length) return tail.join(" ");
  }
  return line;
}
