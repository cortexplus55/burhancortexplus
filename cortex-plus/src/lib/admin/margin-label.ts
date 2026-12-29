/** Yuvarlanmış oran, uyarıyla çelişmesin veya küçük bir zararı gizlemesin. */
export function marginLabel(margin: number): string {
  const nearThreshold = (margin > 24.99 && margin < 25) || (margin < 0 && margin > -0.01);
  const text = margin.toLocaleString("tr-TR", { maximumFractionDigits: nearThreshold ? 6 : 2 });
  if (margin < 25 && text === "25") return "%25’in hemen altında";
  if (margin < 0 && text === "-0") return "%0’ın hemen altında";
  return "%" + text;
}
