/**
 * Tek ikon dili (10 Aralık 2026, T-1): mobil uygulamada etiketlerin başındaki emoji çizgi ikona döner, etiket METNİ
 * aynı kalır. Bu dosya saf: başındaki emojiyi ayırır. Çizim `components/ui/emoji-label.tsx`; hangi emojinin hangi
 * ikona döndüğü `components/ui/line-icon-map.ts`.
 */

/** Etiketin başındaki tek emoji dizisi (değişim seçicisi ve birleştiricili diziler dahil) ve ardındaki boşluk. */
const LEADING_EMOJI =
  /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic}|\p{Regional_Indicator})️?|\p{Emoji_Modifier})*)\s*/u;

export function splitLeadingEmoji(text: string): { emoji: string | null; rest: string } {
  const match = LEADING_EMOJI.exec(text);
  if (!match) return { emoji: null, rest: text };
  return { emoji: match[1], rest: text.slice(match[0].length) };
}

/** Emojinin karşılaştırma anahtarı: değişim seçicisi (FE0F) yok sayılır ("✏️" ile "✏" aynı ikon). */
export function emojiKey(emoji: string): string {
  return emoji.replace(/️/g, "");
}
