const hints = ["Anahtar kelimeler", "Cümleyi başlat", "Cümleyi seslendir"] as const;
const instructions = [
  "Yalnız iki veya üç anahtar kelime ver. Anlamlarını kısaca söyle ve öğrencinin cümleyi kurmasını bekle.",
  "Bu durumda kullanabileceği cümlenin yalnız başlangıcını hedef dilde söyle. Sonunu öğrencinin getirmesini bekle.",
  "Tam örnek cümleyi önce yavaş, sonra doğal hızda hedef dilde seslendir. Türkçe harflerle okunuş uydurma. Öğrencinin tekrarını bekle.",
];

// Only a student's explicit request activates role-play. A quoted phrase in the
// teacher's reply or the title of a language class cannot launch it.
export function languagePractice(turns: readonly { role: string; text: string }[]) {
  let active = false;
  let step = 0;
  let help = -1;
  for (const turn of turns) {
    if (turn.role !== "user") continue;
    const text = turn.text.toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "").trim();
    if (/(?:dil pratiği|konuşma pratiği|(?:ingilizce|almanca|fransızca|ispanyolca) (?:konuşalım|prati[kğ]|diyalog)|rol (?:yapalım|canlandır))/u.test(text)) {
      active = true;
      step = 0;
    }
    if (/(?:pratiği (?:bitir|bırak|yapma|istemiyorum)|ders[eia] (?:geri )?dön|konu değiştir|başka konu|pratik (?:yapma|istemiyorum)|(?:matematik|fizik|kimya|biyoloji) (?:anlat|çalış|çöz))/u.test(text)) active = false;
    if (!active) continue;
    const index = hints.findIndex(label => label.toLocaleLowerCase("tr") === text);
    help = index >= 0 ? Math.min(step, index) : /^(?:yardım(?: et)?|ipucu(?: ver)?|bir ipucu daha|biraz daha yardım|söyleyemedim|nasıl söyleyebilirim)$/u.test(text) ? step : -1;
    step = help < 0 ? 0 : Math.min(2, help + 1);
  }
  if (!active) return null;
  return {
    chips: [hints[step], "Devam et"],
    instruction: help >= 0 ? instructions[help] :
      "Dil pratiğinde öğrencinin seçtiği rol ve dilde sırayla konuş. Bir seferde tek kısa cümle söyle. " +
      "Cümlesi bitince yalnız anlamı değiştiren hatada öğrencinin ifadesiyle doğru ifadeyi kısaca karşılaştır ve doğru ifadeyi seslendir. " +
      "Öğrenciye tekrar etme veya devam etme fırsatı ver. Küçük hataları pratiğin sonunda topluca ele al. Yazı dökümünden telaffuz hatası çıkarma.",
  };
}
