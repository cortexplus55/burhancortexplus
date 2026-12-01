"use client";

import { useEffect, useState } from "react";
import { SourcePdfViewer } from "@/components/parity/source-pdf-viewer";

/**
 * Belgelerim'deki PDF önizlemesi (1 Aralık 2026). Kaynak notunda düzeltilen hatanın aynısı buradaydı: "Sonraki"ye
 * basınca sayaç "s.2" oluyor ama çizim 1. sayfada kalıyordu. Bu bileşen her sayfa değişiminde PDF'i baştan indirip
 * yeni bir işçiyle açıyor, eski çizimin işini iptal etmiyordu; geç biten eski sayfa yenisinin üstüne yazılabiliyor,
 * sayfa saniyelerce gelmezken hiçbir şey "açılıyor" demiyordu.
 *
 * Şimdi kaynak notuyla aynı görüntüleyici (`SourcePdfViewer`): belge imzalı adres başına bir kez açılır, sayaç ve
 * çizim aynı sayıyı okur, eski çizim iptal edilir, istenen sayfa gelene kadar "Sayfa N açılıyor…" yazar. Sayfa
 * burada tutulur; adresteki `?sayfa=` (kaynak bağlantıları) ilk sayfayı belirler ve değişince ona geçer.
 */
export function DocumentPdfPreview({
  signedUrl,
  initialPage = 1,
}: {
  signedUrl: string;
  initialPage?: number;
}) {
  const [page, setPage] = useState(Math.max(1, Math.trunc(initialPage) || 1));

  useEffect(() => {
    setPage(Math.max(1, Math.trunc(initialPage) || 1));
  }, [initialPage]);

  return (
    <section
      id="belge-onizleme"
      className="cs-pay-card scroll-mt-24 space-y-3 p-4"
      aria-label="Belge önizleme"
    >
      <p className="text-sm text-[var(--cs-muted)]">PDF önizleme</p>
      <SourcePdfViewer signedUrl={signedUrl} page={page} onPageChange={setPage} />
    </section>
  );
}
