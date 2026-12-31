"use client";

import { useLayoutEffect, useRef, useState } from "react";

type PrintItem = { id: string; title: string; text: string; answer?: string };

// The preview is itself the only printable document. Do not clone the page,
// print hidden DOM or concatenate user notes into an HTML string.
export function StudyPrint({ title, items, onToggle }: {
  title: string; items: PrintItem[]; onToggle?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [answers, setAnswers] = useState(false);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [error, setError] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const selection = items.filter(item => checked.includes(item.id));
  useLayoutEffect(() => {
    // about:blank may finish before React installs the load handler.
    const current = frame.current?.contentDocument?.body ?? null;
    if (body !== current) { setBody(current); return; }
    if (!body || !selection.length) return;
    const doc = body.ownerDocument;
    doc.title = title;
    doc.documentElement.lang = "tr";
    const text = (tag: string, value: string) => {
      const node = doc.createElement(tag);
      node.textContent = value;
      return node;
    };
    const style = text("style", `@page { size:A4; margin:16mm; @bottom-center {content:counter(page)} }
            body { font: 11pt/1.55 system-ui,sans-serif; color:#172c43; overflow-wrap:anywhere }
            h1 {font-size:16pt} article {border-top:1px solid #d1dce2; break-inside:avoid; padding:10pt 0}
            p {white-space:pre-wrap; margin:3pt 0} b {color:#076e65}`);
    const content = doc.createDocumentFragment();
    content.append(style, text("h1", title));
    for (const item of selection) {
      const section = doc.createElement("article");
      section.append(text("b",item.title), text("p",item.text));
      if (answers && item.answer) section.append(text("p", "Cevap · " + item.answer));
      content.append(section);
    }
    body.replaceChildren(content);
  }, [answers, body, selection, title]);
  return <section className="grid min-w-0 gap-2 text-sm">
    <button className="min-h-11" type="button" aria-expanded={open} onClick={() => {
      setOpen(!open);
      onToggle?.(!open);
      setAnswers(false); setChecked([]); setBody(null); setError(false);
    }}>{open ? "Önizlemeyi kapat" : "PDF için seç"}</button>
    {open ? <>
      <div className="grid max-h-56 gap-1 overflow-y-auto">
        {items.map(row => <label key={row.id} className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={checked.includes(row.id)} onChange={e => {
            const checkedNow = e.currentTarget.checked;
            if (!checkedNow && selection.length === 1) setAnswers(false);
            setChecked(prev => checkedNow ? [...prev, row.id] : prev.filter(id => id !== row.id));
          }} />
          <span className="line-clamp-2">{row.title} · {row.text}</span>
        </label>)}
      </div>
      {items.some(item => item.answer) && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={answers} onChange={e => setAnswers(e.target.checked)} /> Cevapları ekle
      </label>}
      {selection.length > 0 ? <>
        <iframe title="PDF önizlemesi" ref={frame} sandbox="allow-same-origin allow-modals"
          className="h-64 w-full rounded-xl bg-white"
          onLoad={e => {
            const page = e.currentTarget.contentDocument;
            setBody(page?.body ?? null);
            setError(!page?.body);
          }} />
        <button type="button" className="min-h-11 font-semibold" disabled={!body} onClick={() => {
          const target = frame.current?.contentWindow;
          if (!target?.print || target.document.body !== body) return setError(true);
          try { target.print(); } catch { setError(true); }
        }}>Yazdır veya PDF olarak kaydet</button>
        {error ? <p role="alert">Önizleme bu cihazda yazdırılamadı.</p> : null}
      </> : <p>Yalnızca işaretlediklerin çıktı alındığında görünür.</p>}
    </> : null}
  </section>;
}
