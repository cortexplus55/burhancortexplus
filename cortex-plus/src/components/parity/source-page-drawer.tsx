"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, X } from "lucide-react";
import { SourcePdfViewer } from "@/components/parity/source-pdf-viewer";
import type { SourceNoteTarget, SourcePreviewKind } from "@/lib/learning/source-preview";

type Preview = {
  kind?: SourcePreviewKind;
  page: number;
  fileName: string;
  signedUrl: string | null;
  text: string | null;
};

type Citation = { start: number; end: number; text: string };
type SourcePageProps = {
  documentId: string;
  page: number;
  fileName: string;
  compact?: boolean;
  exactPdf?: boolean;
  citation?: Citation;
};

/** Aynı alıntı metni birden çok kez geçebilir. Yalnız özgün konumu işaretle. */
function SourceExcerpt({ citation, source }: { citation: Citation; source: string | null }) {
  const { start, end, text } = citation;
  const pageText = (source ?? "").replace(/\r\n?/g, "\n").trim();
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start ||
      end > pageText.length || end - start > 2000 || !text || pageText.slice(start, end).trim() !== text) {
    return <p role="status">Alıntı bu konumda doğrulanamadı. Güncel sayfayı inceleyebilirsin.</p>;
  }
  const left = Math.max(pageText.lastIndexOf("\n", start - 1) + 1, start - 120);
  const lineEnd = pageText.indexOf("\n", end);
  const right = Math.min(lineEnd < 0 ? pageText.length : lineEnd, end + 120);
  return <blockquote className="cx-pdf-citation" aria-label="Kaynakta seçilen bölüm">
    {left > 0 && pageText[left - 1] !== "\n" ? "…" : null}{pageText.slice(left, start)}
    <mark>{pageText.slice(start, end)}</mark>
    {pageText.slice(end, right)}{right < pageText.length && pageText[right] !== "\n" ? "…" : null}
  </blockquote>;
}

export function SourcePageButton(props: SourcePageProps) {
  return <SourcePageSession key={JSON.stringify([props.documentId, props.page, props.citation?.start, props.citation?.end])} {...props} />;
}

function SourcePageSession({ documentId, page, fileName, compact = false, citation, exactPdf }: SourcePageProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pdfPage, setPdfPage] = useState<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }
  function show() {
    setPreview(null);
    setPdfPage(null);
    setError(null);
    setLoading(true);
    setOpen(true);
  }
  const quoteEnd = citation?.end;
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const cancel = new AbortController();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const options = { signal: cancel.signal, cache: "no-store" as const };
    void (async () => {
      try {
        const res = await fetch(`/api/documents/${documentId}/page-preview?page=${page}`, options);
        const data = (await res.json()) as Preview;
        if (!res.ok || (data.page != null && data.page !== page)) throw new Error("source_page");
        if (exactPdf && (data.page !== page || data.fileName !== fileName || data.kind !== "pdf" || !data.signedUrl)) {
          throw new Error("source_mismatch");
        }
        if (cancel.signal.aborted) return;
        // Önizleme metni 8 bin karakterde kesiliyor. Uzun sayfalarda alıntının
        // kaydedildiği metni aynı sahiplik kontrolünden geçen uçtan oku.
        let text = data.text ?? null;
        if (quoteEnd != null && quoteEnd > (text ?? "").replace(/\r\n?/g,"\n").trim().length) {
          try {
            const source = await fetch("/api/learning/library?" + new URLSearchParams({ doc: documentId, page: String(page) }), options);
            const full = source.ok ? await source.json() : null;
            if (typeof full?.text === "string") text = full.text;
          } catch { /* Metin doğrulanamadığında PDF yine açılabilir. */ }
        }
        if (!cancel.signal.aborted) setPreview({ page, kind: data.kind, fileName: data.fileName ?? fileName, signedUrl: data.signedUrl ?? null, text });
      } catch {
        if (!cancel.signal.aborted) setError(exactPdf ? "Kaynak PDF sayfası doğrulanamadı." : "Kaynak sayfa açılamadı.");
      } finally {
        if (!cancel.signal.aborted) setLoading(false);
      }
    })();
    return () => {
      cancel.abort();
      window.removeEventListener("keydown", onKey);
    };
  }, [open, documentId, page, fileName, quoteEnd, exactPdf]);

  const excerpt = citation && preview && (pdfPage ?? page) === page
    ? <SourceExcerpt citation={citation} source={preview.text} /> : null;
  return (
    <>
      {compact ? (
        <button
          ref={buttonRef}
          type="button"
          className="als-source-page als-source-page--compact"
          aria-label={`Kaynak sayfayı gör: sayfa ${page}`}
          onClick={show}
        >
          <FileText className="h-3.5 w-3.5" aria-hidden />
          Sayfa {page}
        </button>
      ) : (
        <button ref={buttonRef} type="button" className="als-source-page" onClick={show}>
          Kaynak Sayfayı Gör (Sayfa {page})
        </button>
      )}
      {open ? (
        <div className="als-source-drawer-back" role="presentation" onClick={close}>
          <div
            className="als-source-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <h2 id={titleId}>
                {fileName} · Sayfa {preview?.signedUrl ? (pdfPage ?? preview.page) : page}
              </h2>
              <button ref={closeRef} type="button" className="als-source-drawer-close" aria-label="Kapat" onClick={close}>
                <X className="h-4 w-4" />
              </button>
            </header>
            {loading ? <p>Sayfa açılıyor…</p> : null}
            {error ? <p role="alert">{error}</p> : null}
            {preview?.signedUrl && preview.kind === "image" ? <>
              {excerpt}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="als-source-notes-image" src={preview.signedUrl} alt={fileName} />
            </> : preview?.signedUrl ? (
              <SourcePdfViewer exactPage={exactPdf} citation={excerpt} documentId={documentId} signedUrl={preview.signedUrl} page={pdfPage ?? preview.page} onPageChange={setPdfPage} />
            ) : null}
            {preview && !preview.signedUrl ? (
              <>{excerpt}<pre className="als-source-drawer-text">{preview.text ?? "Bu sayfanın metni yok."}</pre></>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

type NotePreview = Preview & { kind: SourcePreviewKind };

/**
 * "Kaynak notu gör" (29 Kasım 2026, Özel Ders Hocası Yükseltmesi): dersin araç satırında sade, ikincil düğme. Konunun
 * geldiği kaynak sayfa ya da fotoğraf öğrencinin KENDİ yüklediği hâliyle açılır (sıfır uydurma görsel): PDF sayfası
 * çizilir, fotoğraf kendisi gösterilir, slayt ve Word okunan metinle. Konu birden çok dosyadan geliyorsa pencerenin
 * üstünde sayfa düğmeleri. Belgesiz ve hazır müfredat dersinde `targets` boştur ve düğme hiç çizilmez. Pencere gövdeye
 * taşınır (portal): dersin yığın bağlamındaki sabit "Devam et" çubuğunun altında kalmasın.
 */
export function SourceNotesButton({
  targets,
  initialIndex = 0,
}: {
  targets: readonly SourceNoteTarget[];
  initialIndex?: number;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [previews, setPreviews] = useState<Record<string, NotePreview | "error">>({});
  /*
    PDF'in içinde gezilen sayfa (30 Kasım 2026 canlı test): "Sonraki" sayacı "s.2 / 2" yapıyor, çizim 1. sayfada ve
    başlık "s.1" kalıyordu. Sayfa artık burada tutulur; başlık, sayaç ve çizim aynı sayıyı okur. Sekme değişince
    (başka belge ya da sayfa) sekmenin kendi sayfasına döner.
  */
  const [pdfPage, setPdfPage] = useState<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const target = targets[Math.min(index, targets.length - 1)];
  const key = target ? `${target.documentId}:${target.page}` : "";
  const preview = key ? previews[key] : undefined;
  const documentId = target?.documentId ?? "";
  const page = target?.page ?? 0;
  const fileName = target?.fileName ?? "";
  const loaded = Boolean(key && previews[key]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open || !documentId || loaded) return;
    let alive = true;
    fetch(`/api/documents/${documentId}/page-preview?page=${page}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Partial<NotePreview> & { error?: string };
        if (!alive) return;
        if (!res.ok) {
          setPreviews((have) => ({ ...have, [key]: "error" }));
          return;
        }
        setPreviews((have) => ({
          ...have,
          [key]: {
            page: data.page ?? page,
            fileName: data.fileName ?? fileName,
            signedUrl: data.signedUrl ?? null,
            text: data.text ?? null,
            kind: data.signedUrl ? (data.kind ?? "pdf") : "text",
          },
        }));
      })
      .catch(() => {
        if (alive) setPreviews((have) => ({ ...have, [key]: "error" }));
      });
    return () => {
      alive = false;
    };
  }, [open, documentId, page, fileName, key, loaded]);

  if (!targets.length || !target) return null;

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function selectTarget(next: number) {
    setIndex(next);
    setPdfPage(null);
  }

  // PDF açıksa gösterilen sayfa (gezildiyse o); başlık ve sekme vurgusu da bunu okur.
  const pdfShown = preview && preview !== "error" && preview.kind === "pdf" && preview.signedUrl ? (pdfPage ?? preview.page) : null;
  const heading = pdfShown != null ? `${target.fileName} · s.${pdfShown}` : target.label;
  const pressedIndex =
    pdfShown != null
      ? targets.findIndex((item) => item.documentId === target.documentId && item.page === pdfShown)
      : -1;

  const dialog = (
    <div className="als-source-drawer-back als-source-notes-back" role="presentation" onClick={close}>
      <div
        className="als-source-drawer als-source-notes-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="source-notes"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2 id={titleId}>{heading}</h2>
          <button ref={closeRef} type="button" className="als-source-drawer-close" aria-label="Kapat" onClick={close}>
            <X className="h-4 w-4" />
          </button>
        </header>
        {targets.length > 1 ? (
          <div className="als-source-notes-tabs" role="group" aria-label="Kaynak sayfalar">
            {targets.map((item, itemIndex) => (
              <button
                key={`${item.documentId}:${item.page}`}
                type="button"
                className="als-source-notes-tab"
                aria-pressed={pressedIndex >= 0 ? itemIndex === pressedIndex : itemIndex === index}
                onClick={() => selectTarget(itemIndex)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="als-source-notes-stage">
          {!preview ? <p className="als-source-notes-wait">Sayfa açılıyor…</p> : null}
          {preview === "error" ? <p role="alert">Kaynak sayfa açılamadı.</p> : null}
          {preview && preview !== "error" && preview.kind === "image" && preview.signedUrl ? (
            // Öğrencinin kendi fotoğrafı: imzalı adres 10 dakika; boyutu bilinmeyen dış kaynak, düz resim.
            // eslint-disable-next-line @next/next/no-img-element
            <img className="als-source-notes-image" src={preview.signedUrl} alt={`${target.label} (yüklediğin hâliyle)`} />
          ) : null}
          {preview && preview !== "error" && preview.kind === "pdf" && preview.signedUrl ? (
            <SourcePdfViewer documentId={documentId} signedUrl={preview.signedUrl} page={pdfShown ?? preview.page} onPageChange={setPdfPage} />
          ) : null}
          {preview && preview !== "error" && preview.kind === "text" ? (
            <pre className="als-source-drawer-text">{preview.text ?? "Bu sayfanın metni yok."}</pre>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="als-source-notes"
        aria-haspopup="dialog"
        onClick={() => {
          selectTarget(Math.max(0, Math.min(initialIndex, targets.length - 1)));
          setOpen(true);
        }}
      >
        <FileText className="h-4 w-4" aria-hidden />
        Kaynak notu gör
      </button>
      {open && typeof document !== "undefined" ? createPortal(dialog, document.body) : null}
    </>
  );
}

/**
 * Belgedeki şema derse gömülü (29 Ekim 2026). Şekil okunmuş sayfadaki adımda "Kaynak Sayfayı Gör"
 * düğmesi yerine sayfanın kendisi ders içinde açılır; dokununca aynı pencerede büyür.
 *
 * PDF'te sayfa canvas'ta çizilir. PDF dışı kaynakta (slayt, Word, fotoğraf) sayfa resmi yok
 * (yeni resim ucu açılmadı, Paket H): kartın gövdesi şekil ekinin ipucu satırlarıdır, sayfanın
 * tam metni "şema" diye gösterilmez; ipucu da yoksa yalnız "Kaynak Sayfayı Gör" kalır.
 */
export function SourceFigureCard({
  documentId,
  page,
  fileName,
  hints = [],
}: {
  documentId: string;
  page: number;
  fileName: string;
  /** Şekil ekinin satırları (`figureHints`); PDF dışı kaynakta kartın gövdesi. */
  hints?: readonly string[];
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  const [pdfPage, setPdfPage] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/documents/${documentId}/page-preview?page=${page}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Preview & { error?: string };
        if (!alive) return;
        if (!res.ok) {
          setFailed(true);
          return;
        }
        setPreview({
          page: data.page ?? page,
          fileName: data.fileName ?? fileName,
          signedUrl: data.signedUrl ?? null,
          text: data.text ?? null,
        });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [documentId, page, fileName]);

  if (failed) return <SourcePageButton documentId={documentId} page={page} fileName={fileName} />;
  const hintList = hints.length ? (
    <ul className="als-source-figure-hints" aria-label="Şekilde işaretli değerler">
      {hints.map((line, i) => (
        <li key={`${i}-${line}`}>{line}</li>
      ))}
    </ul>
  ) : null;
  // Sayfa resmi yok ve ipucu da yok: kart yerine yalnız düğme.
  if (preview && !preview.signedUrl && !hintList) {
    return <SourcePageButton documentId={documentId} page={page} fileName={fileName} />;
  }
  return (
    <figure className="als-source-figure">
      <figcaption>
        <span>📌 Belgedeki Şema — Sayfa {page}</span>
        <SourcePageButton documentId={documentId} page={page} fileName={fileName} />
      </figcaption>
      {preview?.signedUrl ? (
        <div className="als-source-figure-stage">
          <SourcePdfViewer documentId={documentId} signedUrl={preview.signedUrl} page={pdfPage ?? preview.page} onPageChange={setPdfPage} />
        </div>
      ) : (
        (hintList ?? <p className="als-source-figure-wait">Şema yükleniyor…</p>)
      )}
    </figure>
  );
}
