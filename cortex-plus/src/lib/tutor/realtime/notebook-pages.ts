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
