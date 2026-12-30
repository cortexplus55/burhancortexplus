"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PrepProgressView } from "@/lib/learning/prep-progress-view";
import {
  availableOutline, beforeExam, changeOutline, forecastComparison, keepOutline, rememberForecast,
  type PaperOutline, type SavedOutline, type StudyTerm,
} from "@/lib/learning/term-review";

function listen(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}
const empty = () => null;
const unavailable = "Bu cihazda kayıt yapılamadı. Depolama iznini kontrol et.";

export function ExamTermReview({ term, score }: { term: StudyTerm; score: number }) {
  const comparison = useSyncExternalStore(listen, () => forecastComparison(term, score), empty);
  const [consent, setConsent] = useState(false);
  const [outline, setOutline] = useState<PaperOutline | null>(null);
  const [message, setMessage] = useState("");
  const request = useRef(0);

  async function read(file?: File) {
    const id = ++request.current;
    setOutline(null);
    if (!consent || !file) { setMessage(""); return; }
    setMessage("Kâğıt bu cihazda okunuyor…");
    try {
      const { readPaperOutline } = await import("@/lib/level-check/report-reader");
      if (request.current !== id) return;
      const found = await readPaperOutline(file, term.topics);
      if (request.current !== id) return;
      setOutline(found);
      setMessage(found ? "" : "Konu ve soru türü birlikte belirlenemedi. Kayıt yapılmadı.");
    } catch {
      if (request.current === id) setMessage("Kâğıt bu cihazda okunamadı. Kayıt yapılmadı.");
    }
  }

  return <>
    {comparison && <p className="cp-exam-result-note">{comparison}</p>}
    {term.topics.length > 0 && <details className="cp-exam-result-note">
      <summary>Yeni döneme çalışma notu bırak</summary>
      <p>PDF veya fotoğraf yalnız bu cihazda okunur. Onayladığında planındaki konu adları ve soru türleri saklanır. Çıkış yapınca silinir.</p>
      <label><input type="checkbox" checked={consent} onChange={event => {
        request.current++;
        setConsent(event.target.checked);
        setOutline(null);
        setMessage("");
      }} /> Kâğıdımı bu cihazda incelemeye izin veriyorum</label>
      {consent && <label className="block">Sınav kâğıdı
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void read(file);
        }} />
      </label>}
      {consent && outline && <>
        <p>{outline.topics.join(", ")} · {outline.styles.join(", ")}</p>
        <button type="button" className="cp-exam-continue" onClick={() => {
          if (!keepOutline(term, outline)) { setMessage(unavailable); return; }
          request.current++;
          setOutline(null);
          setConsent(false);
          setMessage("Son notun kaydedildi. Aynı konuyu içeren yeni planı açtığında ekleyebilirsin.");
        }}>Bu özeti yeni dönem için sakla</button>
      </>}
      <p role="status">{message}</p>
    </details>}
  </>;
}

export function NextTerm({ term, forecast }: { term: StudyTerm; forecast?: PrepProgressView["forecast"] }) {
  const ready = beforeExam(term);
  const [failed, setFailed] = useState(false);
  const [, refresh] = useState(0);
  useEffect(() => {
    if (forecast) rememberForecast(term, forecast);
  }, [term, forecast]);
  const snapshot = useSyncExternalStore(listen, () => {
    if (!ready) return null;
    const saved = availableOutline(term, "plan");
    const outline = saved ?? availableOutline(term, "pending");
    return outline ? JSON.stringify({ outline, applied: Boolean(saved) }) : null;
  }, empty);
  if (!snapshot) return null;
  const { outline, applied } = JSON.parse(snapshot) as { outline: SavedOutline; applied: boolean };
  function change(action: "apply" | "remove" | "dismiss") {
    setFailed(!changeOutline(term, outline, action));
    refresh(n => n + 1);
  }
  return <section className="cp-exam-result" aria-label="Önceki dönemden çalışma notu">
    <p>{applied ? "Bu plana eklediğin tekrar notu" : "Önceki sınavından bu planla eşleşen çalışma notu"}</p>
    <p>{outline.topics.join(", ")} · {outline.styles.join(", ")}</p>
    <Link href={"/deneme-sinavlari/" + outline.source} prefetch={false}>Arşivdeki hazırlığı aç</Link>
    {!applied && <button type="button" className="cp-exam-continue" onClick={() => change("apply")}>Bu plana ekle</button>}
    <button type="button" className="cp-exam-continue" onClick={() => change(applied ? "remove" : "dismiss")}>Notu bu cihazdan sil</button>
    {failed && <p role="status">{unavailable}</p>}
  </section>;
}
