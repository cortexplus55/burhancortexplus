import { actionCreditCost } from "@/lib/credits/config";
import { VOICE_CONVERSATION_LABEL } from "@/lib/tutor/realtime/transcript";

/*
  Sesli görüşmenin sonu (4 Aralık 2026, Burhan): görüşme bitince ve geçmişteki "Sesli görüşme · …" kaydının altında iki
  kısayol çipi. Tıklanana kadar 0 Kredi; tıklanınca Çalışma Stüdyosu'nun bugünkü akışı (Merkezi Kredi kesimi, bekleme
  kartı, "Yetersiz Kredi" penceresi) konuşmanın metnini kaynak alarak üretir (`?sohbet=<kimlik>&baslat=1`). Kaynağın
  sahipliği sunucuda denetlenir (`conversation-source.ts`). Kredi sayıları tek kaynaktan (`config.ts`).
*/

export const VOICE_RECAP_CARDS_CREDITS = actionCreditCost("FLASHCARD_GENERATE") ?? 0;
export const VOICE_RECAP_QUIZ_CREDITS = actionCreditCost("QUIZ_GENERATE") ?? 0;

export const VOICE_RECAP_CARDS_LABEL = `Bu konuşmadan Kartlar üret · ${VOICE_RECAP_CARDS_CREDITS} Kredi`;
export const VOICE_RECAP_QUIZ_LABEL = `Konu Testi çıkar · ${VOICE_RECAP_QUIZ_CREDITS} Kredi`;
export const VOICE_RECAP_TITLE = "Bu konuşmayı pekiştir";

export function voiceRecapHrefs(conversationId: string): { cards: string; quiz: string } {
  const id = encodeURIComponent(conversationId);
  return { cards: `/studio/flashcard?sohbet=${id}&baslat=1`, quiz: `/studio/quiz?sohbet=${id}&baslat=1` };
}

/** Geçmişte sesli görüşmenin kaydı mı ("Sesli görüşme" ya da "Sesli görüşme · …"). */
export function isVoiceConversationTitle(title: string | null | undefined): boolean {
  const text = String(title ?? "").trim();
  return text === VOICE_CONVERSATION_LABEL || text.startsWith(`${VOICE_CONVERSATION_LABEL} ·`);
}

/** Stüdyonun konu kutusu için sesli görüşmenin başlığından konu (etiket atılır); yoksa etiketin kendisi. */
export function voiceRecapTopic(title: string | null | undefined): string {
  const text = String(title ?? "").replace(/\s+/g, " ").trim();
  const stripped = text.startsWith(`${VOICE_CONVERSATION_LABEL} ·`) ? text.slice(VOICE_CONVERSATION_LABEL.length + 2).trim() : text;
  const topic = stripped.slice(0, 120).trim();
  return topic.length >= 3 ? topic : VOICE_CONVERSATION_LABEL;
}
