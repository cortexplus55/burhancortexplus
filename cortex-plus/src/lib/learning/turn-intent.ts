/** Yalnız başına söylenen bir geçiş isteği. Cevabın içindeki fiil yeterli değil. */
function command(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("tr").replace(/[,.!?…？]+/gu, " ")
    .replace(/\s+/gu, " ").trim();
}

export function lessonRequest(text: string) {
  const turn = command(text).replace(/^(?:bilge|lütfen|hocam) /u, "").replace(/ (?:lütfen|hocam)$/u, "");
  if (/^(?:(?:test|soru|sınav) istemiyorum|(?:bana )?soru sorma|(?:sadece|yalnızca) dinlemek istiyorum|test istemiyorum sadece dinlemek istiyorum)$/u.test(turn)) return "listen";
  if (/^(?:emin değilim|bir dakika bekle|biraz bekle|düşünüyorum|(?:biraz |bir dakika )?düşünmek istiyorum)$/u.test(turn)) return "pause";
  if (/^(?:soru neydi|(?:aynı soruyu |soruyu )?(?:tekrar et|tekrarla|tekrarlar mısın|(?:tekrar|bir daha|yeniden) (?:oku|sor)))$/u.test(turn)) return "repeat";
  if (/^(?:bilmiyorum|bilemedim|fikrim yok|(?:bir )?ipucu(?: ver| alabilir miyim)?)$/u.test(turn)) return "hint";
  if (/^devam(?: et| edelim)?$/u.test(turn)) return "skip";
  if (/^(?:(?:lütfen|hocam|şimdilik) )?(?:(?:bu soruyu|soruyu|bunu|uygulamayı|bu uygulamayı) )?(?:pas geç|atla|atlayalım|atlamak istiyorum|boş bırak|boş bırakalım|geç|geçelim|geçebilir miyiz|sonraki soruya geç|skip(?: this question)?)(?: lütfen| hocam)?$/u.test(turn)) return "skip";
}

export function requestsSkip(text: string): boolean {
  const request = lessonRequest(text);
  return request === "listen" || request === "skip";
}
