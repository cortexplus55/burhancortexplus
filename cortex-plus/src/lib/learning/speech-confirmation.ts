export type SpeechCheck = { before: string; fragment: string; after: string };

// A confidence score for an entire phrase cannot identify a single uncertain token.
// Use the differing span between two recognizer hypotheses, never invent a correction.
export function speechCheck(text: string, uncertain: readonly string[], alternative?: string): SpeechCheck | null {
  const words = Array.from(text.matchAll(/[\p{L}\p{M}\d]+/gu));
  const tokens = new Set(uncertain.map(word => word.trim().toLocaleLowerCase("tr")));
  const marked = words.filter(m => tokens.has(m[0].toLocaleLowerCase("tr")));
  if (!marked.length && alternative) {
    const other = alternative.match(/[\p{L}\p{M}\d]+/gu) ?? [];
    let start = 0;
    let end = 0;
    while (start < words.length && words[start][0] === other[start]) start++;
    while (end < Math.min(words.length, other.length) - start && words[words.length - end - 1][0] === other[other.length - end - 1]) end++;
    marked.push(...words.slice(start, words.length - end));
  }
  if (!marked.length) return null;
  const first = marked[0].index!;
  const last = marked[marked.length - 1];
  const stop = last.index! + last[0].length;
  return { before: text.slice(0, first), fragment: text.slice(first, stop), after: text.slice(stop) };
}
