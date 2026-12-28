"use client";

import { useEffect, useRef, useState } from "react";
import { TeacherDeck } from "@/components/chat/realtime/teacher-deck";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";
import type { Revision } from "@/lib/documents/revision";

// Aynı öğrenci iki cihazdan veya kayıp yanıttan sonra aynı sürümleri açabilir.
// UUIDv8 sunucuda ayrıca hesapla sınırlandırılır. Fiyat değişince yeni hak doğmaz.
async function revisionOperation(before: string, after: string, pages: number[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(["pdf-revision-deck-v1", before, after, pages]));
  const value = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).slice(0, 16);
  value[6] = (value[6] & 15) | 128;
  value[8] = (value[8] & 63) | 128;
  const id = Array.from(value, n => n.toString(16).padStart(2, "0")).join("");
  return [id.slice(0,8), id.slice(8,12), id.slice(12,16), id.slice(16,20), id.slice(20)].join("-");
}

export function RevisionDeck({ before, after, report }: { before: string; after: string; report: Revision }) {
  const [confirm, setConfirm] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const request = useRef<AbortController | null>(null);
  const { state, start, retry } = useTeacherDeck();
  useEffect(() => () => request.current?.abort(), []);
  if (report.identical || report.partial || report.pages.some(p => p.state === "unknown")) return null;
  const pages = report.pages.filter(p => p.state === "changed" || p.state === "added").map(p => p.number);
  if (!pages.length || pages.length > 5) return null;
  const credits = CREDIT_COSTS.flashcards;
  async function create() {
    if (request.current || !confirm) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const operationId = await revisionOperation(before, after, pages);
      if (!controller.signal.aborted) await start({
        operationId, history: [], message: "Bu PDF’den 5 kart hazırla", documentId: after,
        revision: { before, pages, credits },
      }, controller.signal);
    } catch {
      if (!controller.signal.aborted) setUnavailable(true);
    }
  }
  return <section aria-label="Yeni PDF ile çalış">
    <strong>Yeni PDF · s. {pages.join(", ")}</strong>
    <small>Yalnız bu sayfalardan ayrı bir kart seti hazırlanır. Eski çalışmaların ve ilerlemen korunur.</small>
    {unavailable ? <p role="alert">İşlem başlatılamadı. Karşılaştırmayı yeniden açabilirsin.</p> : state ? <>
      <TeacherDeck state={state} />
      {retry && <button type="button" className="cx-page-btn cx-glass" onClick={retry}>Aynı işlemi tekrar dene</button>}
    </> : confirm ? <>
      <p>Yeni sürümden 5 ek kart hazırlansın mı?</p>
      <div className="cx-doc-nav">
        <button type="button" onClick={() => void create()}>Onayla · {credits} Kredi</button>
        <button type="button" onClick={() => {
          request.current?.abort();
          request.current = null;
          setConfirm(false);
        }}>Vazgeç</button>
      </div>
    </> : <button type="button" className="cx-page-btn cx-glass" onClick={() => setConfirm(true)}>
      5 ek kart hazırla · {credits} Kredi
    </button>}
  </section>;
}
