/**
 * Stüdyoda birden çok konu (10 Aralık 2026, mobil PR-6 devamı; ürün sahibinin kararı: "çoklu konuyu da hallet").
 * Saf; istemci ve sunucu aynı kuralı okur.
 *
 * Uçlar eskiden yalnız tek konu (`topic`) alıyordu. Şimdi isteğe bağlı `topics` listesi de gelir (2–6 konu). Belgeyle
 * istenince her konunun sayfaları ayrı bulunur ve birleşir; toplam sayfa "belgenin tamamı" sınırını
 * (`WHOLE_DOCUMENT_PAGES`, 14) geçmez, bu yüzden işin bedeli ve kredisi tek konuyla aynıdır. Belgesiz istenince yazara
 * konuların adları ve "her birine yer ver" satırı gider. `topic` alanı eski istemciler için durur; liste geldiğinde
 * motora giden ad listeden kurulur.
 */
export const STUDIO_MAX_TOPICS = 6;

/** Türkçe liste: "A", "A ve B", "A, B ve C". */
export function joinTopicLabels(labels: readonly string[]): string {
  const clean = labels.map((label) => label.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} ve ${clean[clean.length - 1]}`;
}

/** Aynı konuyu iki kez saymaz (Türkçe küçük harfle), sırayı korur, sınırı aşanı keser. */
export function uniqueTopics(labels: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of labels) {
    const label = raw.trim();
    const key = label.toLocaleLowerCase("tr-TR");
    if (label.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= STUDIO_MAX_TOPICS) break;
  }
  return out;
}

/** Motora giden konu adı: liste varsa listeden ("A, B ve C"), yoksa tek konu. */
export function studioTopicLabel(topic: string, topics?: readonly string[] | null): string {
  return topics && topics.length >= 2 ? joinTopicLabels(topics) : topic.trim();
}

/**
 * Birden çok konu istendiğinde yazara kapsam satırı: yalnız bu konular, her birine yer; sayfadaki başka başlıklar bölüm
 * olmaz (tek konudaki `topicScopeLine` ile aynı kural, listeyle).
 */
export function topicsScopeLine(titles: readonly string[]): string {
  const clean = uniqueTopics(titles);
  if (clean.length < 2) return "";
  const list = clean.map((title) => `«${title}»`).join(", ");
  return (
    `Öğrenci yalnız şu konuları birlikte istedi: ${list}. Her konuya yer ver, birini öbürlerinin içinde eritme. ` +
    "KAYNAK sayfalarında başka başlıklar da geçebilir: onları bölüm yapma. Kaynağın bütün noktalarını kapsama kuralı " +
    "yalnız bu konuların kısımları için geçerli."
  );
}

/** Stüdyo sayfasının adresinden konu listesi (`?topics=A&topics=B`). 2'den azsa boş liste (tek konu yolu). */
export function readStudioTopics(value: string | string[] | undefined | null): string[] {
  const list = uniqueTopics(Array.isArray(value) ? value : value ? [value] : []);
  return list.length >= 2 ? list.map((label) => label.slice(0, 200)) : [];
}

/**
 * Stüdyonun isteğine giden liste: öğrenci konu kutusundaki adı değiştirmediyse açılıştaki liste gider; değiştirdiyse
 * (yeni bir konu yazdı) liste düşer, tek konu yolu.
 */
export function studioTopicsForRequest(text: string, initialLabel: string, initialTopics: readonly string[]): string[] | undefined {
  if (initialTopics.length < 2) return undefined;
  return text.trim() === initialLabel.trim() ? [...initialTopics] : undefined;
}

/**
 * Konu kutusunda ve istekteki `topic` alanında görünen ad: uçların `topic` sınırı 300 harf. Liste sığmazsa sığan
 * konular yazılır, kalanı "ve N konu daha" olur. Uca yine tam liste (`topics`) gider; motora giden ad listeden kurulur.
 */
export function topicsDisplayLabel(labels: readonly string[], max = 280): string {
  const clean = uniqueTopics(labels);
  const full = joinTopicLabels(clean);
  if (full.length <= max) return full;
  for (let keep = clean.length - 1; keep >= 1; keep -= 1) {
    const label = `${clean.slice(0, keep).join(", ")} ve ${clean.length - keep} konu daha`;
    if (label.length <= max) return label;
  }
  return `${clean[0].slice(0, Math.max(10, max - 20))} ve ${clean.length - 1} konu daha`;
}
