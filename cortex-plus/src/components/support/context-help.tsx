"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { HELP, helpArea, type Diagnostic } from "@/lib/support/context";
import { MaskedLayout } from "./masked-layout";

// Never capture pixels, text, inputs, URLs or identifiers. Even before
// transmission only the occupied cells of a coarse 12 × 20 grid exist.
export function layoutMask() {
  const cells = Array<string>(240).fill("0");
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  document.querySelectorAll("main button,main input,main textarea,main h1,main h2,main video,main canvas,main img").forEach(node => {
    if (node.closest('[role="dialog"],[hidden],[aria-hidden=true]')) return;
    const box = node.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    for (let y = Math.max(0, Math.floor(box.top * 20 / height)); y < Math.min(20, box.bottom * 20 / height); y++) {
      for (let x = Math.max(0, Math.floor(box.left * 12 / width)); x < Math.min(12, box.right * 12 / width); x++) {
        cells[y * 12 + x] = "1";
      }
    }
  });
  return cells.includes("1") ? cells.join("") : null;
}

export function ContextHelp({ path }: { path: string }) {
  const [title, tip] = HELP[helpArea(path)];
  const [diagnostic, setDiagnostic] = useState<Diagnostic>();
  const [layout, setLayout] = useState<string | null>();
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  function send() {
    if (pending || sent) return;
    start(async () => {
      setError(false);
      try {
        const res = await fetch("/api/support", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: "teknik", subject: title + " desteği",
            message: title + " ekranında sorun yaşıyorum." + (note.trim() ? " " + note.trim() : ""),
            ...(diagnostic ? { diagnostic } : {}),
            ...(layout ? { layout } : {}),
          }),
        });
        if (!res.ok || (await res.json()).ok !== true) throw new Error();
        setSent(true);
        setNote("");
        setLayout(undefined);
        setDiagnostic(undefined);
      } catch {
        setError(true);
      }
    });
  }
  return (
    <details className="my-1 min-w-0 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">Bu ekran için yardım</summary>
      <div className="max-h-[42dvh] space-y-3 overflow-y-auto overscroll-contain pb-2">
        {sent ? <p role="status">Talebin alındı. <Link className="underline" href="/destek">Taleplerimi gör</Link></p> : <>
          <p><strong>Bilge · {title}</strong></p><p>{tip}</p>
          <textarea rows={2} aria-label="Sorunu açıkla (isteğe bağlı)" placeholder="İstersen ayrıntı ekle" maxLength={3000}
            className="w-full rounded-xl border bg-transparent p-2" value={note} onChange={event => setNote(event.target.value)} />
          <p>Şifre ve kart bilgisi paylaşma. Yalnız seçtiğin ekler gönderilir.</p>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={!!diagnostic} onChange={e => setDiagnostic(e.target.checked ? {
              size: innerWidth < 600 ? "telefon" : innerWidth < 1024 ? "tablet" : "bilgisayar", online: navigator.onLine,
            } : undefined)} />
            Ekran boyutu grubunu ve bağlantı durumunu ekle
          </label>
          {diagnostic && <p>{diagnostic.size} · {diagnostic.online ? "çevrimiçi" : "çevrimdışı"}</p>}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={layout != null} onChange={e => setLayout(e.target.checked ? layoutMask() : undefined)} />
            Maskelenmiş ekran yerleşimini ekle
          </label>
          {layout && <MaskedLayout cells={layout} />}
          {layout === null && <p role="status">Gösterilecek yerleşim bulunamadı. Görsel eklenmeyecek.</p>}
          {error && <p role="alert">Talep gönderilemedi. Bağlantını kontrol et.</p>}
          <button type="button" className="cs-btn-primary min-h-11 w-full rounded-full text-sm" disabled={pending} onClick={send}>
            {pending ? "Gönderiliyor…" : "Destek talebi gönder"}
          </button>
        </>}
      </div>
    </details>
  );
}
