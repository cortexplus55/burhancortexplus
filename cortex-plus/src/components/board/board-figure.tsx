"use client";

import { useEffect, useState } from "react";
import { SourcePdfViewer } from "@/components/parity/source-pdf-viewer";

/**
 * Belgedeki şema tahtada (11 Aralık 2026): öğrencinin notunda şema varsa ("📌 Belgedeki Şema — Sayfa N") tahta çizim
 * yerine o sayfayı gösterir; etiketler üstüne yazılır. Sayfa yalnız sahibine açılır (`/api/documents/[id]/page-preview`);
 * PDF sayfası, fotoğraf ya da okunan metin. Açılamazsa çerçeve ve sayfa adı kalır.
 */

export const FIGURE_LABEL = (page: number) => `📌 Belgedeki Şema — Sayfa ${page}`;
/** U4: şema açılamazsa boş çerçeve yerine (öğretmen anlatmaya devam eder). */
export const FIGURE_FALLBACK = (page: number) => `Şema burada açılamadı. Notunun ${page}. sayfasındaki şemaya bakarak takip edebilirsin.`;

type Preview = { kind: "pdf" | "image" | "text"; signedUrl: string | null; text: string | null };

export function BoardFigure({ documentId, page }: { documentId: string | null; page: number }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!documentId) return;
    let alive = true;
    fetch(`/api/documents/${documentId}/page-preview?page=${page}`, { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as Partial<Preview>;
        if (alive) setPreview({ kind: (body.kind as Preview["kind"]) ?? "text", signedUrl: body.signedUrl ?? null, text: body.text ?? null });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [documentId, page]);

  return (
    <figure className="cx-board-figure-frame">
      <figcaption>{FIGURE_LABEL(page)}</figcaption>
      <div className="cx-board-figure-body">
        {preview?.kind === "pdf" && preview.signedUrl ? (
          <SourcePdfViewer signedUrl={preview.signedUrl} page={page} onPageChange={() => undefined} />
        ) : preview?.kind === "image" && preview.signedUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- imzalı, kısa ömürlü adres; Next görsel iyileştirmesi uygun değil
          <img src={preview.signedUrl} alt={FIGURE_LABEL(page)} />
        ) : preview?.text ? (
          <p className="cx-board-figure-text">{preview.text.slice(0, 600)}</p>
        ) : failed || !documentId || preview ? (
          <p className="cx-board-figure-text" data-board-figure-fallback>
            {FIGURE_FALLBACK(page)}
          </p>
        ) : (
          <span className="cx-board-figure-wait" aria-hidden />
        )}
      </div>
    </figure>
  );
}
