/**
 * Düğüm sonucu, yön veren ekran (P7, 17 Aralık 2026, denetim planı; bayrak `ui.v2.sonuc`). Saf: başlık, zayıf alan
 * destesi ve küçük ölçü satırı. Sayılar kayıttan (puanlama mantığına dokunulmaz); kod bilgi yazmaz, yalnız kayıtlı
 * yanılgı satırını (iddia, doğrusu, öğrencinin cevabı) tek cümleye dizer.
 */

export const RESULT_DECK_MAX = 6;
const AREA_MAX = 140;
const PART_MAX = 120;

export type ResultHeadline = { text: string; tone: "gaps" | "done" | "neutral"; gaps: number };

/** "3 eksik bulundu" / hepsi doğruysa "Konu tamam" / ölçümsüz adımda "Adım tamam". */
export function resultHeadline(input: { score: number | null; total: number | null }): ResultHeadline {
  const total = input.total ?? 0;
  if (input.score == null || !(total > 0)) return { text: "Adım tamam", tone: "neutral", gaps: 0 };
  const gaps = Math.max(0, Math.round(total - input.score));
  if (gaps === 0) return { text: "Konu tamam", tone: "done", gaps: 0 };
  return { text: `${gaps} eksik bulundu`, tone: "gaps", gaps };
}

export type WeakAreaRow = { id: string; claim: string; corrected: string | null; questionPreview: string | null };

export type WeakAreaCard = {
  id: string;
  /** "EN ZAYIF ALAN 1/3". */
  label: string;
  area: string;
  /** Tek cümle teşhis. */
  diagnosis: string;
  /** "Bunu çalış": öğretmen sohbetine yazılan (gönderilmeyen) istek. */
  studyPrompt: string;
};

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

function stripEnd(text: string): string {
  return text.replace(/[.!?…\s]+$/, "");
}

export function weakAreaDeck(rows: readonly WeakAreaRow[]): WeakAreaCard[] {
  const seen = new Set<string>();
  const kept: WeakAreaRow[] = [];
  for (const row of rows) {
    const claim = row.claim.replace(/\s+/g, " ").trim();
    const key = claim.toLocaleLowerCase("tr");
    if (!claim || seen.has(key)) continue;
    seen.add(key);
    kept.push(row);
    if (kept.length >= RESULT_DECK_MAX) break;
  }
  return kept.map((row, index) => {
    const area = clip(row.claim, AREA_MAX);
    const corrected = row.corrected?.trim() ? clip(stripEnd(row.corrected), PART_MAX) : "";
    const answer = row.questionPreview?.trim() ? clip(stripEnd(row.questionPreview), PART_MAX) : "";
    const diagnosis = corrected
      ? answer && answer.toLocaleLowerCase("tr") !== corrected.toLocaleLowerCase("tr")
        ? `Doğrusu «${corrected}»; senin cevabın «${answer}».`
        : `Doğrusu «${corrected}».`
      : "Bu noktayı bir kez daha çalışmak gerekiyor.";
    const studyPrompt = corrected
      ? `«${stripEnd(area)}» noktasında yanıldım; doğrusu «${corrected}». Bunu bana kısa bir örnekle öğretir misin?`
      : `«${stripEnd(area)}» noktasında yanıldım. Bunu bana kısa bir örnekle öğretir misin?`;
    return { id: row.id, label: `EN ZAYIF ALAN ${index + 1}/${kept.length}`, area, diagnosis, studyPrompt };
  });
}

/** Küçük mono satır: puan, doğruluk, süre (ve varsa yıldız, hâkimiyet artışı). */
export function resultMonoLine(input: {
  score: number | null;
  total: number | null;
  pct: number | null;
  minutes: number | null;
  stars?: number | null;
  gain?: number | null;
  scoreLabel?: string | null;
}): string {
  const parts: string[] = [];
  if (input.score != null && input.total != null && input.total > 0) {
    parts.push(`${input.scoreLabel === "Bildiğin kartlar" ? "Kart" : "Puan"} ${input.score}/${input.total}`);
  }
  if (input.pct != null) parts.push(`Doğruluk %${input.pct}`);
  if (input.minutes != null) parts.push(`${input.minutes} dk`);
  if (input.stars != null && input.stars > 0) parts.push(`+${input.stars} yıldız`);
  if (input.gain != null && input.gain > 0) parts.push(`Hâkimiyet +%${input.gain}`);
  return parts.join(" · ");
}

/** Sonuç adresi (`…/dugum/[nodeId]/sonuc`) düğüm bölümünün içinde; yükleniyor ekranı orada ders iskeleti çizmez. */
export function isNodeResultPath(pathname: string | null | undefined): boolean {
  return Boolean(pathname && /\/sonuc\/?$/.test(pathname));
}
