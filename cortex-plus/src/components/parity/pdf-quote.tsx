"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { quoteText, type QuoteTarget } from "@/lib/learning/library";

export function PdfQuote({ doc, page }: { doc: string; page: number }) {
  const path = usePathname() ?? "";
  const [text, setText] = useState("");
  const [selection, select] = useState([0, 0]);
  const [targets, setTargets] = useState<QuoteTarget[]>([]);
  const [topic, setTopic] = useState("");
  const [target, setTarget] = useState("1");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const quote = quoteText(text, selection[0], selection[1]);
  const destination = targets.find(item => item.topic === topic);

  async function load() {
    setBusy(true);
    setStatus("");
    try {
      const params = new URLSearchParams({ doc, page: String(page) });
      const response = await fetch("/api/learning/library?" + params, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json() as { targets: QuoteTarget[]; text?: string };
      if (!data.targets.length) return setStatus("Belgeni önce bir dersin hazırlığına ekle.");
      if (!data.text) return setStatus("Bu sayfada seçilebilir metin bulunamadı.");
      setTargets(data.targets);
      const local = data.targets.filter(item => path.startsWith("/deneme-sinavlari/" + item.course + "/"));
      const choices = local.length ? local : data.targets;
      setTopic(choices.length === 1 ? choices[0].topic : "");
      setText(data.text);
    } catch {
      setStatus("Sayfa metni alınamadı. Tekrar deneyebilirsin.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!quote || !destination || !Number.isInteger(Number(target)) || Number(target) < 1 || Number(target) > 999) return;
    setBusy(true);
    try {
      const response = await fetch("/api/learning/library", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course: destination.course, topic, doc, page, target: Number(target),
          start: selection[0], end: selection[1], text: quote,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body.saved) throw new Error();
      setStatus(body.duplicate ? "Bu alıntı zaten defterinde." : "Kütüphane’deki konu defterine eklendi.");
      window.dispatchEvent(new Event("cp:quote-saved"));
      select([0, 0]);
      setText("");
    } catch {
      setStatus("Alıntı kaydedilemedi. Seçimin korunuyor.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cx-quote">
      {text ? (
        <>
          <label>
            Sayfa {page} · Alıntı yapmak istediğin metni seç
            <textarea value={text} readOnly rows={5} onSelect={(event) => {
              select([event.currentTarget.selectionStart, event.currentTarget.selectionEnd]);
            }} />
          </label>
          {selection[1] - selection[0] > 2000 ? <small>En çok 2.000 karakter seçebilirsin.</small> : null}
          <label>Ders ve konu
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option value="">Konu seç</option>
              {targets.map(item => <option key={item.topic} value={item.topic}>{item.name} · {item.label}</option>)}
            </select>
          </label>
          <label>Defter sayfası
            <input type="number" min={1} max={999} inputMode="numeric" value={target} onChange={event => setTarget(event.target.value)} />
          </label>
          <button type="button" disabled={busy || !destination || !quote || !/^[1-9]\d{0,2}$/.test(target)} onClick={() => void save()}>
            Deftere ekle
          </button>
          <button type="button" onClick={() => { select([0, 0]); setText(""); }}>Vazgeç</button>
        </>
      ) : <button type="button" disabled={busy} onClick={() => void load()}>Alıntı seç</button>}
      {status ? <p role="status">{status}</p> : null}
    </div>
  );
}
