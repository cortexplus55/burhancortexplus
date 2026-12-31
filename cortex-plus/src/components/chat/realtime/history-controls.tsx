"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notifyLessonPrivacy } from "@/lib/auth/lesson-privacy";
import { MEMORY_ENDPOINT } from "@/lib/tutor/realtime/lesson-memory";
import { HISTORY_ENDPOINT, HISTORY_REVISION } from "@/lib/tutor/realtime/retention";

type Entry = {role:string; content:string; created_at:string};
function entryText(item: Entry) {
  return new Date(item.created_at).toLocaleString("tr-TR") + " · " + (item.role === "user" ? "Sen" : "Öğretmen") + "\n" + item.content;
}

async function checkRevision(revision:string, signal:AbortSignal) {
  const response = await fetch(MEMORY_ENDPOINT,{cache:"no-store",signal});
  if (!response.ok || (await response.json()).revision !== revision) throw Error();
}

async function loadPage(page:number, revision:string, signal:AbortSignal) {
  const response = await fetch(HISTORY_ENDPOINT + "?page=" + page, {
    cache:"no-store", signal, headers:{[HISTORY_REVISION]:revision},
  });
  if (!response.ok) throw Error();
  const result = await response.json();
  if (result.revision !== revision || !Array.isArray(result.rows)) throw Error();
  return {rows:result.rows as Entry[],more:result.more === true};
}

export function HistoryControls({revision,onReset,onInvalid}: {
  revision:string; onReset:(next:string)=>void; onInvalid:()=>void;
}) {
  const [items,setItems] = useState<Entry[] | null>(null);
  const [more,setMore] = useState(false);
  const [error,setError] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [pending,setPending] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const clearView = useCallback(() => {
    reading.current?.abort();
    reading.current = null;
    setPending(false);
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

  // Only while private rows are visible. Do not poll for content.
  useEffect(() => {
    if (!items?.length || pending) return;
    const controller = new AbortController();
    const verify = () => {
      void checkRevision(revision,controller.signal).catch(() => {
        if (!controller.signal.aborted) { clearView(); onInvalid(); }
      });
    };
    const timer = window.setInterval(verify,15000);
    window.addEventListener("focus",verify);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus",verify);
    };
  },[items,pending,revision,clearView,onInvalid]);

  async function read(download = false) {
    if (pending || (download && !items?.length)) return;
    const controller = new AbortController();
    reading.current?.abort();
    reading.current = controller;
    const {signal} = controller;
    setPending(true);
    setError(false);
    try {
      if (download && items) {
        // Re-read only the displayed pages. Never save an old in-memory copy
        // after deletion, account change, revocation or a lost response.
        const fresh:Entry[] = [];
        for (let i=0;i<items.length;i+=50) {
          fresh.push(...(await loadPage(i/50,revision,signal)).rows);
          if (signal.aborted) return;
        }
        if (JSON.stringify(fresh) !== JSON.stringify(items)) throw Error();
        await checkRevision(revision,signal);
        if (signal.aborted || document.hidden) return;
        const url = URL.createObjectURL(new Blob([fresh.reverse().map(entryText).join("\n\n")], { type:"text/plain;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "sesli-derslerim.txt";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url),1000);
      } else {
        const result = await loadPage((items?.length ?? 0)/50,revision,signal);
        if (signal.aborted) return;
        await checkRevision(revision,signal);
        if (signal.aborted || document.hidden) return;
        setItems([...(items ?? []),...result.rows]);
        setMore(result.more);
      }
    } catch {
      if (!signal.aborted) { clearView(); setError(true); onInvalid(); }
    } finally {
      if (reading.current === controller) { reading.current = null; setPending(false); }
    }
  }
  async function erase() {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      const res = await fetch(HISTORY_ENDPOINT, { method:"DELETE",
        headers:{"Content-Type":"application/json",[HISTORY_REVISION]:revision},
        body:JSON.stringify({ confirm:"delete_voice_history" }) });
      const result = await res.json();
      if (!res.ok || !result.ok || !result.revision) throw Error();
      setItems([]); setMore(false); setConfirm(false);
      notifyLessonPrivacy("erase");
      onReset(result.revision);
    } catch { clearView(); setError(true); onInvalid(); }
    finally { setPending(false); }
  }
  return <details onToggle={event => { if (!event.currentTarget.open) clearView(); }}>
    <summary className="min-h-11 cursor-pointer py-3">Sesli ders geçmişim</summary>
    <p className="cx-rv-settings-note">Burada bu sürümden itibaren izin verdiğin kayıtlar görünür. Eski görüşmelerini sohbet geçmişinden yönetebilirsin.</p>
    {items && (items.length ? <div className="max-h-[28dvh] overflow-y-auto overscroll-contain">
      {items.map((row,i) => <p key={i} className="my-2 wrap-anywhere whitespace-pre-wrap text-sm">{entryText(row)}</p>)}
    </div> : <p role="status">Kayıt yok.</p>)}
    {!items || more ? <button type="button" disabled={pending} onClick={() => void read()}>{items ? "Öncekileri göster" : "Kayıtları göster"}</button> : null}
    {!!items?.length && <button type="button" disabled={pending} onClick={() => void read(true)}>{more ? "Görünenleri indir" : "Geçmişi indir"}</button>}
    {(!items || items.length > 0) && (!confirm ?
      <button type="button" disabled={pending} onClick={() => setConfirm(true)}>Geçmişi sil</button> :
      <>
        <p>Bu sürümde kaydedilen tüm sesli ders metinleri ve tahta özetleri kalıcı olarak silinir. Yeni kayıt bütün oturumlarda kapatılır. Yazılı mesajların korunur.</p>
        <button type="button" disabled={pending} onClick={erase}>Kaydı kapat ve sil</button>
        <button type="button" disabled={pending} onClick={() => setConfirm(false)}>Vazgeç</button>
      </>)}
    {error && <p role="alert">İşlem doğrulanamadı. Ayarları yeniden aç.</p>}
  </details>;
}
