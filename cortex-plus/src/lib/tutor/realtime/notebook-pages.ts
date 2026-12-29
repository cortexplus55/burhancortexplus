import { splitTurkishSentences } from "@/lib/text/turkish-sentences";

// Türkçede “2. adım” bölünmez. Defterde “1+1=2. 2+1=3.” ise iki işlemdir.
// Yalnız her parçası bağımsız, basit bir eşitlik olan diziyi ayrıca ayır.
const equation = /^(?:\p{L}[\p{L}\d ]{0,40}: *)?(?:\d+|[a-zA-Z])(?: *[+−×÷*/-] *(?:\d+|[a-zA-Z]))? *= *[−+-]?\d+\.?$/u;

export function notebookLines(spoken: string): string[] {
  return splitTurkishSentences(spoken).flatMap(line => {
    const steps = line.split(/(?<=\d\.) /u);
    return steps.length > 1 && steps.every(step => equation.test(step)) ? steps : [line];
  });
}

// One row is one complete operation, including any wrapped text. An unusually
// tall operation occupies its own page and remains scrollable at large font sizes.
export function notebookPages(heights: number[], available: number, gap: number, controls = 50) {
  const starts = [0];
  if (heights.length < 2 || available <= 0 || heights.some(height => height <= 0)) return starts;
  const total = heights.reduce((sum, height) => sum + height, 0) + gap * (heights.length - 1);
  if (total <= available) return starts;
  let used = 0;
  for (let i = 0; i < heights.length; i++) {
    const budget = available - controls - (starts.length > 1 ? heights[starts.at(-1)! - 1] + gap : 0);
    if (used && used + gap + heights[i] > budget) {
      starts.push(i);
      used = heights[i];
    } else used += (used ? gap : 0) + heights[i];
  }
  return starts;
}
