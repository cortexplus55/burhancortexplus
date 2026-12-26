/** Yalnızca bağımsız, açık oynatma istekleri. Örneğin "Dur, burayı anlamadım" öğretmene gider. */
export function voiceCommand(text: string): "pause" | "resume" | "repeat" | "slow" | null {
  const request = text.normalize("NFC").toLocaleLowerCase("tr-TR")
    .replace(/[.,!?…]+/gu, " ").trim().replace(/\s+/gu, " ")
    .replace(/^(?:bilge |lütfen )/u, "").replace(/ lütfen$/u, "");
  if (/^(?:dur|durdur|duraklat|(?:biraz |bir dakika )?bekle|dur devam etme)$/u.test(request)) return "pause";
  if (/^(?:kaldığın yerden )?(?:devam|devam et|sürdür)$/u.test(request)) return "resume";
  if (/^(?:(?:biraz|daha) ){0,2}yavaş (?:anlat(?:ır mısın)?|konuş(?:ur musun)?|oku(?:r musun)?)$/u.test(request)) return "slow";
  if (/^(?:(?:son cümleyi )?(?:tekrar|yeniden|bir daha) (?:dinlet|oynat|oku)|son cümleyi tekrar (?:et|söyle))$/u.test(request)) return "repeat";
  return null;
}
