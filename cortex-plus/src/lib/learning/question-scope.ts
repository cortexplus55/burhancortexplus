/** Neden sorusunda tek başına tanım, konum veya terim adı isteyen ek ölçütü ayır.
 * Belirsiz ya da çok parçalı sorularda rubriği daraltma. Konuya özel sözcük kullanılmaz. */
export function inQuestionScope(prompt: string, criterion: string): boolean {
  const question = prompt.toLocaleLowerCase("tr");
  if (!/\b(neden|niçin|niye)\b/u.test(question) ||
      /nerede|neresin|hangisi|hangi |tanım|nedir|ne demek|belirt|adını|açıkla.*ve |[?].+\?/u.test(question)) return true;
  const point = criterion.trim().toLocaleLowerCase("tr").replace(/[.!]$/, "");
  if (/neden|çünkü|sonuc|sonuç|sağla|dolayı|için\b|etki|yol aç|böylece|azal|artar/u.test(point)) return true;
  return !/(?:(?:içindeki|içinde bulunan|içerisindeki) [\p{L} -]{1,45}|bulunduğu yer|tanımını (?:verir|yapar)|adını (?:söyler|verir)|olarak adlandırılır|olarak bilinir|bulunur|yer alır)$/u.test(point);
}

/** Eski rubrikte elenen ek ölçütün ağırlığını kalanlara orantılı dağıt. */
export function scopedRubric<T extends { criterion: string; points: number }>(prompt: string, rubric: T[]): T[] {
  const kept = rubric.filter((row) => inQuestionScope(prompt, row.criterion));
  if (!kept.length || kept.length === rubric.length) return rubric;
  const sum = (rows: T[]) => rows.reduce((n, row) => n + row.points, 0);
  const weight = sum(kept);
  if (!weight) return rubric;
  const total = sum(rubric);
  let used = 0;
  let cumulative = 0;
  return kept.map((row) => {
    cumulative += row.points;
    const points = Math.round(total * cumulative / weight) - used;
    used += points;
    return { ...row, points };
  });
}
