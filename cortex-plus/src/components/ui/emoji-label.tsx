import { lineIconForEmoji } from "@/components/ui/line-icon-map";
import { splitLeadingEmoji } from "@/lib/ui/emoji-label";

/**
 * Tek ikon dili (10 Aralık 2026, T-1): etiketin başındaki emoji uygulamada çizgi ikona döner, metin aynı kalır.
 * Web'de emoji görünür, ikon gizli; uygulamada (`html.cx-native`, ilk betikle gövdeden önce yazılır) tersi. İki hâl
 * aynı HTML'den CSS ile seçildiği için açılışta titreme yok. Karşılığı tanımsız emoji olduğu gibi kalır.
 */
export function EmojiLabel({ text }: { text: string }) {
  const { emoji, rest } = splitLeadingEmoji(text);
  const Icon = emoji ? lineIconForEmoji(emoji) : null;
  if (!emoji || !Icon) return <>{text}</>;
  return (
    <>
      <span className="cx-emoji">{emoji}</span>
      <Icon className="cx-emoji-icon" aria-hidden />
      {` ${rest}`}
    </>
  );
}

/** Tek başına duran emoji (seçenek düğmesindeki gibi): web'de emoji, uygulamada çizgi ikon. İkisi de ekran okuyucuya kapalı. */
export function EmojiIcon({ emoji }: { emoji: string }) {
  const Icon = lineIconForEmoji(emoji);
  return (
    <>
      <span className="cx-emoji" aria-hidden>
        {emoji}
      </span>
      {Icon ? <Icon className="cx-emoji-icon" aria-hidden /> : null}
    </>
  );
}
