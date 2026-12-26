/** Yalnız tam bir tahta komutu. "Önceki işlemi göster ve açıkla" bir ders sorusudur. */
export function readBoardCommand(text: string): "clear" | "previous" | null {
  if (text.length > 120) return null;
  const words = text.toLocaleLowerCase("tr").replace(/[.,!?…]/gu, " ").trim().replace(/\s+/gu, " ")
    .replace(/^(?:(?:bilge|hocam|lütfen|şimdi|bana) )+/u, "").replace(/ (?:lütfen|hocam|bilge)$/u, "");
  if (/^tahtayı (?:temizle|sil|temizler misin|siler misin)$/u.test(words)) return "clear";
  if (/^(?:bir )?(?:önceki|evvelki) (?:(?:işlemi|adımı|tahtayı|satırı) (?:tekrar )?(?:göster|gösterir misin)|(?:işleme|adıma|tahtaya|satıra) (?:dön|geç|geri dön))$/u.test(words)) return "previous";
  return null;
}
