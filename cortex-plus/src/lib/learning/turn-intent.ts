/** Yalnız başına söylenen bir geçiş isteği. Cevabın içindeki fiil yeterli değil. */
export function requestsSkip(text: string): boolean {
  const turn = text.normalize("NFC").toLocaleLowerCase("tr").replace(/[,.!?…？]+/gu, " ")
    .replace(/\s+/gu, " ").trim();
  return /^(?:(?:lütfen|hocam|şimdilik) )?(?:(?:bu soruyu|soruyu|bunu|uygulamayı|bu uygulamayı) )?(?:pas geç|atla|atlayalım|atlamak istiyorum|boş bırak|boş bırakalım|geç|geçelim|geçebilir miyiz|sonraki soruya geç|skip(?: this question)?)(?: lütfen| hocam)?$/u.test(turn);
}
