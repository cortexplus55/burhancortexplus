type Source = "note" | "extra";
type Equation = { lhs: string; rhs: string };
const label = /^(Belgeden|Genel bilgiden)\s*:\s*(.*)$/iu;

// Yalnız açık etiketli, tek eşitlikli kısa satırlar. Aynı simgenin farklı
// ifadelerini matematiksel olarak eşdeğer veya hatalı sayma.
export function formulaPair(content: string) {
  if (!content.includes("=") || content.length > 12_000) return null;
  const found: Partial<Record<Source, Equation>> = {};
  let source: Source | undefined;
  for (const line of content.split(/\r?\n/u)) {
    const text = line.trim().replace(/\*\*/gu, "");
    const boundary = label.exec(text);
    if (boundary) {
      source = boundary[1].toLocaleLowerCase("tr") === "belgeden" ? "note" : "extra";
      if (!boundary[2]) continue;
    }
    if (!source || !text) continue;
    const eq = (boundary?.[2] ?? text).replace(/^[$]{1,2}|[$]{1,2}$/gu, "").replace(/\s/gu, "").replace(/−/gu, "-");
    const m = /^([\p{L}0-9_]{1,12})=([\p{L}\p{N}+*/×·÷().,^_-]{1,48})$/u.exec(eq);
    if (m) {
      if (found[source]) return null;
      found[source] = { lhs: m[1], rhs: m[2] };
    }
    source = undefined;
  }
  const { note, extra } = found;
  if (!note || !extra || note.lhs !== extra.lhs || note.rhs === extra.rhs) return null;
  const a = Array.from(note.rhs), b = Array.from(extra.rhs);
  let begin = 0, end = 0;
  while (a[begin] === b[begin] && begin < Math.min(a.length,b.length)) begin++;
  while (end < Math.min(a.length,b.length) - begin && a[a.length-1-end] === b[b.length-1-end]) end++;
  return { lhs: note.lhs, begin, end, a, b };
}

export function FormulaDifference({ content }: { content: string }) {
  const pair = formulaPair(content);
  if (!pair) return null;
  const { begin, end, lhs } = pair;
  return <section className="my-3 min-w-0" aria-label="İki gösterim arasındaki fark">
    <div className="grid grid-cols-2 gap-2">
      {[pair.a, pair.b].map((side,index) => (
        <div key={index} className="min-w-0 rounded-2xl bg-[var(--cp-surface-2)] p-3">
          <span className="block text-sm">{index === 0 ? "Notunda" : "Genel bilgide"}</span>
          <code className="text-base [overflow-wrap:anywhere]" dir="ltr">{lhs} = {side.slice(0,begin).join("")}<mark
            className="rounded bg-amber-100 px-0.5 text-amber-950">{side.slice(begin,side.length-end).join("") || <span className="text-xs">yok</span>}</mark>{side.slice(side.length-end).join("")}</code>
        </div>
      ))}
    </div>
    <p className="mt-2 text-sm">Tanımlar veya varsayımlar farklı olabilir. Hangi ifadenin burada geçerli olduğunu doğrulayamadım.</p>
  </section>;
}
