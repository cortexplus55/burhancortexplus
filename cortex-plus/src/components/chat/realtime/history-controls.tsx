"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { HISTORY_ENDPOINT } from "@/lib/tutor/realtime/retention";

type Entry = {role:string; content:string; created_at:string};
function entryText(item: Entry) {
  return new Date(item.created_at).toLocaleString("tr-TR") + " · " + (item.role === "user" ? "Sen" : "Öğretmen") + "\n" + item.content;
}
export function HistoryControls({ onReset }: { onReset:() => void }) {
  const [items,setItems] = useState<Entry[] | null>(null);
  const [more,setMore] = useState(false);
  const [error,setError] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [pending,start] = useTransition();
  const reading = useRef<AbortController | null>(null);
  // Başka bir oturumda silinmiş olabilecek kopyayı yeniden açıldığında gösterme.
  const clearView = useCallback(() => {
    reading.current?.abort();
    setItems(null);
    setMore(false);
    setConfirm(false);
    setError(false);
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) clearView(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", clearView);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", clearView);
      reading.current?.abort();
    };
  }, [clearView]);
  function read() {
    const controller = new AbortController();
    reading.current?.abort();
    reading.current = controller;
    start(async () => {
      setError(false);
      try {
        const res = await fetch(HISTORY_ENDPOINT + "?page=" + (items?.length ?? 0) / 50, {
          cache:"no-store", signal:controller.signal,
        });
        if (!res.ok) throw Error();
        const result = await res.json();
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.rows)) throw Error();
        setItems([...(items ?? []), ...result.rows]);
        setMore(result.more === true);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (reading.current === controller) reading.current = null;
      }
    });
  }
  function download() {
    if (!items?.length) return;
    const url = URL.createObjectURL(new Blob([[...items].reverse().map(entryText).join("\n\n")], { type:"text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sesli-derslerim.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function erase() {
    start(async () => {
      setError(false);
      try {
        const res = await fetch(HISTORY_ENDPOINT, { method:"DELETE", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({ confirm:"delete_voice_history" }) });
        if (!res.ok || !(await res.json()).ok) throw Error();
        setItems([]); setMore(false); setConfirm(false);
        onReset();
      } catch { setError(true); }
    });
  }
  return <details onToggle={event => { if (!event.currentTarget.open) clearView(); }}>
    <summary className="min-h-11 cursor-pointer py-3">Sesli ders geçmişim</summary>
    <p className="cx-rv-settings-note">Burada bu sürümden itibaren izin verdiğin kayıtlar görünür. Eski görüşmelerini sohbet geçmişinden yönetebilirsin.</p>
    {items && (items.length ? <div className="max-h-[28dvh] overflow-y-auto overscroll-contain">
      {items.map((row,i) => <p key={i} className="my-2 wrap-anywhere whitespace-pre-wrap text-sm">{entryText(row)}</p>)}
    </div> : <p role="status">Kayıt yok.</p>)}
    {!items || more ? <button type="button" disabled={pending} onClick={read}>{items ? "Öncekileri göster" : "Kayıtları göster"}</button> : null}
    {!!items?.length && <button type="button" onClick={download}>{more ? "Görünenleri indir" : "Geçmişi indir"}</button>}
    {(!items || items.length > 0) && (!confirm ?
      <button type="button" disabled={pending} onClick={() => setConfirm(true)}>Geçmişi sil</button> :
      <>
        <p>Bu sürümde kaydedilen tüm sesli ders metinleri ve tahta özetleri kalıcı olarak silinir. Yeni kayıt kapatılır. Yazılı mesajların korunur.</p>
        <button type="button" disabled={pending} onClick={erase}>Kaydı kapat ve sil</button>
        <button type="button" disabled={pending} onClick={() => setConfirm(false)}>Vazgeç</button>
      </>)}
    {error && <p role="alert">İşlem doğrulanamadı. Ayarları yeniden aç.</p>}
  </details>;
}
