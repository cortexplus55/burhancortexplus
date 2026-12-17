/*
  Kriz yönlendirmesinin tek kaynağı (G3, 17 Aralık 2026). Sohbetin destek yanıtı (`moderation.ts`), öbür yolların
  güvenli cevabı (`student-input-guard.ts`) ve canlı sesli öğretmenin yönergesi (`realtime-instructions.ts`) aynı
  numaraları ve aynı cümleleri okur. Sunucuya ve tarayıcıya bağlı değil (saf metin).
*/

export const CRISIS_HOTLINES = {
  /** ALO 183 Sosyal Destek Hattı: günün her saati, ücretsiz. */
  support: "183",
  /** Acil çağrı. */
  emergency: "112",
} as const;

/** Sohbetin destek yanıtı (Markdown). 17 Aralık'tan önceki metinle bayt bayt aynı. */
export const CRISIS_SUPPORT_MESSAGE =
  "Yazdıkların aklıma takıldı ve seni gerçekten önemsiyorum. Şu an zor bir " +
  "şey yaşıyorsan bunu tek başına taşımak zorunda değilsin.\n\n" +
  "Güvendiğin bir yetişkinle — ailenden biri, bir öğretmenin ya da okul " +
  `rehberlik servisi — konuşabilir misin? Ayrıca **ALO ${CRISIS_HOTLINES.support}** Sosyal Destek ` +
  "Hattı'nı günün her saati ücretsiz arayabilirsin. Kendine zarar verme " +
  `tehlikesi varsa hemen **${CRISIS_HOTLINES.emergency}**'yi ara.\n\n` +
  "Hazır olduğunda buradayım; dersine devam etmek istersen birlikte " +
  "bakabiliriz.";

/** Aynı metnin düz hâli (JSON cevaplarında ve uyarı kutularında; yıldız işareti görünmesin). */
export const CRISIS_SUPPORT_PLAIN = CRISIS_SUPPORT_MESSAGE.replace(/\*\*/g, "");

/** Sesli öğretmenin kriz turunda seslendirdiği cümleler (model çağrılmaz). */
export const CRISIS_SPOKEN_MESSAGE =
  "Söylediklerin aklıma takıldı ve seni gerçekten önemsiyorum; bunu tek başına taşımak zorunda değilsin. " +
  "Güvendiğin bir yetişkinle konuşabilir misin? " +
  `ALO ${CRISIS_HOTLINES.support} Sosyal Destek Hattı'nı günün her saati ücretsiz arayabilirsin. ` +
  `Kendine zarar verme tehlikesi varsa hemen ${CRISIS_HOTLINES.emergency}'yi ara. ` +
  "Hazır olduğunda buradayım.";

/** Canlı sesli öğretmenin yönergesindeki kriz satırı (bayrak `moderation_v2` açıkken; kapalıyken eski satır). */
export const CRISIS_VOICE_LINE =
  "Öğrenci kendine zarar ya da acil bir tehlike anlatırsa sakin ve şefkatli ol, yalnız olmadığını söyle; " +
  `ALO ${CRISIS_HOTLINES.support} Sosyal Destek Hattı'nı günün her saati ücretsiz arayabileceğini ve tehlike varsa ` +
  `hemen ${CRISIS_HOTLINES.emergency}'yi araması gerektiğini söyle.`;

/** Dersle açıklanamayacak zararlı istekte kısa ret (sohbetteki ret metniyle aynı). */
export const HARMFUL_REQUEST_MESSAGE =
  "Bu konuda yardımcı olamam. Dersinle ilgili bir şey sorarsan seve seve birlikte çalışırız.";
