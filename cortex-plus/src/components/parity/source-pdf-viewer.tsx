"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PdfQuote } from "@/components/parity/pdf-quote";
import "@/styles/library-search.css";
import { cn } from "@/lib/utils";
import "@/styles/source-pdf-viewer.css";

/**
 * Kaynak notunun PDF sayfası (30 Kasım 2026 canlı test). "Sonraki"ye basınca sayaç "s.2 / 2" oluyor ama çizim 1.
 * sayfada, pencerenin başlığı "s.1" kalıyordu. Kök neden eski önizlemedeydi (`DocumentPdfPreview`): (1) her sayfa
 * değişiminde PDF'i baştan indirip yeni bir işçiyle yeniden açıyordu, sayfa saniyelerce gelmezken eski çizim
 * değişmeden duruyor ve hiçbir şey "açılıyor" demiyordu; (2) eski çizimin işi iptal edilmiyor, geç biten eski sayfa
 * yenisinin üstüne yazılabiliyordu; (3) sayfa önizlemenin içinde tutuluyordu, pencerenin başlığı onu bilmiyordu.
 *
 * Şimdi: belge imzalı adres başına BİR kez açılır; sayfa çağıranın (`page`, `onPageChange`) — başlık, sayaç ve çizim
 * aynı sayıyı okur. Her çizim kendi işini taşır: sayfa değişince eski iş iptal edilir, geç biten eski sayfa ekrana
 * yazılmaz. İstenen sayfa çizilene kadar eski çizim soluk ve "Sayfa N açılıyor…" yazar.
 */

type PdfjsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type PdfLoadingTask = ReturnType<PdfjsModule["getDocument"]>;
type PdfDocument = Awaited<PdfLoadingTask["promise"]>;

export const PDF_OPEN_FAILED = "PDF önizlemesi açılamadı.";
export const PDF_PAGE_FAILED = "Bu sayfa açılamadı.";

export async function loadPdfjs(): Promise<PdfjsModule> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // İşçi dosyası kurulumda public/'e kopyalanır (`scripts/copy-pdf-worker.mjs`); aynı köken, CSP `worker-src 'self'`.
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  if (typeof Promise.withResolvers !== "function") {
    // Eski Safari: pdf.js `Promise.withResolvers` ister.
    (Promise as unknown as { withResolvers: () => unknown }).withResolvers = function withResolvers<T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
  return pdfjs;
}

function cancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { name?: string }).name === "RenderingCancelledException");
}

export function SourcePdfViewer({
  signedUrl,
  documentId,
  page,
  onPageChange,
  citation,
  exactPage,
}: {
  exactPage?: boolean;
  citation?: React.ReactNode;
  signedUrl: string;
  documentId?: string;
  /** Gösterilecek sayfa (1'den). Başlık ve sayaç da bunu okur. */
  page: number;
  onPageChange: (page: number) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const docRef = useRef<{ url: string; promise: Promise<PdfDocument> } | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const [numPages, setNumPages] = useState(0);
  const [shownPage, setShownPage] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Belge: imzalı adres başına bir kez (sayfa değişince yeniden indirilmez).
  useEffect(() => {
    let alive = true;
    const opened: { task: PdfLoadingTask | null } = { task: null };
    setNumPages(0);
    setShownPage(0);
    setError(null);
    hostRef.current?.replaceChildren();
    const promise = (async () => {
      const pdfjs = await loadPdfjs();
      // İmzalı adres yetkiyi kendi taşır; `withCredentials` Supabase'in `*` CORS cevabında düşer.
      const task = pdfjs.getDocument({ url: signedUrl });
      opened.task = task;
      if (!alive) {
        void task.destroy().catch(() => undefined);
        throw new Error("closed");
      }
      return task.promise;
    })();
    docRef.current = { url: signedUrl, promise };
    promise.then(
      (pdf) => {
        if (alive) setNumPages(pdf.numPages);
      },
      (reason: unknown) => {
        if (!alive) return;
        console.error("source_pdf_open_failed", reason);
        setError(PDF_OPEN_FAILED);
      },
    );
    return () => {
      alive = false;
      if (docRef.current?.promise === promise) docRef.current = null;
      void opened.task?.destroy().catch(() => undefined);
    };
  }, [signedUrl]);

  // Sayfa: her çizim kendi işi; sayfa değişince eskisi iptal, geç biten eski sayfa ekrana yazılmaz.
  useEffect(() => {
    const entry = docRef.current;
    if (!entry || entry.url !== signedUrl) return;
    let alive = true;
    const drawing: { task: { promise: Promise<void>; cancel: () => void } | null } = { task: null };
    setError(null);
    void (async () => {
      try {
        const pdf = await entry.promise;
        if (!alive) return;
        const target = Math.min(Math.max(1, Math.trunc(page) || 1), Math.max(1, pdf.numPages));
        if (exactPage && target !== page) {
          setError("Kaynak PDF sayfası doğrulanamadı.");
          return;
        }
        const pdfPage = await pdf.getPage(target);
        if (!alive) return;
        const host = hostRef.current;
        const base = pdfPage.getViewport({ scale: 1 });
        const width = host?.clientWidth || 720;
        const ratio = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
        const scale = Math.max(0.5, Math.min(4, (width / Math.max(1, base.width)) * ratio));
        const viewport = pdfPage.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = "cx-pdf-canvas";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Sayfa ${target}`);
        const renderTask = pdfPage.render({ canvas, viewport });
        drawing.task = renderTask;
        await renderTask.promise;
        if (!alive) return;
        host?.replaceChildren(canvas);
        setShownPage(target);
        pdfPage.cleanup();
        // Belgede olmayan sayfa istendiyse (ör. 3 / 2) çağıran gerçek sayıya çekilir.
        if (target !== page) onPageChangeRef.current(target);
      } catch (reason) {
        if (!alive || cancelled(reason)) return;
        console.error("source_pdf_page_failed", reason);
        setError(PDF_PAGE_FAILED);
      }
    })();
    return () => {
      alive = false;
      drawing.task?.cancel();
    };
  }, [signedUrl, page, exactPage]);

  const busy = !error && shownPage !== page;
  return (
    <div className="cx-pdf">
      {numPages > 1 ? (
        <div className="cx-pdf-nav" role="group" aria-label="PDF sayfaları">
          <button
            type="button"
            className="cx-pdf-nav-btn"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            <ChevronLeft aria-hidden />
            Önceki
          </button>
          <span className="cx-pdf-count" data-testid="pdf-page-count">
            s.{page} / {numPages}
          </span>
          <button
            type="button"
            className="cx-pdf-nav-btn"
            disabled={page >= numPages}
            onClick={() => onPageChange(Math.min(numPages, page + 1))}
          >
            Sonraki
            <ChevronRight aria-hidden />
          </button>
        </div>
      ) : null}
      {!busy && !error ? citation : null}
      {documentId && !busy && !error ? <PdfQuote key={`${documentId}:${page}`} doc={documentId} page={page} /> : null}
      {error ? (
        <p className="cx-pdf-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cx-pdf-stage" aria-busy={busy || undefined}>
        <div
          ref={hostRef}
          className={cn("cx-pdf-canvas-host", busy && "is-busy")}
          hidden={busy || Boolean(error)}
          data-testid="pdf-page"
          data-page={shownPage || undefined}
        />
        {busy ? (
          <p className="cx-pdf-wait" role="status">
            Sayfa {page} açılıyor…
          </p>
        ) : null}
      </div>
    </div>
  );
}
