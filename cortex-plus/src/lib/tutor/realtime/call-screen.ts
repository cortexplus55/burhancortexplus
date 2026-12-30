import { newStudioRequest, voiceFocus } from "./voice-topic";
import { readBoardCommand } from "./board-command";
import { boardSignLine, REPHRASE_LINE } from "./lesson-point";
import { changePage, visibleLesson, type BoardPages } from "./board-pages";
import { TRANSCRIPT_MAX_TURNS, type BoardCard } from "@/lib/tutor/realtime/config";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";
import { formatElapsed } from "@/lib/tutor/realtime/session-info";
import { voiceGiftClock } from "@/lib/tutor/realtime/voice-gift-rules";

/*
  Tam ekran sesli görüşmenin saf kuralları ve metinleri (11 Aralık 2026, T-3). Ekran (`realtime-call-screen.tsx`)
  yalnız çizer; metinler ve kararlar burada, testler buradan okur.
*/

/**
 * "Beta" etiketi: görüşme ekranında ve "Konuş" girişlerinde. Tek sabit: false yapılınca bütün etiketler kalkar.
 */
export const VOICE_BETA = false;
export const VOICE_BETA_LABEL = "BETA";

/** Tam ekran: uygulamada ve bu genişlikte ya da altında (masaüstünde bugünkü ince çubuk). */
export const CALL_FULLSCREEN_MAX_WIDTH = 768;

export const CALL_COPY = {
  dialog: "Sesli görüşme",
  minimize: "Sohbete küçült",
  restore: "Tam ekrana dön",
  listening: "Dinliyorum",
  thinking: "Düşünüyorum",
  researching: "Araştırıyor",
  speakingKicker: "ANLATIYOR",
  interrupt: "Sözünü kes",
  listenHint: "ÖĞRETMEN KONUŞURKEN ARAYA GİREBİLİRSİN",
  connecting: "Bağlanıyor",
  photo: "Fotoğraf",
  mic: "Mikrofon",
  micMute: "Mikrofonu kapat",
  micUnmute: "Mikrofonu aç",
  micHold: "Basılı tut",
  type: "Yazı",
  typeLabel: "Yazarak sor",
  end: "Bitir",
  endLabel: "Görüşmeyi bitir",
  typePlaceholder: "Öğretmenine yaz…",
  typeSend: "Gönder",
} as const;

/** Öğretmen anlatırken dokunulan çipler: öğrencinin sözü olarak gider. */
export const CALL_CHIPS = ["Daha basit anlat", "Örnek ver", "Beni yokla"] as const;

/** Üst satırın saat çizgisi: "01:24 · KALAN 3 DK", kurucuda "01:24 · SINIRSIZ", hediyede "00:48 · HEDİYE · 1:12". */
export function callClockLine(input: {
  elapsed: number;
  unlimited: boolean;
  remainingMinutes: number | null;
  giftSeconds: number | null;
}): string {
  const elapsed = formatElapsed(input.elapsed);
  if (input.giftSeconds !== null && input.giftSeconds > 0) {
    return `${elapsed} · ${voiceGiftClock(input.giftSeconds - input.elapsed)}`;
  }
  if (input.unlimited) return `${elapsed} · SINIRSIZ`;
  if (input.remainingMinutes === null) return elapsed;
  return `${elapsed} · KALAN ${Math.max(0, input.remainingMinutes)} DK`;
}

/** Tahta kartının üst etiketi (kehribar mono): "TAHTA · ÖZET", "TAHTA · FORMÜL", "TAHTA · KAVRAM". */
export function boardKicker(kind: BoardCard["kind"]): string {
  return kind === "formula" ? "TAHTA · FORMÜL" : kind === "summary" ? "TAHTA · ÖZET" : "TAHTA · KAVRAM";
}

/** Özet kartının maddeleri: en çok üç. */
export function boardItems(card: BoardCard): string[] {
  return card.body
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 3);
}

/** Görüşmenin görünen sözleri: öğrencinin son iki sözü (altyazı) ve öğretmenin son sözü. */
export type CallLines = BoardPages & {
  /** The quoted row stays on its own board until the learner makes a choice. */
  focus?: { step: string; answered: boolean };
  /** Yalnız bu görüşmenin son satırları. Kapatılırken kaydedilen metni değiştirmez. */
  recent?: TranscriptUpdate[];
  /** Sadece son soruya ait kart. Yeni söz kabul edilir edilmez eski kart ayrılır. */
  currentCard?: BoardCard;
  /** Öğrencinin önceki sözü (ikincil renkte) ve son sözü (beyaz). */
  previousUser: string | null;
  lastUser: string | null;
  /** Öğretmenin son sözü: okunan kısım beyaz, gelen ama okunmamış kısım üçüncül. */
  teacher: { id: string; text: string; upcoming: string; final: boolean } | null;
};

export const EMPTY_CALL_LINES: CallLines = { previousUser: null, lastUser: null, teacher: null };

/**
 * Söz güncellemesini görüşmenin satırlarına işler (saf). Boş metinle kesinleşen öğrenci satırı (yankı, gürültü) düşer;
 * öğretmenin aynı kimlikli sözü büyür.
 */
export function applyCallUpdate(lines: CallLines, update: TranscriptUpdate, userIds: string[], selected?: string | null): { lines: CallLines; userIds: string[] } {
  const recent = (lines.recent ?? []).slice();
  const index = recent.findIndex((line) => line.id === update.id && line.role === update.role);
  const wasFinal = index >= 0 && recent[index]?.final;
  if (update.text.trim() || update.upcoming?.trim()) {
    if (index < 0) recent.push(update);
    else recent[index] = update;
  } else if (update.final && index >= 0) recent.splice(index, 1);
  if (update.role === "user" && update.final && (!wasFinal || lines.lastUser !== update.text.trim())) {
    if (update.text.trim()) {
      // Interim microphone text is not a new page. Resolve against the last
      // audible board, even when a draft of this same turn has already arrived.
      const prior = index < 0 ? lines : { ...lines, recent: lines.recent?.slice(0, index) };
      const lesson = visibleLesson(prior, prior.currentCard ?? null);
      const changed = lesson && voiceFocus(update.text, [{ role: "user", text: lesson.question }]).changed;
      const step = !update.uncertain && lesson && !changed && !newStudioRequest(update.text) && !readBoardCommand(update.text) && (selected ||
        (update.text === REPHRASE_LINE && lines.focus?.step) ||
        boardSignLine(update.text, lesson, lesson.card ? boardItems(lesson.card) : []));
      const page = changePage(prior, update);
      if (step && lesson && !page.cleared) {
        lines = { ...lines, pinned: lesson, focus: { step, answered: false }, currentCard: undefined };
      } else {
        lines = { ...lines, ...page, focus: lines.focus && page.pinned === lines.pinned && page.pinned ? lines.focus : undefined, currentCard: undefined };
      }
    }
  }
  lines = { ...lines, recent: recent.slice(-TRANSCRIPT_MAX_TURNS) };
  if (update.role === "user") {
    const text = update.text.trim();
    if (!text) {
      if (!update.final) return { lines, userIds };
      const users = recent.filter((turn) => turn.role === "user").slice(-2);
      return {
        lines: { ...lines, lastUser: users.at(-1)?.text ?? null, previousUser: users.at(-2)?.text ?? null },
        userIds: users.map((turn) => turn.id),
      };
    }
    if (userIds[userIds.length - 1] === update.id) return { lines: { ...lines, lastUser: text }, userIds };
    const nextIds = [...userIds.filter((id) => id !== update.id), update.id].slice(-2);
    return { lines: { ...lines, previousUser: lines.lastUser, lastUser: text }, userIds: nextIds };
  }
  if (lines.focus && update.final && update.text.trim() && !update.interrupted) {
    lines = { ...lines, focus: { ...lines.focus, answered: true } };
  }
  const teacher = { id: update.id, text: update.text.trim(), upcoming: (update.upcoming ?? "").trim(), final: update.final };
  return { lines: { ...lines, teacher }, userIds };
}
