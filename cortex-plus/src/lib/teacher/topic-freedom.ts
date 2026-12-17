/*
  Konu kilidi kalktı (4 Aralık 2026, Burhan; canlı testte sesli öğretmen öğrencinin hukuk sorusunu bırakıp seçili sınav
  hazırlığının konusuna dönüyordu). Seçili hazırlık yalnızca arka plan bilgisidir: öğrenci başka bir konu sorarsa ya da
  "bunu istemiyorum / farklı bir şey" derse öğretmen o konuyu hemen bırakır ve sorulan soruya cevap verir.

  Kural metni ürün sahibinin cümlesidir (birebir); hem canlı sesli öğretmenin talimatının (`realtime-instructions.ts`)
  hem ana öğretmen sohbetinin sistem isteminin (`api/ai/chat/route.ts`) EN BAŞINDA durur. Eski "bir kez kendi sınav
  konularına dönmeyi teklif et" davetleri kaldırıldı (`active-prep.ts`, `VOICE_OFF_TOPIC_RULE`): kural "kullanıcı tekrar
  istemedikçe eski konuya geri dönme" diyor.
*/

export const TOPIC_FREEDOM_RULE =
  "Aktif sınav hazırlığı yalnızca arka plan bilgisidir. Kullanıcı başka bir konu sorarsa veya 'bunu istemiyorum / farklı " +
  "bir şey' derse aktif hazırlık konusunu DERHAL bırak. Hukuk, tarih, matematik, kavram veya gündelik ders sorusu fark " +
  "etmeksizin doğrudan kullanıcının sorduğu soruya net ve doğru cevap ver; kullanıcı tekrar istemedikçe eski konuya geri dönme.";

/**
 * G3 (17 Aralık 2026, bayrak `moderation_v2`): ders dışı istekte kısa cevap, sonra derse dönüş. Başka bir dersin sorusu
 * ders dışı değildir (yukarıdaki kural aynen). Kısa cevap işlem başı maliyeti de düşürür; ek model çağrısı yok.
 */
export const OFF_TOPIC_BRIEF_RULE =
  "Ders ve sınavla ilgisi olmayan bir istek gelirse (oyun, magazin, gündelik sohbet, ödev dışı yazı gibi) bir-iki " +
  "cümleyle kısa ve nazik cevap ver, uzun metin, liste ya da hikâye üretme; ardından tek cümleyle çalışmaya dönmeyi " +
  "teklif et. Başka bir dersin ya da konunun sorusu ders dışı değildir: ona tam ve doğru cevap ver.";

/** Bayrak kapalıyken kural bayt bayt eskisi. */
export function topicFreedomRule(moderationV2: boolean): string {
  return moderationV2 ? `${TOPIC_FREEDOM_RULE} ${OFF_TOPIC_BRIEF_RULE}` : TOPIC_FREEDOM_RULE;
}
