// Yalnız öğretmenin ürettiği düz anlatım. Öğrencinin dökümünü, kaynağı,
// puanı veya bir soruyu düzeltme. Kural, açık bir iddiayı tanımıyla birlikte
// yakalamalı. Tek başına bir konu adı veya iki terimin yan yana geçmesi yetmez.
const approval = /^(?:(?:evet|doğru|kesinlikle|aynen|haklısın|çok doğru|aynen öyle)[.,:;!…]*\s*)+$/u;
export function isSpokenApproval(sentence: string) {
  return approval.test(sentence.trim().toLocaleLowerCase("tr"));
}

const directionHint = "Yolculuğun sonunda başlangıç noktasına dönersen alınan yolu ve yer değiştirmeyi karşılaştır.";
export function checkSpokenClaim(sentence: string): { text: string; stop?: boolean; hint?: string } {
  const s = sentence.trim().normalize("NFC");
  const claim = s.replace(/^(?:(?:evet|doğru|kesinlikle|aynen öyle|aynen|haklısın|çok doğru)[.,:;!…]+\s+)+/iu, "");
  const lower = claim.toLocaleLowerCase("tr");
  if (/[?？]/u.test(s) || /(?:^| )(?:değil|yanlış|hatalı|sanma|istisna|varsay|denmez)/u.test(lower)) return { text: sentence };

  // Bir yanlış tanımı başka bir örnekle pekiştirecek devamı ve kartı gönderme.
  const mass = /^yoğunluk,? (?:(?:bir (?:maddenin|cismin) )?birim hac(?:imdeki|me düşen) ağırlı(?:ktır|ğıdır)|bir (?:şeyin|cismin|maddenin) içinde ne kadar [“"]?ağırlık[”"]? olduğunun ölçüsüdür)[.;!]?$/u;
  if (mass.test(lower)) {
    return { text: "Yoğunluk, birim hacimdeki kütledir. Eşit hacimli iki cisimden kütlesi daha fazla olan daha yoğundur.", stop: true };
  }
  if (/^(?:yön belirtilmediği (?:için|sürece) )?(?:sürat (?:ve|ile) hız|hız (?:ve|ile) sürat) (?:aynı değerdir|aynı şeydir|eş anlamlıdır)[.!]?$/u.test(lower)) {
    return { text: "Sürat yön içermez, hız ise yönü de belirtir. Ortalama sürat için toplam yolu, ortalama hız için yer değiştirmeyi geçen süreye böleriz.", hint: directionHint, stop: true };
  }
  // Hesap ve birim birebir kalır. Hatalı eş anlamı karta da taşımayız.
  if (/^ortalama sürat \(hız\) = (?:kat edilen|toplam|alınan) yol (?:÷|\/) (?:geçen |toplam )?(?:zaman|süre)(?: |[.!]|$)/u.test(lower)) {
    const formula = claim.replace(/ \(hız\)/u, "").replace(/[.!]?$/u, ".");
    return { text: formula + " Bu hesap ortalama sürati verir. Ortalama hız için yer değiştirmeyi bilmeliyiz.", hint: directionHint, stop: true };
  }
  if (/^fotozentez,? (?:bitki|alg|ışık|klorofil)/u.test(lower)) {
    return { text: s.replace(/([Ff]oto)zentez/u, "$1sentez") };
  }
  return { text: sentence };
}
