"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { documentUploadCost, scannedDocumentCreditsV2 } from "@/lib/credits/config";
import { clearGuestDocuments, readGuestMarker, takeGuestDocuments } from "@/lib/documents/guest-handoff";
import { postDocumentProcess, requestDocumentProcessing } from "@/lib/documents/process-session";
import { messageFromProcessBody } from "@/lib/documents/process-user-message";
import { uploadSizeProblem } from "@/lib/documents/upload-accept";
import type { PdfAttachment } from "./general-pdf-upload";

type Props = {
  attached?: PdfAttachment;
  onReady?: (id: string) => void;
  onBusy?: (busy: boolean) => void;
  close?: () => void;
};

// The local lesson runner is never a storage or processing backend for students.
// Keep the uploaded id through retries. Only send the ID to the authenticated
// teacher route, which rechecks owner, trash and completion before opening it.
export function TeacherPdfStudy({ attached, onBusy, close, onReady }: Props) {
  const router = useRouter();
  const [file, setFile] = useState(attached?.file);
  const [reading, setReading] = useState(!attached);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<{pages: number; max: number}>();
  const marker = useRef<string | undefined>(undefined);
  const saved = useRef(attached?.documentId);
  const lock = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    const key = ++generation.current;
    if (!attached) {
      const held = readGuestMarker();
      void takeGuestDocuments().then(files => {
        if (key !== generation.current) return;
        if (held && held.id === readGuestMarker()?.id && files?.length === 1 && held.names.length === 1 && /\.pdf$/i.test(files[0].name)) {
          marker.current = held.id;
          setFile(files[0]);
        }
        setReading(false);
      });
    }
    return () => { generation.current = key + 1; };
  }, [attached]);

  async function start() {
    if (lock.current || reading) return;
    const key = generation.current;
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      if (!saved.current && file) {
        if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf")) throw Error("Bir PDF dosyası seç.");
        const problem = uploadSizeProblem(file);
        if (problem) throw Error(problem);
        const { uploadWithRetry } = await import("@/lib/documents/upload-engine");
        saved.current = (await uploadWithRetry(file)).documentId;
      }
      const documentId = saved.current;
      if (key !== generation.current) return;
      if (!documentId || !z.string().uuid().safeParse(documentId)) throw Error("Belge doğrulanamadı.");
      if (!quote) {
        const response = await fetch("/api/documents/preflight", {
          method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({documentId}),
        });
        const body = await response.json();
        if (key !== generation.current) return;
        if (!response.ok) throw Error(messageFromProcessBody(body));
        if (typeof body.completedPdf !== "boolean") throw Error("Kaynak PDF olarak doğrulanamadı.");
        if (!body.completedPdf) {
          const pages = body.pageCount;
          const cost = documentUploadCost(pages);
          const scan = scannedDocumentCreditsV2(pages);
          if (!Number.isInteger(pages) || !cost.ok || !scan.ok) throw Error("1 ile 150 sayfa arasında bir PDF seç.");
          if (body.fits === false) throw Error("Kalan tarama hakkın bu belge için yeterli değil.");
          // A mix of text and scans can be classified differently during extraction.
          setQuote({ pages, max: body.scanPricing ? Math.max(cost.credits, scan.credits) : cost.credits });
          return;
        }
      } else {
        const result = await requestDocumentProcessing({documentId, post:postDocumentProcess});
        if (key !== generation.current) return;
        if (!result.ok) throw Error(messageFromProcessBody(result.body));
        if (result.body.documentId !== documentId || result.body.status !== "completed") {
          throw Error("Belge henüz hazır değil. Aynı belgeyle yeniden dene.");
        }
      }
      if (marker.current && readGuestMarker()?.id === marker.current) await clearGuestDocuments();
      if (key !== generation.current) return;
      if (onReady) onReady(documentId);
      else router.push("/ogretmen?mod=sinavsiz&belge=" + encodeURIComponent(documentId));
    } catch (cause) {
      if (key === generation.current) setError(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : "Belge doğrulanamadı. Bağlantını kontrol edip yeniden dene.");
    } finally {
      lock.current = false;
      if (key === generation.current) { setBusy(false); onBusy?.(false); }
    }
  }

  return <section className="apw-step">
    <h1>Sınavsız öğren</h1>
    <p className="apw-lead">Uzun PDF’lerde ilk okunabilir sayfalardan başlarız. İlk konuyu bir örnekle çalış. Sınav tarihi ve test gerekmez.</p>
    {!attached && <><input id="study-pdf" className="peer sr-only" style={{width:1,padding:0,border:0}}
      type="file" accept=".pdf,application/pdf" disabled={busy || reading} onChange={e => {
        marker.current = undefined;
        saved.current = undefined;
        setFile(e.currentTarget.files?.[0]);
        setError("");
        setQuote(undefined);
      }}/>
      <label className="apw-tile flex min-h-11 items-center justify-center peer-focus-visible:outline" htmlFor="study-pdf">
        {file ? "Başka PDF seç" : "PDF seç"}
      </label></>}
    <p role="status" className="mt-3 break-words">{reading ? "Bekleyen dosya aranıyor…" : attached?.fileName ?? file?.name}</p>
    <p className="mt-3 text-sm">{quote ? quote.pages + " sayfa · Belgeyi işlemek için en fazla " + quote.max +
      " Kredi. Öğretmene mesaj ayrıca ücretlendirilir." : "Hazır belgeyi yeniden açmak ücretsiz. Yeni PDF önce Belgelerim’e yüklenir. İşlemden önce kredi tutarını görebilirsin."}</p>
    {error && <p className="mt-3" role="alert">{error}</p>}
    <button className="apw-cta" type="button" disabled={busy || reading || (!attached && !file)} onClick={start}>
      {busy ? "Belge hazırlanıyor…" : quote ? "Onayla ve öğretmenle aç" : "PDF’yi kontrol et"}
    </button>
    {close && <button className="min-h-11 w-full" type="button" disabled={busy} onClick={close}>Sohbete dön</button>}
  </section>;
}
