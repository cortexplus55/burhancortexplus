/**
 * Yaş beyanında eksik ne (arayüz ve sunucu aynı cümleyi kullanır). Ayrı ve zod'suz modül (15 Kasım 2026): kök
 * düzendeki onay kapısı bu tek işlev için `consent-evidence.ts`'i içe aktarınca zod şemaları her sayfanın paketine
 * giriyordu; zod 4 nesne şemasının hızlı yolu için `Function("")` yoklaması yapıyor ve rapor kipindeki CSP her sayfa
 * açılışında `/api/csp-report`'a "eval" raporu gönderiyordu. Davranış aynı; `consent-evidence.ts` bunu yeniden dışa verir.
 */
export type AgeDeclarationInput = { minor?: boolean; guardianAck?: boolean; under13?: boolean };

/**
 * 13 yaş altı (G7, 17 Aralık 2026): bu yaşta hesabı öğrenci kendisi açamaz; velisi kendi bilgileriyle açar. Seçenek
 * `AGE_UNDER13_GATE=on` iken görünür (`ageUnder13Gate`); sunucu beyanı her zaman reddeder (anahtar kapalıyken arayüz
 * bu beyanı hiç göndermez).
 */
export const UNDER13_MESSAGE =
  "13 yaşından küçüksen hesabı kendin açamazsın. Velin kendi e-postasıyla kaydolup çalışma yolunu senin için kurabilir.";

export function ageProblem(age: AgeDeclarationInput | null | undefined): string | null {
  if (!age || typeof age.minor !== "boolean") return "Yaşını seç.";
  if (age.under13 === true) return UNDER13_MESSAGE;
  if (age.minor && !age.guardianAck) return "18 yaşından küçüksen velinin iznini onayla.";
  return null;
}
