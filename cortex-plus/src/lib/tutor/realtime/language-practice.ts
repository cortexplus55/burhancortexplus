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
  let defer = false;
  let closing = false;
  let help = -1;
  for (const turn of turns) {
    if (turn.role !== "user") continue;
    closing = false;
    const text = turn.text.toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "").trim();
    if (active && /^(?:(?:dil |konuşma )?pratiği bitir|dil pratiğini bitir|pratiği özetle)$/u.test(text)) {
      active = false;
      closing = true;
      continue;
    }
    if (/(?:dil pratiği|konuşma pratiği|(?:ingilizce|almanca|fransızca|ispanyolca) (?:konuşalım|prati[kğ]|diyalog)|rol (?:yapalım|canlandır))/u.test(text)) {
      active = true;
      defer = false;
      step = 0;
    }
    if (/(?:pratiği (?:bitir|bırak|yapma|istemiyorum)|ders[eia] (?:geri )?dön|konu değiştir|başka konu|pratik (?:yapma|istemiyorum)|(?:matematik|fizik|kimya|biyoloji) (?:anlat|çalış|çöz))/u.test(text)) active = false;
    if (!active) continue;
    if (/^(?:düzeltmeleri sona bırak|sonunda düzelt|en son düzelt)$/u.test(text)) defer = true;
    if (/^(?:cümle bitince düzelt|hemen düzelt)$/u.test(text)) defer = false;
    const index = hints.findIndex(label => label.toLocaleLowerCase("tr") === text);
    help = index >= 0 ? Math.min(step, index) : /^(?:yardım(?: et)?|ipucu(?: ver)?|bir ipucu daha|biraz daha yardım|söyleyemedim|nasıl söyleyebilirim)$/u.test(text) ? step : -1;
    step = help < 0 ? 0 : Math.min(2, help + 1);
  }
  if (closing) return {
    chips: [] as string[],
    instruction: "Rolü bitir. Yalnız bu diyalogda doğrulanmış hataları, doğru örnekleriyle kısaca özetle. " +
      "Belirsiz sesleri, yazıdan tahmin edilen telaffuzları ve düzeltilmiş tekrarları yeni hata sayma. Hata yoksa uydurma.",
  };
  if (!active) return null;
  return {
    chips: [hints[step], "Devam et", defer ? "Cümle bitince düzelt" : "Düzeltmeleri sona bırak"],
    instruction: help >= 0 ? instructions[help] :
      "Dil pratiğinde öğrencinin seçtiği rol ve dilde sırayla konuş. Bir seferde tek kısa cümle söyle. " +
      (defer ? "Öğrenci düzeltmeleri sona bıraktı. Şimdi düzeltme yapmadan rolü sürdür. " :
        "Cümlesi bitince yalnız anlamı değiştiren hatada öğrencinin ifadesiyle doğru ifadeyi kısaca karşılaştır ve doğru ifadeyi seslendir. " +
        "Örneğin sadece sıkıldığını söylüyorsa I’m boring yerine I’m bored de. Kendisini sıkıcı buluyorsa I’m boring doğrudur. ") +
      "Belirsiz sesi hata sayma. Anlam belirsizse önce öğrencinin ne demek istediğini sor. " +
      "Öğrenciye tekrar etme veya devam etme fırsatı ver. Küçük hataları pratiğin sonunda topluca ele al. Yazı dökümünden telaffuz hatası çıkarma.",
  };
}
