/*
  Canlı sesli öğretmende öğrencinin sözünün yazıya dökümü için ipucu metni (21 Kasım 2026, Burhan'ın isteği). Canlıda
  bir kısaltma son sesi düşerek yazıldı ve öğretmen "… derken … mi?" diye konuşmayı böldü. Yazıya döküm modeli serbest
  metinli bir ipucu kabul eder.

  4 Aralık 2026 (yazı tabanlı ses motoru): ipucu KONU-TARAFSIZ. Ders adı, konu başlığı, hazırlık adı ya da örnek terim
  girmez (öğrencinin hazırlığının konuları önceden eklenirdi; başka dersten gelen soru o terimlere çekiliyordu). Yalnız
  genel çerçeve, sayı/süre kılavuzu ve her branştan evrensel kısaltma listesi. Metin yalnız yazıya döküm modeline gider;
  öğrenci görmez.
*/

/** Her branştan, Türkçe söylenişi yazımından uzak olan ya da kısa olduğu için kolay yutulan terimler. */
export const STT_UNIVERSAL_TERMS: readonly string[] = [
  // Sınavlar
  "YKS", "TYT", "AYT", "LGS", "KPSS", "ALES", "DGS", "YDS", "TUS", "DUS",
  // Tıp ve biyoloji
  "KOAH", "EKG", "EEG", "BT", "MR", "ACE", "ATP", "DNA", "RNA", "pH", "hemoglobin", "insülin", "mitoz", "mayoz",
  // Hukuk ve tarih
  "TBMM", "AYM", "Yargıtay", "Danıştay", "anayasa", "kararname", "Tanzimat", "Meşrutiyet",
  // Matematik
  "sinüs", "kosinüs", "tanjant", "logaritma", "integral", "türev", "limit", "polinom", "mutlak değer",
  // Fizik, kimya, mühendislik
  "Bernoulli", "Pascal", "Newton", "joule", "ohm", "entropi", "mol", "asit", "baz", "ivme", "momentum",
];

/** İpucu metninin toplam boyu (model için kısa tutulur). */
export const STT_PROMPT_MAX_CHARS = 1500;

/**
 * Sayı ve süre kılavuzu (3 Aralık 2026, Burhan: "1 gün dedim, 7 gün anlaşıldı"). Kısa Türkçe sayı sözcükleri birbirine
 * benzer ve ilk heceleri kolay yutulur; model ipucundaki yazım örneklerine göre yazar. Örnekler evrenseldir (her derste
 * geçen süre, sayı ve sıra sözcükleri), konuya özel bilgi taşımaz.
 */
export const STT_NUMBER_GUIDE =
  "Sayıları ve süreleri dikkatle, söylendiği gibi rakamla yaz: 1 gün, 2 gün, 3 gün, 7 gün, 1 hafta, 10 dakika; " +
  "bir, iki, üç, yedi, on birbirine karıştırılmaz. Soru numarası, yüzde, kesir, formül ve birimi eksiksiz yaz.";

/**
 * Yazıya döküm modelinin ipucu metni (serbest metin, konu-tarafsız). Sıra: genel çerçeve, sayı/süre kılavuzu, evrensel
 * terimler. Sınır aşılırsa kesilen evrensel liste olur; çerçeve ve kılavuz kalır.
 */
export function buildTranscriptionPrompt(): string {
  const head =
    "Türkçe birebir özel ders konuşması. Öğrenci her dersten ve gündelik konulardan soru sorabilir; söylediğini " +
    "duyduğun gibi yaz, başka bir konuya benzetme. Kısaltmaları ve terimleri Türkçe ders kitabındaki yazımıyla yaz; " +
    "kelimenin ilk ve son sesini düşürme, kısaltmayı yarım bırakma.";
  let text = `${head} ${STT_NUMBER_GUIDE} Sık geçen terimler: `;
  const kept: string[] = [];
  for (const term of STT_UNIVERSAL_TERMS) {
    const next = kept.length ? `, ${term}` : term;
    if (text.length + kept.join(", ").length + next.length + 1 > STT_PROMPT_MAX_CHARS) break;
    kept.push(term);
  }
  text += `${kept.join(", ")}.`;
  return text.length > STT_PROMPT_MAX_CHARS ? `${text.slice(0, STT_PROMPT_MAX_CHARS - 1).trimEnd()}.` : text;
}
