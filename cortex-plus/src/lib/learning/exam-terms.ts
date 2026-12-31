/** Only a structured student choice can change terminology. Course language alone cannot. */
export function examTermsHint(preferences: unknown): string {
  const prefs = preferences as {language?: unknown; examTermLanguage?: unknown} | null;
  return prefs?.language === "tr" && prefs.examTermLanguage === "en"
    ? "Sınav terimlerini İngilizce ver, anlamlarını ve konuyu Türkçe açıkla. Anlatımı üniversitenin resmî metni gibi sunma."
    : "";
}
