import type { AssetAudience } from "@/lib/board/assets/types";

/**
 * Hazırlığın hedef kitlesi → şema kitaplığının sekmesi (11 Aralık 2026). Yalnız hangi şemaların yazara öncelikle
 * sunulacağını seçer; bilinmeyen durumda null (bütün kitaplık). Saf.
 */
export function boardAudience(input: { examType?: string | null; title?: string | null; grade?: string | null }): AssetAudience | null {
  const text = `${input.examType ?? ""} ${input.title ?? ""}`.toLocaleLowerCase("tr");
  if (/\b(kpss|ales|dgs|yds|yökdil|tus|dus)\b/u.test(text)) return "akademik";
  if (/\b(tyt|ayt|yks|lgs)\b/u.test(text)) return "yks-lgs";
  if (/üniversite|vize|final|fakülte/u.test(text)) return "universite";
  const grade = (input.grade ?? "").toLocaleLowerCase("tr");
  if (/üniversite/u.test(grade)) return "universite";
  if (/mezun/u.test(grade)) return "akademik";
  if (/\b(9|10|11|12)\b/u.test(grade) || /lise|yazılı/u.test(text)) return "lise";
  return null;
}
